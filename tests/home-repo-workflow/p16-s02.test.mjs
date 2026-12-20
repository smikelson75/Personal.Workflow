import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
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
import { repoRoot, tempRepo } from '../../.github/tools/workflow-core/support/harness.mjs';

const SETTINGS_SOURCE = 'core/claude-settings.json';
const SETTINGS_HOME = '.workflow-core/claude-settings.json';

const PREFS = {
  autoMemoryEnabled: false,
  permissions: { deny: ['acme-mut', 'acme-mut-two'] },
  skillOverrides: { demo: 'off' },
};

function settingsText(prefs = PREFS, withHooks = true) {
  const body = withHooks ? { ...prefs, hooks: { PreToolUse: [{ matcher: 'acme-mut', hooks: [] }] } } : prefs;
  return JSON.stringify(body, null, 2) + '\n';
}

const SOURCE_FILES = {
  '.github/skills/demo/SKILL.md': 'line one\nline two\n',
  '.github/agents/demo.agent.md': '---\nname: demo\n---\nDemo agent\n',
  '.github/hooks/h.mjs': 'export const hook = 1;\n',
  '.github/tools/t/run.mjs': 'export const run = 1;\n',
  '.github/user-interaction.md': '# user interaction\n',
  'language-addons/stk/ad/SKILL.md': '# add-on skill\n',
  'home/launch.mjs': 'export const launch = 1;\n',
};

function put(root, rel, text) {
  const target = join(root, rel);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, text);
}

function makeSource(overrides = {}) {
  const src = realpathSync.native(mkdtempSync(join(tmpdir(), 'wfsrc-')));
  const realScript = join(repoRoot, 'scripts', 'update-home.mjs');
  if (existsSync(realScript)) {
    mkdirSync(join(src, 'scripts'), { recursive: true });
    copyFileSync(realScript, join(src, 'scripts', 'update-home.mjs'));
  }
  const files = { [SETTINGS_SOURCE]: settingsText(), ...SOURCE_FILES, ...overrides };
  for (const [rel, text] of Object.entries(files)) {
    if (text !== null) put(src, rel, text);
  }
  return src;
}

function makeHome(extra = {}) {
  const repo = tempRepo();
  repo.write('AGENTS.md', '# Home\n\n- Pointer: see notes\n');
  for (const [rel, text] of Object.entries(extra)) repo.write(rel, text);
  repo.commit('init');
  return { repo, dir: realpathSync.native(repo.dir) };
}

function runScript(script, home, cwd) {
  const res = spawnSync(process.execPath, [script, home], { cwd, encoding: 'utf8' });
  const out = (res.stdout ?? '').split(/\r?\n/);
  while (out.length && out[out.length - 1] === '') out.pop();
  return { status: res.status, lines: out, stdout: res.stdout ?? '' };
}

function update(src, home) {
  return runScript(join(src, 'scripts', 'update-home.mjs'), home, src);
}

