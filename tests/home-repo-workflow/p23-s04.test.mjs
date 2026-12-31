import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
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
import { repoRoot, tempRepo } from '../../core/tools/workflow-core/support/harness.mjs';

const REFS = 'core/skills/demo/refs';
const HOME_SKILL = '.claude/skills/demo';
const HOME_REFS = `${HOME_SKILL}/refs`;
const BLOCKED = '.workflow-core/user-interaction.md';
const OLD_REFS = '# refs as one file\n';
const NEW_REF = '# refs as a folder\n';

const SOURCE_FILES = {
  'core/skills/demo/SKILL.md': '# demo skill\n',
  'core/agents/demo.agent.md': '---\nname: demo\n---\nDemo agent\n',
  'core/hooks/h.mjs': 'export const hook = 1;\n',
  'core/tools/t/run.mjs': 'export const run = 1;\n',
  'core/user-interaction.md': '# user interaction\n',
  'core/claude-settings.json': '{\n  "permissions": {\n    "deny": [\n      "PowerShell"\n    ]\n  }\n}\n',
  'language-addons/stk/ad/SKILL.md': '# add-on skill\n',
  'home/launch.mjs': 'export const launch = 1;\n',
};

function put(root, rel, text) {
  const target = join(root, rel);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, text);
}

function update(src, home) {
  const res = spawnSync(process.execPath, [join(src, 'scripts', 'update-home.mjs'), home], {
    cwd: src,
    encoding: 'utf8',
  });
  return { status: res.status, stdout: res.stdout, lines: res.stdout.split(/\r?\n/).filter((line) => line !== '') };
}

// Runs fn with a source that is already installed in a Home Repo.
function withInstalled(extraFiles, fn) {
  const src = realpathSync.native(mkdtempSync(join(tmpdir(), 'wfsrc-')));
  const repo = tempRepo();
  try {
    mkdirSync(join(src, 'scripts'));
    copyFileSync(join(repoRoot, 'scripts', 'update-home.mjs'), join(src, 'scripts', 'update-home.mjs'));
    for (const [rel, text] of Object.entries({ ...SOURCE_FILES, ...extraFiles })) put(src, rel, text);
    repo.write('AGENTS.md', '# Home\n');
    repo.commit('home');
    const home = realpathSync.native(repo.dir);
    const first = update(src, home);
    assert.equal(first.status, 0, first.stdout);
    fn({ src, home });
  } finally {
    repo.cleanup();
    rmSync(src, { recursive: true, force: true });
  }
}

// The names in a folder with their spelling on disk; none when the folder is missing.
function names(dir) {
  return existsSync(dir) ? readdirSync(dir).sort() : [];
}

// Replaces the source file `oldFile` with the folder `refs`, fails one run at a blocked path, then unblocks it.
function failAfterRefsBecameFolder({ src, home }, oldFile) {
  rmSync(join(src, oldFile));
  put(src, `${REFS}/a.md`, NEW_REF);
  rmSync(join(home, BLOCKED));
  put(home, `${BLOCKED}/keep.txt`, 'blocker\n');
  const failed = update(src, home);
  assert.equal(failed.status, 1, failed.stdout);
  assert.equal(failed.lines.at(-1), `update failed: copy-failed: ${BLOCKED}`);
  rmSync(join(home, BLOCKED), { recursive: true });
}

test('[R36-30] a rerun succeeds when a dropped file has become a folder in the Home Repo', () => {
  withInstalled({ [REFS]: OLD_REFS }, ({ src, home }) => {
    failAfterRefsBecameFolder({ src, home }, REFS);

    const rerun = update(src, home);
    assert.equal(rerun.status, 0, rerun.stdout);
    assert.equal(readFileSync(join(home, HOME_REFS, 'a.md'), 'utf8'), NEW_REF);

    const next = update(src, home);
    assert.equal(next.status, 0, next.stdout);
    assert.equal(next.lines[2], 'Files: 0 installed, 0 replaced, 0 removed');
  });
});

test('[R36-31] a rerun succeeds when the new folder differs from the dropped file only in letter case', () => {
  const oldFile = 'core/skills/demo/Refs';
  withInstalled({ [oldFile]: OLD_REFS }, ({ src, home }) => {
    failAfterRefsBecameFolder({ src, home }, oldFile);

    const rerun = update(src, home);
    assert.equal(rerun.status, 0, rerun.stdout);
    assert.deepEqual(names(join(home, HOME_SKILL)), ['SKILL.md', 'refs']);
    assert.deepEqual(names(join(home, HOME_REFS)), ['a.md']);
    assert.equal(readFileSync(join(home, HOME_REFS, 'a.md'), 'utf8'), NEW_REF);
  });
});

test('[R36-32] a rerun removes the dropped folder that a failed run had written', () => {
  withInstalled({ [REFS]: OLD_REFS }, ({ src, home }) => {
    failAfterRefsBecameFolder({ src, home }, REFS);
    rmSync(join(src, REFS), { recursive: true });

    const rerun = update(src, home);
    assert.equal(rerun.status, 0, rerun.stdout);
    assert.equal(existsSync(join(home, HOME_REFS)), false);
  });
});

test('[R36-33] a run keeps a user file in a folder that stands at the path of a dropped file', () => {
  const mine = '# mine\n';
  withInstalled({ [REFS]: OLD_REFS }, ({ src, home }) => {
    rmSync(join(src, REFS));
    rmSync(join(home, HOME_REFS));
    put(home, `${HOME_REFS}/mine.md`, mine);

    const second = update(src, home);
    assert.equal(second.status, 0, second.stdout);
    assert.equal(readFileSync(join(home, HOME_REFS, 'mine.md'), 'utf8'), mine);
  });
});
