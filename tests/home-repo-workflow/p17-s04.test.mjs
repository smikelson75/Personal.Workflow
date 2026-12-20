import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { files, read, repoRoot, tempRepo } from '../../core/tools/workflow-core/support/harness.mjs';

const GUARD_REL = '.github/hooks/scripts/guard-locked-tests.mjs';
const LOCKED = 'tests/acceptance/add.test.mjs';

function registration() {
  const settings = JSON.parse(read('core/claude-settings.json'));
  return settings?.hooks?.PreToolUse;
}

// The command registered in the copied .claude/settings.json of a repository.
function registeredCommand(dir) {
  const settings = JSON.parse(readFileSync(join(dir, '.claude/settings.json'), 'utf8'));
  const entries = settings?.hooks?.PreToolUse;
  assert.ok(Array.isArray(entries) && entries.length === 1, 'one PreToolUse entry');
  const hooks = entries[0].hooks;
  assert.ok(Array.isArray(hooks) && hooks.length === 1, 'one command hook');
  return hooks[0].command;
}

// A copy-layout repository: files taken from core/ by the R35 file list, plan calc locking one test.
function copyLayout() {
  const repo = tempRepo();
  const dir = realpathSync.native(repo.dir);
  const copy = (from, to) => {
    if (existsSync(join(repoRoot, from))) cpSync(join(repoRoot, from), join(dir, to), { recursive: true });
  };
  copy('core/agents', '.github/agents');
  copy('core/hooks', '.github/hooks');
  copy('core/skills', '.github/skills');
  copy('core/tools/workflow-check', '.github/tools/workflow-check');
  copy('core/user-interaction.md', '.github/user-interaction.md');
  copy('core/skills', '.claude/skills');
  mkdirSync(join(dir, '.claude/agents'), { recursive: true });
  for (const name of readdirSync(join(repoRoot, 'core/agents'))) {
    if (name.endsWith('.agent.md')) copy(`core/agents/${name}`, `.claude/agents/${name}`);
  }
  copy('core/claude-settings.json', '.claude/settings.json');
  repo.write(LOCKED, "test('add', () => {});\n");
  repo.write('src/add.mjs', 'export const add = (a, b) => a + b;\n');
  repo.write('src/app/.keep', '');
  const lock = repo.commit('tests');
  repo.write(
    '.workflow/plans/calc/plan.md',
    ['# calc plan', '', '- Spec: [calc-spec.md](../../specs/calc-spec.md)', '- Lane: standard', '- Next: P01 S02', `- Tests locked: \`${lock}\``, '- Oracle: `tests/acceptance/`', ''].join('\n'),
  );
  repo.commit('plan');
  return { repo, dir };
}

function runIn(shell, command, { cwd, project, payload }) {
  const env = { ...process.env };
  if (project === undefined) delete env.CLAUDE_PROJECT_DIR;
  else env.CLAUDE_PROJECT_DIR = project;
  const [bin, args] = shell === 'sh' ? ['sh', ['-c', command]] : ['pwsh', ['-NoProfile', '-Command', command]];
  const res = spawnSync(bin, args, { cwd, env, input: JSON.stringify(payload), encoding: 'utf8' });
  assert.equal(res.error, undefined, `${shell} could not start`);
  return res;
}

const edit = (dir, rel, cwd) => ({ tool_name: 'Edit', tool_input: { file_path: join(dir, rel) }, cwd });

function assertDenied(res, label) {
  assert.equal(res.status, 0, `${label}: exit code; stderr: ${res.stderr}`);
  let out;
  assert.doesNotThrow(() => (out = JSON.parse(res.stdout)), `${label}: stdout is JSON: ${res.stdout}`);
  assert.equal(out.permissionDecision, 'deny', `${label}: Copilot CLI format`);
  assert.equal(out.hookSpecificOutput?.hookEventName, 'PreToolUse', `${label}: event name`);
  assert.equal(out.hookSpecificOutput?.permissionDecision, 'deny', `${label}: Claude Code format`);
}

