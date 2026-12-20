import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, isAbsolute, join } from 'node:path';
import { repoRoot, tempRepo } from '../../.github/tools/workflow-core/support/harness.mjs';

const WIN = process.platform === 'win32';
const opts = { skip: !WIN && 'needs Windows .cmd stubs' };

const SHIPPED = {
  permissions: { deny: ['acme-mut'] },
  alwaysThinkingEnabled: true,
  includeCoAuthoredBy: false,
  hooks: { PreToolUse: [{ hooks: [{ type: 'command', command: 'acme-guard' }] }] },
};
const INSTALLED = { permissions: { deny: ['acme-mut'] }, alwaysThinkingEnabled: true, includeCoAuthoredBy: false };

const MUTATION_REVIEWER = readFileSync(join(repoRoot, '.github', 'agents', 'mutation-reviewer.agent.md'), 'utf8');
const BASE_SOURCE = {
  '.github/skills/demo/SKILL.md': '# demo\n',
  '.github/agents/mutation-reviewer.agent.md': MUTATION_REVIEWER,
  '.github/hooks/scripts/guard-locked-tests.mjs': 'export const guard = 1;\n',
  '.github/tools/t/run.mjs': 'export const run = 1;\n',
  '.github/user-interaction.md': '# user interaction\n',
  'language-addons/node-esm/stryker-node-esm/SKILL.md': '---\nname: stryker-node-esm\n---\n',
  'home/launch.mjs': readFileSync(join(repoRoot, 'home', 'launch.mjs'), 'utf8'),
  'core/claude-settings.json': JSON.stringify(SHIPPED, null, 2) + '\n',
};

const STUB = `import { readFileSync, writeFileSync } from 'node:fs';
const argv = process.argv.slice(2);
const i = argv.indexOf('--settings');
let settingsContent = null;
if (i >= 0 && argv[i + 1]) {
  try { settingsContent = readFileSync(argv[i + 1], 'utf8'); } catch { settingsContent = null; }
}
writeFileSync(process.env.WF_STUB_OUT, JSON.stringify({
  name: process.env.WF_STUB_NAME,
  argv,
  cwd: process.cwd(),
  settingsContent,
}));
process.exit(Number(process.env.WF_STUB_EXIT ?? 0));
`;

function put(root, rel, text) {
  const target = join(root, rel);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, text);
}

function makeSource() {
  const src = realpathSync.native(mkdtempSync(join(tmpdir(), 'wfsrc-p16s03-')));
  mkdirSync(join(src, 'scripts'), { recursive: true });
  copyFileSync(join(repoRoot, 'scripts', 'update-home.mjs'), join(src, 'scripts', 'update-home.mjs'));
  for (const [rel, text] of Object.entries(BASE_SOURCE)) put(src, rel, text);
  return src;
}

function makeBin(names) {
  const bin = realpathSync.native(mkdtempSync(join(tmpdir(), 'wfbin-p16s03-')));
  put(bin, 'stub.mjs', STUB);
  for (const name of names) put(bin, `${name}.cmd`, `@"${process.execPath}" "%~dp0stub.mjs" %*\r\n`);
  return bin;
}

// PATH = the stub folder plus only those original entries that hold git and no real Harness.
function makePath(bin) {
  const original = (process.env.PATH ?? process.env.Path ?? '').split(delimiter).filter(Boolean);
  const keep = original.filter((dir) => {
    const has = (n) => ['', '.exe', '.cmd', '.bat', '.com', '.ps1'].some((e) => existsSync(join(dir, n + e)));
    return has('git') && !has('claude') && !has('copilot');
  });
  return [bin, ...keep].join(delimiter);
}

function git(cwd, ...args) {
  const res = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr);
  return res.stdout;
}

