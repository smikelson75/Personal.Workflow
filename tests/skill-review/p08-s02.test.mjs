import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-29T12:00:00Z';
const START = '2026-11-26T10:00:00Z';
const ID = 'a1b2c3d4-0000-4000-8000-0000000000a2';

function git(cwd, ...args) {
  const res = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout;
}

function commitAll(dir, message) {
  git(dir, 'add', '-A');
  git(dir, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-m', message);
  return git(dir, 'rev-parse', 'HEAD').trim();
}

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

// ISO time `minutes` after `startIso`
function at(startIso, minutes) {
  return new Date(Date.parse(startIso) + minutes * 60000).toISOString();
}

function reviewRecord({ installs = [], source } = {}) {
  const rec = { format: 2, deep: {}, handoffs: [], observations: [], causes: [], installs, nextObservation: 1, nextCause: 1 };
  if (source !== undefined) rec.source = source;
  return rec;
}

// A Personal.Workflow source repo with commits c1 and c2 for the skill and user-interaction text.
function buildSource(dir) {
  mkdirSync(dir, { recursive: true });
  git(dir, 'init', '-b', 'main');
  git(dir, 'config', 'core.autocrlf', 'false');
  put(join(dir, 'scripts', 'update-home.mjs'), '// source marker\n');
  put(join(dir, 'language-addons', 'README.md'), 'addons\n');
  put(join(dir, '.github', 'skills', 'incubate', 'SKILL.md'), 'v1 text');
  put(join(dir, '.github', 'user-interaction.md'), 'ui v1');
  const c1 = commitAll(dir, 'v1');
  put(join(dir, '.github', 'skills', 'incubate', 'SKILL.md'), 'v2 text');
  put(join(dir, '.github', 'user-interaction.md'), 'ui v2');
  const c2 = commitAll(dir, 'v2');
  return { c1, c2 };
}

// makeFixture({ sourceInProj }): proj is a Personal.Workflow source when sourceInProj, else a plain git repo.
function makeFixture({ sourceInProj = true, logContent, record = (shas) => reviewRecord(), extraEnv = {} } = {}) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p08s02-')));
  const home = join(root, 'home');
  const proj = join(root, 'proj');
  const copilot = join(root, 'copilot');
  const claude = join(root, 'claude');
  const outDir = join(root, 'out', 'input');

  mkdirSync(home, { recursive: true });
  git(home, 'init', '-b', 'main');
  git(home, 'config', 'core.autocrlf', 'false');
  put(join(home, '.claude', 'skills', 'incubate', 'SKILL.md'), '# incubate\n');

  let shas;
  if (sourceInProj) {
    shas = buildSource(proj);
  } else {
    mkdirSync(proj, { recursive: true });
    git(proj, 'init', '-b', 'main');
    git(proj, 'config', 'core.autocrlf', 'false');
    put(join(proj, 'README.md'), 'proj\n');
    commitAll(proj, 'init');
    shas = null;
  }
  put(join(home, 'skill-review', 'review-record.json'), JSON.stringify(record(shas), null, 2) + '\n');
  commitAll(home, 'init');

  mkdirSync(join(copilot, 'session-state'), { recursive: true });
  mkdirSync(join(claude, 'projects', 'p'), { recursive: true });
  const skillInvoked = { name: 'incubate' };
  if (logContent !== undefined) skillInvoked.content = logContent;
  const rows = [
    [0, 'session.start', { sessionId: ID, context: { cwd: proj } }],
    [0, 'user.message', { content: 'explore an idea' }],
    [0, 'skill.invoked', skillInvoked],
    [3, 'assistant.message', { content: 'ok' }],
    [6, 'assistant.message', { content: 'done' }],
  ];
  const text = rows
    .map(([min, type, data], i) => JSON.stringify({ type, data, id: `e${i + 1}`, timestamp: at(START, min), parentId: null }))
    .join('\n');
  put(join(copilot, 'session-state', ID, 'events.jsonl'), `${text}\n`);

  const env = {
    ...process.env,
    WORKFLOW_HOME: home,
    SKILL_REVIEW_NOW: NOW,
    SKILL_REVIEW_COPILOT_HOME: copilot,
    SKILL_REVIEW_CLAUDE_HOME: claude,
    TZ: 'UTC',
    ...extraEnv,
  };
  delete env.SKILL_REVIEW_SOURCE;
  Object.assign(env, extraEnv);
  return {
    root, home, proj, outDir, shas,
    run() {
      const res = spawnSync(process.execPath, [CLI, 'review-input', 'incubate', 'copilot', ID, '--out', outDir], { cwd: proj, encoding: 'utf8', env });
      const lines = (res.stdout ?? '').split(/\r?\n/).filter((l) => l !== '');
      return { status: res.status, lines, stdout: res.stdout ?? '' };
    },
    file(name) {
      return readFileSync(join(outDir, name), 'utf8');
    },
    meta() {
      return JSON.parse(readFileSync(join(outDir, 'meta.json'), 'utf8'));
    },
    cleanup() {
      rmSync(root, { recursive: true, force: true });
    },
  };
}