const SHELLS = ['sh', 'pwsh'];

test('[R35-20] core/claude-settings.json holds one matcher-free guard registration, and no locked-tests.json ships', () => {
  const entries = registration();
  assert.ok(Array.isArray(entries), 'hooks.PreToolUse is an array');
  assert.equal(entries.length, 1, 'one PreToolUse entry');
  assert.ok(!('matcher' in entries[0]), 'the entry has no matcher');
  assert.equal(entries[0].hooks.length, 1, 'one hook in the entry');
  const hook = entries[0].hooks[0];
  assert.equal(hook.type, 'command');
  assert.ok(hook.command.includes('process.env.CLAUDE_PROJECT_DIR'), 'command reads process.env.CLAUDE_PROJECT_DIR');
  assert.ok(!hook.command.includes('${CLAUDE_PROJECT_DIR}'), 'command has no ${CLAUDE_PROJECT_DIR} expansion');

  assert.deepEqual(files('core').filter((f) => f.endsWith('/locked-tests.json')), [], 'no locked-tests.json under core/');

  const home = tempRepo();
  try {
    const res = spawnSync(process.execPath, [join(repoRoot, 'scripts/update-home.mjs'), home.dir], { cwd: repoRoot, encoding: 'utf8' });
    assert.equal(res.error, undefined);
    assert.equal(res.status, 0, res.stdout);
    const found = [];
    const walk = (abs) => {
      for (const e of readdirSync(abs, { withFileTypes: true })) {
        if (e.name === '.git') continue;
        if (e.isDirectory()) walk(join(abs, e.name));
        else if (e.name === 'locked-tests.json') found.push(join(abs, e.name));
      }
    };
    walk(home.dir);
    assert.deepEqual(found, [], 'no locked-tests.json in the Home Repo');
  } finally {
    home.cleanup();
  }
});

test('[R35-21] the registered command denies the locked edit from src/app in sh and pwsh, and finds the guard without CLAUDE_PROJECT_DIR at the root', () => {
  const { repo, dir } = copyLayout();
  try {
    const command = registeredCommand(dir);
    const lockedBefore = readFileSync(join(dir, LOCKED));
    const app = join(dir, 'src/app');
    for (const shell of SHELLS) {
      assertDenied(runIn(shell, command, { cwd: app, project: dir, payload: edit(dir, LOCKED, app) }), `${shell} locked edit from src/app`);
      const allow = runIn(shell, command, { cwd: app, project: dir, payload: edit(dir, 'src/add.mjs', app) });
      assert.equal(allow.status, 0, `${shell} allow exit; stderr: ${allow.stderr}`);
      assert.equal(allow.stdout.trim(), '{}', `${shell} src/add.mjs prints {}`);
      assertDenied(runIn(shell, command, { cwd: dir, project: undefined, payload: edit(dir, LOCKED, dir) }), `${shell} locked edit, CLAUDE_PROJECT_DIR unset`);
    }
    assert.ok(readFileSync(join(dir, LOCKED)).equals(lockedBefore), 'locked file is byte-identical');
  } finally {
    repo.cleanup();
  }
});

test('[R35-22] a missing guard script fails the command with no output from src/app, and restoring it denies again', () => {
  const { repo, dir } = copyLayout();
  try {
    const command = registeredCommand(dir);
    const app = join(dir, 'src/app');
    const script = join(dir, GUARD_REL);
    const saved = readFileSync(script);
    rmSync(script);
    for (const shell of SHELLS) {
      const res = runIn(shell, command, { cwd: app, project: dir, payload: edit(dir, LOCKED, app) });
      assert.notEqual(res.status, 0, `${shell}: non-zero exit when the script is missing`);
      assert.equal(res.stdout, '', `${shell}: nothing on standard output`);
    }
    writeFileSync(script, saved);
    for (const shell of SHELLS) {
      assertDenied(runIn(shell, command, { cwd: app, project: dir, payload: edit(dir, LOCKED, app) }), `${shell} after restore`);
    }
  } finally {
    repo.cleanup();
  }
});
