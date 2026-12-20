import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { repoRoot, tempRepo } from '../../core/tools/workflow-core/support/harness.mjs';

const SETTINGS = '{\n  "permissions": {\n    "deny": [\n      "acme-mut"\n    ]\n  }\n}\n';
const SKILL = 'line one\nline two\n';
const UI = '# user interaction\n';

const COMPLETE = {
  'core/skills/demo/SKILL.md': SKILL,
  'core/agents/demo.agent.md': '---\nname: demo\n---\nDemo agent\n',
  'core/hooks/h.mjs': 'export const hook = 1;\n',
  'core/tools/t/run.mjs': 'export const run = 1;\n',
  'core/user-interaction.md': UI,
  'core/claude-settings.json': SETTINGS,
  'language-addons/stk/ad/SKILL.md': '# add-on skill\n',
  'home/launch.mjs': 'export const launch = 1;\n',
};

function put(root, rel, text) {
  const target = join(root, rel);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, text);
}

function makeSource(files = COMPLETE, { without = [], extra = {} } = {}) {
  const src = realpathSync.native(mkdtempSync(join(tmpdir(), 'wfsrc-')));
  mkdirSync(join(src, 'scripts'), { recursive: true });
  cpSync(join(repoRoot, 'scripts', 'update-home.mjs'), join(src, 'scripts', 'update-home.mjs'));
  for (const [rel, text] of Object.entries({ ...files, ...extra })) {
    if (!without.some((w) => rel === w || rel.startsWith(`${w}/`))) put(src, rel, text);
  }
  return src;
}

function makeHome() {
  const repo = tempRepo();
  repo.write('AGENTS.md', '# Home\n\n- Pointer: see notes\n');
  repo.commit('init');
  return { repo, dir: realpathSync.native(repo.dir) };
}

function update(src, home) {
  const res = spawnSync(process.execPath, [join(src, 'scripts', 'update-home.mjs'), home], { cwd: src, encoding: 'utf8' });
  const out = (res.stdout ?? '').split(/\r?\n/);
  while (out.length && out[out.length - 1] === '') out.pop();
  return { status: res.status, lines: out, stdout: res.stdout ?? '' };
}

function snapshot(root) {
  const out = {};
  const walk = (abs, rel) => {
    for (const entry of readdirSync(abs, { withFileTypes: true })) {
      const childAbs = join(abs, entry.name);
      const childRel = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        out[`${childRel}/`] = 'dir';
        walk(childAbs, childRel);
      } else {
        out[childRel] = createHash('sha256').update(readFileSync(childAbs)).digest('hex');
      }
    }
  };
  walk(root, '');
  return out;
}

function listFiles(root) {
  return Object.keys(snapshot(root)).filter((p) => !p.endsWith('/') && !p.startsWith('.git/'));
}

const FORBIDDEN_FOLDERS = new Set(['.github', '.claude', '.codex', '.agents']);
const FORBIDDEN_FILES = new Set(['AGENTS.md', 'CLAUDE.md', 'CLAUDE.local.md', 'copilot-instructions.md', '.mcp.json']);

function forbiddenIn(paths) {
  return paths.filter((p) => {
    if (!p.startsWith('core/')) return false;
    const parts = p.split('/');
    return parts.slice(0, -1).some((s) => FORBIDDEN_FOLDERS.has(s)) || FORBIDDEN_FILES.has(parts.at(-1));
  });
}

test('[R179-01] core/ holds the source layout, no Harness-loaded name, and a core-only copy installs', () => {
  const ls = spawnSync('git', ['-c', 'core.quotepath=off', 'ls-files', 'core'], { cwd: repoRoot, encoding: 'utf8' });
  assert.equal(ls.status, 0, ls.stderr);
  const tracked = ls.stdout.split(/\r?\n/).filter(Boolean);
  for (const folder of ['agents', 'hooks', 'skills', 'tools']) {
    assert.ok(tracked.some((p) => p.startsWith(`core/${folder}/`)), `core/${folder}/ holds no tracked file`);
  }
  assert.ok(tracked.includes('core/user-interaction.md'), 'core/user-interaction.md not tracked');
  assert.ok(tracked.includes('core/claude-settings.json'), 'core/claude-settings.json not tracked');
  assert.deepEqual(forbiddenIn(tracked), []);
  assert.deepEqual(forbiddenIn([...tracked, 'core/skills/pull-work/CLAUDE.md']), ['core/skills/pull-work/CLAUDE.md']);

  const src = realpathSync.native(mkdtempSync(join(tmpdir(), 'wfreal-')));
  const { repo, dir } = makeHome();
  try {
    for (const name of ['core', 'language-addons', 'home', 'scripts']) {
      cpSync(join(repoRoot, name), join(src, name), { recursive: true });
    }
    const res = update(src, dir);
    assert.equal(res.status, 0, res.stdout);
    assert.match(res.lines[1], /^Workflow version: none -> [0-9a-f]{7}$/);
  } finally {
    repo.cleanup();
    rmSync(src, { recursive: true, force: true });
  }
});