function scenario(fn) {
  const src = makeSource();
  const homeRepo = tempRepo();
  homeRepo.write('AGENTS.md', '# Home\n\n- Pointer: see notes\n');
  homeRepo.commit('init');
  const home = realpathSync.native(homeRepo.dir);
  const projectRepo = tempRepo();
  projectRepo.write('AGENTS.md', '# Project\n\n- Stack: node-esm\n');
  projectRepo.commit('init');
  const project = realpathSync.native(projectRepo.dir);
  const bins = [makeBin(['claude', 'copilot']), makeBin(['copilot'])];
  const outDir = realpathSync.native(mkdtempSync(join(tmpdir(), 'wfout-p16s03-')));
  let n = 0;
  const update = () => {
    const res = spawnSync(process.execPath, [join(src, 'scripts', 'update-home.mjs'), home], {
      cwd: src,
      encoding: 'utf8',
    });
    assert.equal(res.status, 0, `update failed: ${res.stdout}${res.stderr}`);
  };
  const run = (args, { cwd, bin = 0 } = {}) => {
    const outFile = join(outDir, `rec-${n++}.json`);
    const env = {};
    for (const [k, v] of Object.entries(process.env)) if (!/^(path|wf_stub_.*)$/i.test(k)) env[k] = v;
    env.Path = makePath(bins[bin]);
    env.WF_STUB_OUT = outFile;
    env.WF_STUB_NAME = String(args[0] ?? '').toLowerCase();
    const res = spawnSync(process.execPath, [join(home, 'launch.mjs'), ...args], {
      cwd: cwd ?? project,
      env,
      encoding: 'utf8',
    });
    const lines = (res.stdout ?? '').split(/\r?\n/);
    while (lines.length && lines[lines.length - 1] === '') lines.pop();
    const record = existsSync(outFile) ? JSON.parse(readFileSync(outFile, 'utf8')) : null;
    return { status: res.status, lines, stdout: res.stdout ?? '', record };
  };
  const settingsPath = join(home, '.workflow-core', 'claude-settings.json');
  const manifestPath = join(home, '.git', 'personal-workflow', 'manifest.json');
  try {
    update();
    fn({ run, update, home, project, settingsPath, manifestPath });
  } finally {
    for (const d of [src, ...bins, outDir]) rmSync(d, { recursive: true, force: true });
    homeRepo.cleanup();
    projectRepo.cleanup();
  }
}

const invalid = (p) => `launch failed: settings-invalid: ${p}; rerun the Update Script`;
const ARG_LINE =
  'launch failed: settings-argument: --settings would replace the shipped preferences; use the direct command in README.md';

test('[R180-06] launch claude prints only the four R38 lines and writes nothing in either repository', opts, () => {
  scenario(({ run, home, project, manifestPath }) => {
    assert.equal(existsSync(join(project, '.claude')), false);
    const before = [git(home, 'status', '--porcelain'), git(project, 'status', '--porcelain')];
    const res = run(['claude']);
    const version = JSON.parse(readFileSync(manifestPath, 'utf8')).version;
    assert.deepEqual(res.lines, [
      `Home Repo: ${home}`,
      `Workflow version: ${version}`,
      'Stack: node-esm',
      'Language Add-on: node-esm (stryker-node-esm)',
    ]);
    assert.ok(res.record, `stub did not run: ${res.stdout}`);
    assert.ok(res.record.argv.includes('--settings'), `no --settings in ${res.record.argv.join(' ')}`);
    assert.equal(existsSync(join(project, '.claude')), false);
    assert.deepEqual([git(home, 'status', '--porcelain'), git(project, 'status', '--porcelain')], before);
  });
});

test('[R180-07] claude gets --settings once, before --continue, with the installed preferences, in both folders', opts, () => {
  scenario(({ run, home, project, settingsPath }) => {
    for (const cwd of [project, home]) {
      const res = run(['claude', '--continue'], { cwd });
      assert.ok(res.record, `stub did not run in ${cwd}: ${res.stdout}`);
      const argv = res.record.argv;
      assert.equal(argv.filter((a) => a === '--settings').length, 1, argv.join(' '));
      const at = argv.indexOf('--settings');
      assert.ok(at >= 0 && at < argv.indexOf('--continue'), argv.join(' '));
      assert.ok(isAbsolute(argv[at + 1]), argv[at + 1]);
      assert.equal(argv[at + 1], settingsPath);
      assert.deepEqual(JSON.parse(res.record.settingsContent), INSTALLED);
    }
  });
});

test('[R180-08] with the installed file missing, copilot and version run and copilot gets no --settings; claude is refused', opts, () => {
  scenario(({ run, settingsPath }) => {
    rmSync(settingsPath, { force: true });
    const copilot = run(['copilot']);
    assert.equal(copilot.status, 0, copilot.stdout);
    assert.ok(copilot.record, `copilot stub did not run: ${copilot.stdout}`);
    assert.equal(copilot.record.argv.includes('--settings'), false);
    assert.equal(copilot.record.argv.some((a) => a.startsWith('--settings')), false);
    const version = run(['version']);
    assert.equal(version.status, 0, version.stdout);
    assert.match(version.lines[0], /^Workflow version: /);
    const claude = run(['claude']);
    assert.deepEqual(claude.lines, [invalid(settingsPath)]);
    assert.equal(claude.record, null);
  });
});

