// P53 S26: the full suite runs when the path of the installed skills holds a character that a shell reads.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { test } from 'node:test';
import { SCRIPT, gateRepo, id } from '../../support/gate-repo.mjs';
import { repoRoot } from '../../support/harness.mjs';

const TRACE = `\`node ${SCRIPT} trace calc P04\` ${id('R3', '01')} ${id('R3', '02')}`;
const SUITE_LINE = 'node -v && node --test "tests/calc/unit/*.test.mjs" "tests/unit/*.test.mjs"';
const LOCKED_UNIT = 'tests/calc/unit/p04-s02.test.mjs';
const SKILLS = 'core/skills';
const PLAIN_FOLDER = 'ab';
const WINDOWS = process.platform === 'win32';
// Windows allows no `|` in a folder name, so `a|b` runs on POSIX only.
const SHELL_FOLDERS = WINDOWS ? ['a;b'] : ['a;b', 'a|b'];

// The `sh.exe` of the Git that owns `git --exec-path`, searched in that folder and each folder above it, or null.
function gitShell() {
  const found = spawnSync('git', ['--exec-path'], { encoding: 'utf8' });
  if (found.status !== 0) return null;
  for (let folder = found.stdout.trim(); folder !== dirname(folder); folder = dirname(folder)) {
    const shell = [join(folder, 'bin', 'sh.exe'), join(folder, 'usr', 'bin', 'sh.exe')].find((path) =>
      existsSync(path),
    );
    if (shell) return shell;
  }
  return null;
}

// On Windows the shell that `ComSpec` names; elsewhere the shell is already a POSIX shell.
const SHELL = WINDOWS ? gitShell() : null;

// Starts the gate-suites.mjs of the copied skills in `dir`. On Windows, `ComSpec` in any spelling names `SHELL` only.
function runIn(skills, dir, ...args) {
  const env = { ...process.env };
  delete env.WORKFLOW_HOME;
  delete env.NODE_OPTIONS;
  if (WINDOWS) {
    for (const name of Object.keys(env)) {
      if (name.toLowerCase() === 'comspec') delete env[name];
    }
    env.ComSpec = SHELL;
  }
  const script = join(skills, relative(SKILLS, SCRIPT));
  const res = spawnSync(process.execPath, [script, ...args], { cwd: dir, encoding: 'utf8', env });
  return { status: res.status, lines: res.stdout.split(/\r?\n/).filter((line) => line !== '') };
}

// Copies `core/skills` into the folder `folder`, then shows what its `run` and `trace` give for `calc` P04, where the
// locked unit suite passes the IDs 01 and 02 and the parser case passes.
function observe(folder) {
  const parent = mkdtempSync(join(tmpdir(), 'wfs26-'));
  try {
    const skills = join(parent, folder);
    cpSync(join(repoRoot, SKILLS), skills, { recursive: true });
    const gate = gateRepo({ products: {}, suite: SUITE_LINE, trace: TRACE });
    try {
      rmSync(join(gate.dir, 'tests/calc/sum.test.mjs'));
      gate.tests(LOCKED_UNIT, [
        { title: `[${id('R3', '01')}] adds two prices` },
        { title: `[${id('R3', '02')}] totals` },
      ]);
      gate.commit('test(calc): add P04 tests');
      const run = runIn(skills, gate.dir, 'run', 'calc', 'P04');
      const trace = runIn(skills, gate.dir, 'trace', 'calc', 'P04');
      return {
        runStatus: run.status,
        passed: run.lines.filter((line) => line.startsWith('Suite: pass')),
        breaks: run.lines.filter((line) => line.startsWith('Break:')),
        traceStatus: trace.status,
        traceLines: trace.lines,
      };
    } finally {
      gate.cleanup();
    }
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
}

const PASSED = {
  runStatus: 0,
  passed: ['Suite: pass - 3 tests'],
  breaks: [],
  traceStatus: 0,
  traceLines: ['Traceability: pass - 2 IDs'],
};

const skip = WINDOWS && SHELL === null ? 'no sh.exe of Git found beside `git --exec-path`' : false;

test('[R170-68] the full suite runs from skills in a folder whose name a shell reads', { skip }, () => {
  const plain = observe(PLAIN_FOLDER);
  // The same copy, suite line, and shell pass from a plain folder, so only the folder name can fail the others.
  assert.deepEqual(plain, PASSED);

  const seen = Object.fromEntries(SHELL_FOLDERS.map((folder) => [folder, observe(folder)]));

  assert.deepEqual(seen, Object.fromEntries(SHELL_FOLDERS.map((folder) => [folder, PASSED])));
});