const install = (source, minutes) => ({ version: String(source).slice(0, 7), source, at: at(START, minutes), contains: [] });

test('[R75-07] the install in effect at the start gives the skill text, user-interaction text, and its 7-char source', () => {
  const fx = makeFixture({
    record: (s) => reviewRecord({ installs: [install(s.c1, -60), install(s.c2, 60)] }),
  });
  try {
    const c1 = fx.shas.c1.slice(0, 7);
    const res = fx.run();
    assert.equal(res.status, 0, res.stdout);
    assert.ok(res.lines.includes(`skill version: ${c1}`), res.stdout);
    assert.equal(fx.file('skill.md').trim(), 'v1 text');
    assert.equal(fx.file('user-interaction.md').trim(), 'ui v1');
    assert.equal(fx.meta().skillVersion, c1);
  } finally {
    fx.cleanup();
  }
});

test('[R75-08] with no install at or before the start, the version is unknown and skill.md is the log copy', () => {
  const fx = makeFixture({
    logContent: 'LOG COPY',
    record: (s) => reviewRecord({ installs: [install(s.c2, 60)] }),
  });
  try {
    const res = fx.run();
    assert.equal(res.status, 0, res.stdout);
    assert.ok(res.lines.includes('skill version: unknown'), res.stdout);
    assert.equal(fx.file('skill.md').trim(), 'LOG COPY');
    assert.equal(fx.meta().skillVersion, null);
  } finally {
    fx.cleanup();
  }
});

test('[R75-09] a Project Repo that is not a Personal.Workflow source, with no source set, gives version unknown', () => {
  const fx = makeFixture({
    sourceInProj: false,
    logContent: 'LOG COPY',
    record: () => reviewRecord({ installs: [install('1234567890abcdef1234567890abcdef12345678', -60)] }),
  });
  try {
    const res = fx.run();
    assert.equal(res.status, 0, res.stdout);
    assert.ok(res.lines.includes('skill version: unknown'), res.stdout);
    assert.equal(fx.meta().skillVersion, null);
  } finally {
    fx.cleanup();
  }
});

test('[R75-10] SKILL_REVIEW_SOURCE names the source when the Project Repo is unrelated', () => {
  const srcRoot = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p08s02-src-')));
  const src = join(srcRoot, 'source');
  const { c1 } = buildSource(src);
  const fx = makeFixture({
    sourceInProj: false,
    record: () => reviewRecord({ installs: [install(c1, -60)] }),
    extraEnv: { SKILL_REVIEW_SOURCE: src },
  });
  try {
    const res = fx.run();
    assert.equal(res.status, 0, res.stdout);
    assert.ok(res.lines.includes(`skill version: ${c1.slice(0, 7)}`), res.stdout);
    assert.equal(fx.file('skill.md').trim(), 'v1 text');
    assert.ok(existsSync(join(fx.outDir, 'meta.json')));
  } finally {
    fx.cleanup();
    rmSync(srcRoot, { recursive: true, force: true });
  }
});