test('[R180-09] a --settings argument fails with settings-argument and starts no Harness', opts, () => {
  scenario(({ run }) => {
    for (const args of [
      ['claude', '--settings', 'my.json'],
      ['claude', '--continue', '--settings=my.json'],
    ]) {
      const res = run(args);
      assert.deepEqual(res.lines, [ARG_LINE], args.join(' '));
      assert.equal(res.status, 1);
      assert.equal(res.record, null);
    }
  });
});

test('[R180-10] --settings after -- for claude and any --settings for copilot reach the Harness unchanged', opts, () => {
  scenario(({ run, settingsPath }) => {
    const claude = run(['claude', '--', '--settings']);
    assert.equal(claude.status, 0, claude.stdout);
    assert.ok(claude.record, `claude stub did not run: ${claude.stdout}`);
    const argv = claude.record.argv;
    assert.deepEqual(argv.slice(-2), ['--', '--settings']);
    const at = argv.indexOf('--settings');
    assert.ok(at >= 0 && at < argv.indexOf('--'), `shipped --settings missing: ${argv.join(' ')}`);
    assert.equal(argv[at + 1], settingsPath);
    const copilot = run(['copilot', '--settings', 'my.json']);
    assert.equal(copilot.status, 0, copilot.stdout);
    assert.ok(copilot.record, `copilot stub did not run: ${copilot.stdout}`);
    assert.deepEqual(copilot.record.argv.slice(-2), ['--settings', 'my.json']);
    assert.equal(copilot.record.argv.filter((a) => a === '--settings').length, 1);
    assert.equal(copilot.record.argv.includes(settingsPath), false);
  });
});

test('[R180-11] an edited or deleted installed file fails with settings-invalid; an Update Script run repairs it', opts, () => {
  scenario(({ run, update, settingsPath }) => {
    assert.equal(existsSync(settingsPath), true, 'the Update Script must install the preferences file');
    writeFileSync(settingsPath, readFileSync(settingsPath, 'utf8') + ' ');
    const edited = run(['claude']);
    assert.deepEqual(edited.lines, [invalid(settingsPath)]);
    assert.equal(edited.status, 1);
    assert.equal(edited.record, null);
    rmSync(settingsPath, { force: true });
    const deleted = run(['claude']);
    assert.deepEqual(deleted.lines, [invalid(settingsPath)]);
    assert.equal(deleted.status, 1);
    assert.equal(deleted.record, null);
    update();
    const repaired = run(['claude']);
    assert.equal(repaired.status, 0, repaired.stdout);
    assert.ok(repaired.record, `stub did not run: ${repaired.stdout}`);
  });
});

test('[R180-12] a completed manifest with no record of the preferences fails with settings-invalid', opts, () => {
  scenario(({ run, settingsPath, manifestPath }) => {
    assert.equal(existsSync(settingsPath), true, 'the Update Script must install the preferences file');
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    writeFileSync(
      manifestPath,
      JSON.stringify({ version: manifest.version, status: manifest.status, files: manifest.files }, null, 2) + '\n',
    );
    const res = run(['claude']);
    assert.deepEqual(res.lines, [invalid(settingsPath)]);
    assert.equal(res.status, 1);
    assert.equal(res.record, null);
  });
});

test('[R180-13] with the installed file deleted, failures come in the order settings-argument, harness-not-installed, update-incomplete', opts, () => {
  scenario(({ run, settingsPath, manifestPath }) => {
    rmSync(settingsPath, { force: true });
    const a = run(['claude', '--settings', 'my.json']);
    assert.deepEqual(a.lines, [ARG_LINE]);
    assert.equal(a.status, 1);
    assert.equal(a.record, null);
    const b = run(['claude', '--settings', 'my.json'], { bin: 1 });
    assert.deepEqual(b.lines, ['launch failed: harness-not-installed: claude']);
    assert.equal(b.status, 1);
    assert.equal(b.record, null);
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    writeFileSync(manifestPath, JSON.stringify({ ...manifest, status: 'incomplete' }, null, 2) + '\n');
    const c = run(['claude', '--settings', 'my.json'], { bin: 1 });
    assert.deepEqual(c.lines, ['launch failed: update-incomplete: rerun scripts/update-home.mjs']);
    assert.equal(c.status, 1);
    assert.equal(c.record, null);
  });
});
