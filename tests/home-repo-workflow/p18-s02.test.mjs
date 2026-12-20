import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { repoRoot, tempRepo } from '../../core/tools/workflow-core/support/harness.mjs';

const WIN = process.platform === 'win32';
const OPTS = { skip: WIN ? false : 'needs win32 (.cmd stubs)' };

function trackedFiles() {
  const res = spawnSync('git', ['ls-files', '-z'], { cwd: repoRoot, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  assert.equal(res.status, 0, res.stderr);
  return res.stdout.split('\0').filter(Boolean);
}

const OLD_FOLDERS = new Set(['.github', '.claude', '.codex']);

function underOldFolders(paths) {
  return paths.filter((p) => p.includes('/') && OLD_FOLDERS.has(p.split('/')[0].toLowerCase()));
}

test('[R179-02] Git tracks no file under .github/, .claude/, or .codex/ at the root', () => {
  const tracked = trackedFiles();
  assert.ok(tracked.includes('core/user-interaction.md'), 'git ls-files did not list core/user-interaction.md');
  assert.deepEqual(underOldFolders([...tracked.filter((p) => p.startsWith('core/')), '.claude/settings.json']), ['.claude/settings.json']);
  assert.deepEqual(underOldFolders(tracked), []);
});

test('[R179-03] each skill and agent has exactly one tracked source, and Workflow Core sources are in core/', () => {
  const sources = new Map();
  for (const p of trackedFiles()) {
    const parts = p.split('/');
    const file = parts.at(-1);
    let name = null;
    if (file === 'SKILL.md' && parts.length > 1) name = `skill ${parts.at(-2)}`;
    else if (file.endsWith('.agent.md')) name = `agent ${file.slice(0, -'.agent.md'.length)}`;
    if (name !== null) sources.set(name, [...(sources.get(name) ?? []), p]);
  }
  assert.deepEqual(sources.get('skill pull-work'), ['core/skills/pull-work/SKILL.md']);
  assert.deepEqual(sources.get('agent planner'), ['core/agents/planner.agent.md']);
  assert.deepEqual([...sources].filter(([, paths]) => paths.length !== 1), []);
});

// Records the argv of a Harness start, and the hooks file of the session plugin while it exists.
const STUB = `import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const argv = process.argv.slice(2);
const after = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : null);
const read = (path) => (path !== null && existsSync(path) ? readFileSync(path, 'utf8') : null);
const plugin = after('--plugin-dir');
writeFileSync(process.env.WF_STUB_OUT, JSON.stringify({
  cwd: process.cwd(),
  plugin: plugin === null ? null : read(join(plugin, 'hooks', 'hooks.json')),
  settings: read(after('--settings')),
}));
`;

// Every string in a parsed hooks file that runs the guard, one per hook entry.
function guardEntries(text) {
  if (text === null) return 0;
  let count = 0;
  const walk = (value) => {
    if (value === null || typeof value !== 'object') return;
    if (!Array.isArray(value) && Object.values(value).some((v) => typeof v === 'string' && v.includes('guard-locked-tests'))) count += 1;
    for (const child of Object.values(value)) walk(child);
  };
  walk(JSON.parse(text));
  return count;
}

// Hook files that a Harness reads in a repository: settings in .claude/ (both), hooks in .github/hooks/ (Copilot CLI).
const REPO_HOOKS = {
  claude: /^\.claude\/settings(\.local)?\.json$/i,
  copilot: /^(\.claude\/settings(\.local)?|\.github\/hooks\/[^/]+)\.json$/i,
};

test('[Q-one-guard-run] a Launch Script session in Personal.Workflow gets one guard registration in each Harness', OPTS, () => {
  const home = tempRepo();
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'wfone-')));
  try {
    home.write('AGENTS.md', '# Home\n');
    home.commit('init');
    const homeDir = realpathSync.native(home.dir);
    const update = spawnSync(process.execPath, [join(repoRoot, 'scripts', 'update-home.mjs'), homeDir], { cwd: repoRoot, encoding: 'utf8' });
    assert.equal(update.status, 0, update.stdout);

    const bin = join(root, 'bin');
    mkdirSync(bin);
    writeFileSync(join(bin, 'stub.mjs'), STUB);
    for (const name of ['claude', 'copilot']) writeFileSync(join(bin, `${name}.cmd`), '@node "%~dp0stub.mjs" %*\r\n');
    const vars = {};
    for (const [k, v] of Object.entries(process.env)) if (k.toLowerCase() !== 'path') vars[k] = v;
    vars.PATH = `${bin}${delimiter}${process.env.PATH ?? process.env.Path ?? ''}`;

    const tracked = trackedFiles();
    const counts = {};
    for (const harness of ['claude', 'copilot']) {
      const out = join(root, `${harness}.json`);
      const res = spawnSync(process.execPath, [join(homeDir, 'launch.mjs'), harness], {
        cwd: repoRoot,
        env: { ...vars, WF_STUB_OUT: out },
        encoding: 'utf8',
      });
      assert.equal(res.status, 0, res.stdout + res.stderr);
      const record = JSON.parse(readFileSync(out, 'utf8'));
      assert.equal(realpathSync.native(record.cwd).toLowerCase(), realpathSync.native(repoRoot).toLowerCase());
      assert.equal(guardEntries(record.plugin), 1, `${harness}: the session plugin must register the guard once`);
      const repoHooks = tracked.filter((p) => REPO_HOOKS[harness].test(p) && existsSync(join(repoRoot, p)));
      counts[harness] =
        guardEntries(record.plugin) +
        guardEntries(record.settings) +
        repoHooks.reduce((sum, p) => sum + guardEntries(readFileSync(join(repoRoot, p), 'utf8')), 0);
    }
    assert.deepEqual(counts, { claude: 1, copilot: 1 });
  } finally {
    home.cleanup();
    rmSync(root, { recursive: true, force: true });
  }
});