function withFixture(fn, { overrides, homeExtra } = {}) {
  const src = makeSource(overrides);
  const { repo, dir } = makeHome(homeExtra);
  try {
    fn({ src, home: dir });
  } finally {
    repo.cleanup();
    rmSync(src, { recursive: true, force: true });
  }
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

function gitPorcelain(home) {
  const res = spawnSync('git', ['status', '--porcelain'], { cwd: home, encoding: 'utf8' });
  return res.stdout;
}

function installedPrefs(home) {
  const target = join(home, SETTINGS_HOME);
  assert.ok(existsSync(target), `${SETTINGS_HOME} missing`);
  return JSON.parse(readFileSync(target, 'utf8'));
}

function filesLine(res) {
  return res.lines.find((l) => l.startsWith('Files: '));
}

function versionOf(res) {
  const m = /^Workflow version: (\S+) -> (\S+)$/.exec(res.lines[1] ?? '');
  assert.ok(m, `no version line in: ${res.stdout}`);
  return { old: m[1], next: m[2] };
}

test('[R180-01] the installed preferences hold the three preferences without hooks and git stays clean', () => {
  withFixture(({ src, home }) => {
    const res = update(src, home);
    assert.equal(res.status, 0, res.stdout);
    assert.deepEqual(installedPrefs(home), PREFS);
    assert.equal('hooks' in installedPrefs(home), false);
    assert.equal(filesLine(res), 'Files: 9 installed, 0 replaced, 0 removed');
    assert.equal(gitPorcelain(home), '');
  });
});

test('[R180-02] a changed preference value is replaced and changes the version', () => {
  withFixture(({ src, home }) => {
    const first = update(src, home);
    assert.equal(first.status, 0, first.stdout);
    assert.deepEqual(installedPrefs(home), PREFS);
    const v = versionOf(first).next;
    const changed = { ...PREFS, autoMemoryEnabled: true };
    put(src, SETTINGS_SOURCE, settingsText(changed));
    const second = update(src, home);
    assert.equal(second.status, 0, second.stdout);
    const w = versionOf(second);
    assert.equal(w.old, v);
    assert.notEqual(w.next, v);
    assert.equal(filesLine(second), 'Files: 0 installed, 1 replaced, 0 removed');
    assert.deepEqual(installedPrefs(home), changed);
  });
});

test('[R180-03] the Home Repo own .claude settings files stay byte-identical, and none is created', () => {
  const committed = '{ "mine": true }\n';
  const local = '{"local":  1}\r\n';
  // The ignored local file must exist before the update, so write it after the commit.
  const src = makeSource();
  const { repo, dir } = makeHome({ '.gitignore': '.claude/settings.local.json\n', '.claude/settings.json': committed });
  try {
    put(dir, '.claude/settings.local.json', local);
    const res = update(src, dir);
    assert.equal(res.status, 0, res.stdout);
    assert.deepEqual(installedPrefs(dir), PREFS);
    assert.ok(readFileSync(join(dir, '.claude/settings.json')).equals(Buffer.from(committed)));
    assert.ok(readFileSync(join(dir, '.claude/settings.local.json')).equals(Buffer.from(local)));
  } finally {
    repo.cleanup();
    rmSync(src, { recursive: true, force: true });
  }
  withFixture(({ src: s, home }) => {
    const res = update(s, home);
    assert.equal(res.status, 0, res.stdout);
    assert.deepEqual(installedPrefs(home), PREFS);
    assert.equal(existsSync(join(home, '.claude/settings.json')), false);
    assert.equal(existsSync(join(home, '.claude/settings.local.json')), false);
  });
});

test('[R180-04] a hand-edited installed preferences file is restored on the next run', () => {
  withFixture(({ src, home }) => {
    const first = update(src, home);
    assert.equal(first.status, 0, first.stdout);
    assert.ok(existsSync(join(home, SETTINGS_HOME)), `${SETTINGS_HOME} missing`);
    const earlier = readFileSync(join(home, SETTINGS_HOME));
    writeFileSync(join(home, SETTINGS_HOME), '{"edited": true}\n');
    const second = update(src, home);
    assert.equal(second.status, 0, second.stdout);
    assert.ok(readFileSync(join(home, SETTINGS_HOME)).equals(earlier));
    assert.equal(filesLine(second), 'Files: 0 installed, 1 replaced, 0 removed');
  });
});

test('[R180-05] the real source installs core/claude-settings.json without hooks', () => {
  const { repo, dir } = makeHome();
  try {
    const res = runScript(join(repoRoot, 'scripts', 'update-home.mjs'), dir, repoRoot);
    assert.equal(res.status, 0, res.stdout);
    const sourcePath = join(repoRoot, SETTINGS_SOURCE);
    assert.ok(existsSync(sourcePath), `${SETTINGS_SOURCE} missing in the real source`);
    const source = JSON.parse(readFileSync(sourcePath, 'utf8'));
    assert.ok('hooks' in source, 'source has no hooks key');
    assert.ok(Array.isArray(source.permissions?.deny) && source.permissions.deny.length > 0, 'deny list empty');
    const { hooks, ...rest } = source;
    assert.deepEqual(installedPrefs(dir), rest);
  } finally {
    repo.cleanup();
  }
});

const BAD_SETTINGS = [
  ['not JSON', 'this is not json\n'],
  ['a JSON list', '[]\n'],
  ['null', 'null\n'],
  ['no permissions', '{"autoMemoryEnabled": false}\n'],
  ['deny as a string', '{"permissions": {"deny": "PowerShell"}}\n'],
  ['empty deny list', '{"permissions": {"deny": []}}\n'],
  ['deny with a number', '{"permissions": {"deny": ["PowerShell", 1]}}\n'],
];

test('[R36-21] a malformed core/claude-settings.json fails with invalid-settings and changes nothing', () => {
  for (const [label, text] of BAD_SETTINGS) {
    withFixture(({ src, home }) => {
      const before = snapshot(home);
      const res = update(src, home);
      assert.deepEqual(res.lines, ['update failed: invalid-settings: core/claude-settings.json'], `${label}: ${res.stdout}`);
      assert.equal(res.status, 1, label);
      assert.deepEqual(snapshot(home), before, `${label}: Home Repo changed`);
    }, { overrides: { [SETTINGS_SOURCE]: text } });
  }
});

test('[R36-22] an invalid agent is reported before a malformed settings file', () => {
  withFixture(({ src, home }) => {
    const res = update(src, home);
    assert.equal(res.status, 1, res.stdout);
    assert.deepEqual(res.lines, ['update failed: invalid-agent: .github/agents/bad.agent.md']);
  }, { overrides: { '.github/agents/bad.agent.md': 'no frontmatter here\n', [SETTINGS_SOURCE]: 'not json\n' } });
});
