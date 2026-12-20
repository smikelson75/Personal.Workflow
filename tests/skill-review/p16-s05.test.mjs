import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-29T12:00:00Z';
const START = '2026-11-26T10:00:00Z';
const ID = 'a1b2c3d4-0000-4000-8000-0000000000a5';

const L_TEXT = 'No install record matches this Conversation. Its version was found by its skill text, so the question rules may be newer.';
const L_UNKNOWN = 'The skill version was not found, so the review used the skill text from the Conversation Log.';
const L_UNKNOWN_NO_TEXT = 'The skill version was not found, and the Conversation Log holds no skill text.';
const L_RULES_INSTALLED = 'The question rules at that version were not found, so the review used the installed question rules.';
const L_NO_RULES = 'This version holds no question rules, so none were checked.';

function git(cwd, ...args) {
  const res = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout;
}

function commitAll(dir, message, date = '2026-11-20T10:00:00Z') {
  git(dir, 'add', '-A');
  const res = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-m', message], {
    cwd: dir,
    encoding: 'utf8',
    env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date },
  });
  assert.equal(res.status, 0, `git commit failed: ${res.stderr}`);
  return git(dir, 'rev-parse', 'HEAD').trim();
}

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

function at(startIso, minutes) {
  return new Date(Date.parse(startIso) + minutes * 60000).toISOString();
}

// opts.ui: whether the commits hold user-interaction.md; opts.install: 'c1' or null; opts.logged: text or undefined;
// opts.installedUi: whether the Home Repo holds installed question rules.
function makeFixture({ ui = true, install = null, logged, installedUi = true, loggedIsC1 = true }) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p16s05-')));
  const home = join(root, 'home');
  const proj = join(root, 'proj');
  const copilot = join(root, 'copilot');
  const claude = join(root, 'claude');
  const outDir = join(root, 'out', 'input');

  mkdirSync(proj, { recursive: true });
  git(proj, 'init', '-b', 'main');
  git(proj, 'config', 'core.autocrlf', 'false');
  put(join(proj, 'scripts', 'update-home.mjs'), '// source marker\n');
  put(join(proj, 'language-addons', 'README.md'), 'addons\n');
  put(join(proj, '.github', 'skills', 'acme-skill', 'SKILL.md'), 'v1 text');
  if (ui) put(join(proj, '.github', 'user-interaction.md'), 'ui v1');
  const c1 = commitAll(proj, 'v1', '2026-11-20T10:00:00Z');
  put(join(proj, '.github', 'skills', 'acme-skill', 'SKILL.md'), 'v2 text');
  if (ui) put(join(proj, '.github', 'user-interaction.md'), 'ui v2');
  const c2 = commitAll(proj, 'v2', '2026-11-21T10:00:00Z');

  mkdirSync(home, { recursive: true });
  git(home, 'init', '-b', 'main');
  git(home, 'config', 'core.autocrlf', 'false');
  put(join(home, '.claude', 'skills', 'acme-skill', 'SKILL.md'), '# acme-skill\n');
  if (installedUi) put(join(home, '.workflow-core', 'user-interaction.md'), 'installed ui');
  const installs = install === 'c1' ? [{ version: c1.slice(0, 7), source: c1, at: at(START, -60), contains: [] }] : [];
  put(
    join(home, 'skill-review', 'review-record.json'),
    `${JSON.stringify({ format: 2, deep: {}, handoffs: [], observations: [], causes: [], installs, nextObservation: 1, nextCause: 1 }, null, 2)}\n`,
  );
  commitAll(home, 'init');

  mkdirSync(join(copilot, 'session-state'), { recursive: true });
  mkdirSync(join(claude, 'projects', 'p'), { recursive: true });
  const skillInvoked = { name: 'acme-skill' };
  if (logged !== undefined) skillInvoked.content = logged;
  const rows = [
    [0, 'session.start', { sessionId: ID, context: { cwd: proj } }],
    [0, 'user.message', { content: 'explore an idea' }],
    [0, 'skill.invoked', skillInvoked],
    [3, 'assistant.message', { content: 'ok' }],
    [6, 'assistant.message', { content: 'done' }],
  ];
  put(
    join(copilot, 'session-state', ID, 'events.jsonl'),
    `${rows.map(([min, type, data], i) => JSON.stringify({ type, data, id: `e${i + 1}`, timestamp: at(START, min), parentId: null })).join('\n')}\n`,
  );

  const env = {
    ...process.env,
    WORKFLOW_HOME: home,
    SKILL_REVIEW_NOW: NOW,
    SKILL_REVIEW_COPILOT_HOME: copilot,
    SKILL_REVIEW_CLAUDE_HOME: claude,
    TZ: 'UTC',
  };
  delete env.SKILL_REVIEW_SOURCE;

  return {
    root,
    outDir,
    // review-input, a clean report.json, lock; returns the lines of `## Not checked`
    notChecked() {
      const ri = spawnSync(process.execPath, [CLI, 'review-input', 'acme-skill', 'copilot', ID, '--out', outDir], { cwd: proj, encoding: 'utf8', env });
      assert.equal(ri.status, 0, `review-input: ${ri.stdout}${ri.stderr}`);
      writeFileSync(
        join(outDir, 'report.json'),
        `${JSON.stringify({ wentWrong: [], wentWell: [], notChecked: [], verdict: 'Verdict text.' }, null, 2)}\n`,
      );
      const lk = spawnSync(process.execPath, [CLI, 'lock', outDir], { cwd: root, encoding: 'utf8', env });
      assert.equal(lk.status, 0, `lock: ${lk.stdout}${lk.stderr}`);
      const md = readFileSync(join(outDir, 'locked-report.md'), 'utf8');
      const part = md.split(/^## /m).slice(1).find((p) => p.startsWith('Not checked'));
      assert.ok(part, 'Not checked section present');
      return part.split(/\r?\n/).slice(1).filter((l) => l.trim() !== '');
    },
    cleanup() {
      rmSync(root, { recursive: true, force: true });
    },
  };
}