test('[R36-23] old-folder files change neither the version, the counts, nor the installed paths', () => {
  const plain = makeSource();
  const polluted = makeSource(COMPLETE, {
    extra: {
      '.github/skills/old/SKILL.md': '# old skill\n',
      '.github/hooks/locked-tests.json': '{}\n',
      '.claude/skills/old/SKILL.md': '# old skill\n',
      '.codex/hooks.json': '{}\n',
    },
  });
  const a = makeHome();
  const b = makeHome();
  try {
    const ra = update(plain, a.dir);
    const rb = update(polluted, b.dir);
    assert.equal(ra.status, 0, ra.stdout);
    assert.equal(rb.status, 0, rb.stdout);
    assert.match(ra.lines[1], /^Workflow version: none -> [0-9a-f]{7}$/);
    assert.equal(rb.lines[1], ra.lines[1]);
    assert.match(ra.lines[2], /^Files: /);
    assert.equal(rb.lines[2], ra.lines[2]);
    for (const dir of [a.dir, b.dir]) {
      const bad = listFiles(dir).filter((p) => /(^|[\\/])old([\\/]|$)/.test(p) || p.includes('locked-tests.json'));
      assert.deepEqual(bad, []);
    }
  } finally {
    a.repo.cleanup();
    b.repo.cleanup();
    rmSync(plain, { recursive: true, force: true });
    rmSync(polluted, { recursive: true, force: true });
  }
});

test('[R36-24] a source that lacks a required part fails with incomplete-source naming the first missing one', () => {
  const required = [
    'core/skills',
    'core/agents',
    'core/hooks',
    'core/tools',
    'core/user-interaction.md',
    'core/claude-settings.json',
    'language-addons',
  ];
  const cases = required.map((missing) => ({ label: missing, without: [missing], expected: missing }));
  cases.push({ label: 'agents and tools', without: ['core/agents', 'core/tools'], expected: 'core/agents' });
  for (const { label, without, expected } of cases) {
    const src = makeSource(COMPLETE, { without });
    const { repo, dir } = makeHome();
    try {
      const before = snapshot(dir);
      const res = update(src, dir);
      assert.deepEqual(res.lines, [`update failed: incomplete-source: ${expected}`], `${label}: ${res.stdout}`);
      assert.equal(res.status, 1, label);
      assert.deepEqual(snapshot(dir), before, `${label}: Home Repo changed`);
    } finally {
      repo.cleanup();
      rmSync(src, { recursive: true, force: true });
    }
  }
  const legacy = {
    '.github/skills/demo/SKILL.md': SKILL,
    '.github/agents/demo.agent.md': '---\nname: demo\n---\nDemo agent\n',
    '.github/hooks/h.mjs': 'export const hook = 1;\n',
    '.github/tools/t/run.mjs': 'export const run = 1;\n',
    '.github/user-interaction.md': UI,
    'language-addons/stk/ad/SKILL.md': '# add-on skill\n',
    'home/launch.mjs': 'export const launch = 1;\n',
  };
  const src = makeSource(legacy);
  const { repo, dir } = makeHome();
  try {
    const before = snapshot(dir);
    const res = update(src, dir);
    assert.deepEqual(res.lines, ['update failed: incomplete-source: core/skills'], res.stdout);
    assert.equal(res.status, 1);
    assert.deepEqual(snapshot(dir), before);
  } finally {
    repo.cleanup();
    rmSync(src, { recursive: true, force: true });
  }
});

test('[R36-25] the first run after the move deletes the recorded locked-tests.json and installs from core/', () => {
  const src = makeSource({
    'core/skills/demo/SKILL.md': SKILL,
    'core/user-interaction.md': UI,
    'core/claude-settings.json': SETTINGS,
  });
  for (const empty of ['core/agents', 'core/hooks', 'core/tools', 'language-addons']) {
    mkdirSync(join(src, empty), { recursive: true });
  }
  const { repo, dir } = makeHome();
  try {
    const agentsBefore = readFileSync(join(dir, 'AGENTS.md'));
    put(dir, '.claude/skills/demo/SKILL.md', SKILL);
    put(dir, '.workflow-core/user-interaction.md', UI);
    put(dir, '.workflow-core/hooks/locked-tests.json', '{}\n');
    const manifest = {
      version: 'abc1234',
      status: 'complete',
      files: ['.claude/skills/demo/SKILL.md', '.workflow-core/hooks/locked-tests.json', '.workflow-core/user-interaction.md'],
    };
    put(dir, '.git/personal-workflow/manifest.json', JSON.stringify(manifest, null, 2) + '\n');

    const res = update(src, dir);
    assert.equal(res.status, 0, res.stdout);
    assert.match(res.lines[1], /^Workflow version: abc1234 -> [0-9a-f]{7}$/);
    assert.notEqual(res.lines[1], 'Workflow version: abc1234 -> abc1234');
    assert.equal(res.lines[2], 'Files: 1 installed, 0 replaced, 1 removed');
    assert.equal(existsSync(join(dir, '.workflow-core/hooks/locked-tests.json')), false);
    assert.equal(existsSync(join(dir, '.claude/skills/demo/SKILL.md')), true);
    assert.ok(readFileSync(join(dir, 'AGENTS.md')).equals(agentsBefore));
    const status = spawnSync('git', ['status', '--porcelain'], { cwd: dir, encoding: 'utf8' });
    assert.equal(status.stdout, '');
  } finally {
    repo.cleanup();
    rmSync(src, { recursive: true, force: true });
  }
});
