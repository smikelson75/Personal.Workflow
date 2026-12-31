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
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { repoRoot, tempRepo } from '../../core/tools/workflow-core/support/harness.mjs';

const REFRESH = 'export const refresh = 1;\n';
const SCRIPTS = 'core/skills/demo/scripts';
const HOME_SCRIPTS = '.claude/skills/demo/scripts';
const BLOCKED = '.workflow-core/user-interaction.md';

const SOURCE_FILES = {
  'core/skills/demo/SKILL.md': '# demo skill\n',
  [`${SCRIPTS}/doc-refresh.mjs`]: REFRESH,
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

function renameRefresh(src) {
  renameSync(join(src, SCRIPTS, 'doc-refresh.mjs'), join(src, SCRIPTS, 'Doc-Refresh.mjs'));
}

test('[R36-26] a file whose name changed only in letter case stays installed under its new name', () => {
  withInstalled({}, ({ src, home }) => {
    renameRefresh(src);

    const second = update(src, home);
    assert.equal(second.status, 0, second.stdout);
    assert.deepEqual(names(join(home, HOME_SCRIPTS)), ['Doc-Refresh.mjs']);
    assert.equal(readFileSync(join(home, HOME_SCRIPTS, 'Doc-Refresh.mjs'), 'utf8'), REFRESH);

    const third = update(src, home);
    assert.equal(third.status, 0, third.stdout);
    assert.equal(third.lines[2], 'Files: 0 installed, 0 replaced, 0 removed');
  });
});

test('[R36-27] every file of a folder whose name changed only in letter case stays installed', () => {
  const skill = '# demo two\n';
  const notes = '# notes\n';
  const extra = { 'core/skills/demo-two/SKILL.md': skill, 'core/skills/demo-two/references/NOTES.md': notes };
  withInstalled(extra, ({ src, home }) => {
    renameSync(join(src, 'core/skills/demo-two'), join(src, 'core/skills/Demo-Two'));

    const second = update(src, home);
    assert.equal(second.status, 0, second.stdout);
    const skills = join(home, '.claude/skills');
    assert.deepEqual(names(skills), ['Demo-Two', 'demo']);
    assert.equal(readFileSync(join(skills, 'Demo-Two/SKILL.md'), 'utf8'), skill);
    assert.equal(readFileSync(join(skills, 'Demo-Two/references/NOTES.md'), 'utf8'), notes);
  });
});

test('[R36-28] a dropped file is deleted and a user file stays when a name changed only in letter case', () => {
  const mine = 'export const mine = 1;\n';
  withInstalled({ [`${SCRIPTS}/old-tool.mjs`]: 'export const old = 1;\n' }, ({ src, home }) => {
    put(home, `${HOME_SCRIPTS}/mine.mjs`, mine);
    renameRefresh(src);
    rmSync(join(src, SCRIPTS, 'old-tool.mjs'));

    const second = update(src, home);
    assert.equal(second.status, 0, second.stdout);
    assert.deepEqual(names(join(home, HOME_SCRIPTS)), ['Doc-Refresh.mjs', 'mine.mjs']);
    assert.equal(readFileSync(join(home, HOME_SCRIPTS, 'mine.mjs'), 'utf8'), mine);
  });
});

test('[R36-29] a rerun after a failed copy keeps a file whose name changed only in letter case', () => {
  withInstalled({}, ({ src, home }) => {
    renameRefresh(src);
    rmSync(join(home, BLOCKED));
    put(home, `${BLOCKED}/keep.txt`, 'blocker\n');
    const failed = update(src, home);
    assert.equal(failed.status, 1, failed.stdout);
    assert.equal(failed.lines.at(-1), `update failed: copy-failed: ${BLOCKED}`);

    rmSync(join(home, BLOCKED), { recursive: true });
    const rerun = update(src, home);
    assert.equal(rerun.status, 0, rerun.stdout);
    assert.deepEqual(names(join(home, HOME_SCRIPTS)), ['Doc-Refresh.mjs']);
    assert.equal(readFileSync(join(home, HOME_SCRIPTS, 'Doc-Refresh.mjs'), 'utf8'), REFRESH);
  });
});
