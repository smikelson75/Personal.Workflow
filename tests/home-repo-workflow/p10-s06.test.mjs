import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, relative, sep } from 'node:path';
import { repoRoot, tempRepo } from '../../.github/tools/workflow-core/support/harness.mjs';

const WIN = process.platform === 'win32';
const OPTS = { skip: WIN ? false : 'needs win32 (.cmd stubs)' };

const STUB = `import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const argv = process.argv.slice(2);
function walk(root, rel, out) {
  for (const name of readdirSync(join(root, rel))) {
    const r = rel ? rel + '/' + name : name;
    if (statSync(join(root, r)).isDirectory()) walk(root, r, out);
    else out[r] = readFileSync(join(root, r), 'utf8');
  }
}
let plugin = null;
const i = argv.indexOf('--plugin-dir');
if (i >= 0 && argv[i + 1] && existsSync(argv[i + 1])) {
  plugin = {};
  walk(argv[i + 1], '', plugin);
}
writeFileSync(process.env.WF_STUB_OUT, JSON.stringify({ name: 'stub', argv, cwd: process.cwd(), plugin }));
process.exit(Number(process.env.WF_STUB_EXIT ?? 0));
`;

function put(root, rel, text) {
  const target = join(root, rel);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, text);
}

function makeSource() {
  const dir = realpathSync.native(mkdtempSync(join(tmpdir(), 'wfsrc-')));
  for (const folder of ['.github', 'core', 'language-addons', 'home', 'scripts']) {
    cpSync(join(repoRoot, folder), join(dir, folder), {
      recursive: true,
      filter: (src) => {
        const parts = relative(repoRoot, src).split(sep);
        return !parts.includes('tests') && !parts.includes('.git') && !parts.includes('node_modules');
      },
    });
  }
  return dir;
}

function makeBin() {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'wfbin-')));
  const bin = join(root, 'bin');
  mkdirSync(bin);
  put(bin, 'claude.cmd', '@node "%~dp0stub.mjs" %*\r\n');
  put(bin, 'stub.mjs', STUB);
  return { root, bin };
}

function runUpdate(src, homeDir) {
  return spawnSync(process.execPath, [join(src, 'scripts', 'update-home.mjs'), homeDir], {
    cwd: src,
    encoding: 'utf8',
  });
}

test('[R130-21] language-addons holds no mutation-testing folder and no non-README file mentions protocol.md or mutation-testing/', () => {
  const addonsRoot = join(repoRoot, 'language-addons');
  const dirs = [];
  const offending = [];

  function walk(dir) {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) {
        if (name === 'mutation-testing') dirs.push(relative(repoRoot, full).replaceAll('\\', '/'));
        walk(full);
      } else if (name !== 'README.md') {
        const text = readFileSync(full, 'utf8');
        if (text.includes('protocol.md') || text.includes('mutation-testing/')) {
          offending.push(relative(repoRoot, full).replaceAll('\\', '/'));
        }
      }
    }
  }

  walk(addonsRoot);
  assert.deepEqual(dirs, [], `unexpected mutation-testing folder(s): ${dirs.join(', ')}`);
  assert.deepEqual(offending, [], `unexpected protocol.md or mutation-testing/ mention(s): ${offending.join(', ')}`);
});

test('[R130-22] Update Script removes .workflow-core/language-addons/mutation-testing/protocol.md from an older install', () => {
  const src = makeSource();
  const homeRepo = tempRepo();
  const home = realpathSync.native(homeRepo.dir);
  try {
    homeRepo.write('AGENTS.md', '# Home\n');
    homeRepo.commit('init');

    put(src, 'language-addons/mutation-testing/protocol.md', '# legacy protocol\n');
    const first = runUpdate(src, home);
    assert.equal(first.status, 0, (first.stdout ?? '') + (first.stderr ?? ''));
    const installedProtocol = join(home, '.workflow-core', 'language-addons', 'mutation-testing', 'protocol.md');
    assert.ok(existsSync(installedProtocol), 'expected protocol.md to be installed by the older source');

    rmSync(join(src, 'language-addons', 'mutation-testing'), { recursive: true, force: true });
    const second = runUpdate(src, home);
    assert.equal(second.status, 0, (second.stdout ?? '') + (second.stderr ?? ''));
    assert.equal(existsSync(installedProtocol), false, 'expected protocol.md to be removed on rerun');

    const match = (second.stdout ?? '').match(/^Files: \d+ installed, \d+ replaced, (\d+) removed$/m);
    assert.ok(match, `Files: line missing from output:\n${second.stdout}`);
    assert.ok(Number(match[1]) >= 1, `expected removed >= 1, got ${match[1]} in:\n${second.stdout}`);
  } finally {
    homeRepo.cleanup();
    rmSync(src, { recursive: true, force: true });
  }
});

test('[R130-23] launch claude for node-javascript prints the Language Add-on line and carries no skills/mutation-testing/ file', OPTS, () => {
  const src = makeSource();
  const homeRepo = tempRepo();
  const home = realpathSync.native(homeRepo.dir);
  const project = tempRepo();
  const b = makeBin();
  try {
    homeRepo.write('AGENTS.md', '# Home\n');
    homeRepo.commit('init');
    const upd = runUpdate(src, home);
    assert.equal(upd.status, 0, (upd.stdout ?? '') + (upd.stderr ?? ''));

    project.write('AGENTS.md', '# Project\n\n- Stack: node-javascript\n');
    project.commit('init');

    const out = join(b.root, 'claude.json');
    const vars = {};
    for (const [k, v] of Object.entries(process.env)) if (k.toLowerCase() !== 'path') vars[k] = v;
    vars.PATH = `${b.bin}${delimiter}${process.env.PATH ?? process.env.Path ?? ''}`;
    vars.WF_STUB_OUT = out;

    const run = spawnSync(process.execPath, [join(home, 'launch.mjs'), 'claude'], {
      cwd: realpathSync.native(project.dir),
      env: vars,
      encoding: 'utf8',
    });
    assert.equal(run.status, 0, (run.stdout ?? '') + (run.stderr ?? ''));
    const lines = (run.stdout ?? '').split(/\r?\n/);
    assert.ok(
      lines.includes('Language Add-on: node-javascript (eslint-javascript, stryker-javascript, vitest-javascript)'),
      run.stdout,
    );
    assert.ok(existsSync(out), 'claude stub did not run');
    const record = JSON.parse(readFileSync(out, 'utf8'));
    assert.ok(record.plugin, 'plugin folder was missing during the run');
    const sharedKeys = Object.keys(record.plugin).filter((k) => k.startsWith('skills/mutation-testing/'));
    assert.deepEqual(sharedKeys, [], `unexpected shared skill files: ${sharedKeys.join(', ')}`);
  } finally {
    homeRepo.cleanup();
    project.cleanup();
    rmSync(src, { recursive: true, force: true });
    rmSync(b.root, { recursive: true, force: true });
  }
});