test('[R181-15] a version found by skill text says the question rules may be newer, and nothing else about the version', () => {
  const fx = makeFixture({ logged: 'v1 text' });
  try {
    assert.deepEqual(fx.notChecked(), [`- ${L_TEXT}`]);
  } finally {
    fx.cleanup();
  }
});

test('[R181-16] an unknown version with a logged skill text names the log text, then the installed question rules', () => {
  const fx = makeFixture({ logged: 'text that no commit holds' });
  try {
    assert.deepEqual(fx.notChecked(), [`- ${L_UNKNOWN}`, `- ${L_RULES_INSTALLED}`]);
  } finally {
    fx.cleanup();
  }
});

test('[R181-17] an unknown version with no logged skill text says the log holds none, then the installed question rules', () => {
  const fx = makeFixture({ logged: undefined });
  try {
    const lines = fx.notChecked();
    assert.deepEqual(lines, [`- ${L_UNKNOWN_NO_TEXT}`, `- ${L_RULES_INSTALLED}`]);
    assert.ok(!lines.includes(`- ${L_UNKNOWN}`), 'the line that names the skill text from the Conversation Log is absent');
  } finally {
    fx.cleanup();
  }
});

test('[R181-18] a version that holds no question rules says none were checked', () => {
  const fx = makeFixture({ ui: false, install: 'c1', logged: 'v1 text' });
  try {
    assert.deepEqual(fx.notChecked(), [`- ${L_NO_RULES}`]);
  } finally {
    fx.cleanup();
  }
});

test('[R181-19] an install whose skill text equals the logged text, with question rules, adds none of these lines', () => {
  const fx = makeFixture({ install: 'c1', logged: 'v1 text' });
  try {
    const lines = fx.notChecked();
    assert.deepEqual(lines, ['None.']);
    for (const l of [L_TEXT, L_UNKNOWN, L_UNKNOWN_NO_TEXT, L_RULES_INSTALLED, L_NO_RULES]) {
      assert.ok(!lines.includes(`- ${l}`), l);
    }
  } finally {
    fx.cleanup();
  }
});
