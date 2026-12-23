import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = 'core/skills/pull-work/scripts/focused-lint.mjs';
const AGENT_INSTRUCTIONS = ['AGENTS', 'md'].join('.');
const INVALID = 'Lint stopped: Lint Config is invalid - ';
const BROKEN = 'Lint stopped: lint script broke its contract - ';
const NOT_INSTALLED = "Lint stopped: add-on 'acme-lint' is not installed";
const CONTINUE = 'Continue: run /acme-lint in a fresh Conversation.';
const CONFIG_ARGS = ['--config', 'a b&c$(x)'];
const BASE_CONFIG = JSON.stringify({ addon: 'acme-lint', args: CONFIG_ARGS });
const PROJECT_ADDON = '.github/skills/acme-lint';
const SKILL_TEXT = '# acme-lint\n\n- **Lint stack:** acme-stack\n';

const CLEAN = { files: [], errors: [], unformatted: [], exceptions: [], settings: [], cause: null };
const jsonLine = (result) => `${JSON.stringify(result)}\n`;

// A synthetic lint script: records its call outside the repository, then prints and exits as told.
function lintScript(logPath, { who = 'project', stdout = jsonLine(CLEAN), exit = 0 } = {}) {
  return [
    "import { appendFileSync } from 'node:fs';",
    `appendFileSync(${JSON.stringify(logPath)}, JSON.stringify({`,
    `  who: ${JSON.stringify(who)}, argv: process.argv.slice(2), cwd: process.cwd(),`,
    "}) + '\\n');",
    `process.stdout.write(${JSON.stringify(stdout)});`,
    `process.exitCode = ${exit};`,
    '',
  ].join('\n');
}

// Builds the base repository; each option replaces one part of it (null leaves that part out).
function setup({
  config = BASE_CONFIG,
  instructions = '# Demo\n\nStack: acme-stack\n',
  projectAddon = true,
  skill = SKILL_TEXT,
  script = {},
} = {}) {
  const repo = tempRepo();
  const outside = mkdtempSync(join(tmpdir(), 'wfcore-lint-'));
  const logPath = join(outside, 'calls.log');
  const home = join(outside, 'home');

  repo.write(AGENT_INSTRUCTIONS, instructions);
  if (config !== null) repo.write('lint.workflow.json', config);
  if (projectAddon) {
    repo.write(`${PROJECT_ADDON}/SKILL.md`, skill);
    if (script !== null) repo.write(`${PROJECT_ADDON}/scripts/lint-check.mjs`, lintScript(logPath, script));
  }
  const head = repo.commit('base');

  return {
    repo,
    head,
    home,
    logPath,
    // Writes the add-on under the Home Repo layout, outside the Project Repo.
    addHomeAddon() {
      const dir = join(home, '.workflow-core', 'language-addons', 'acme-stack', 'acme-lint');
      repo.write(join('..', relativeToRepo(repo.dir, dir), 'SKILL.md'), SKILL_TEXT);
      repo.write(
        join('..', relativeToRepo(repo.dir, dir), 'scripts', 'lint-check.mjs'),
        lintScript(logPath, { who: 'home' }),
      );
    },
    calls() {
      if (!existsSync(logPath)) return [];
      return readFileSync(logPath, 'utf8').trim().split('\n').map((line) => JSON.parse(line));
    },
    cleanup() {
      repo.cleanup();
      rmSync(outside, { recursive: true, force: true });
    },
  };
}

// Both folders are direct children of the temp folder, so this is a sibling-relative path.
function relativeToRepo(repoDir, target) {
  return target.slice(join(repoDir, '..').length + 1);
}

// WORKFLOW_HOME is removed (copy layout) unless a Home Repo folder is given (Home layout).
function run(fx, args, { home } = {}) {
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (key.toUpperCase() === 'WORKFLOW_HOME') delete env[key];
  }
  if (home !== undefined) env.WORKFLOW_HOME = home;
  const res = spawnSync(process.execPath, [join(repoRoot, SCRIPT), ...args], {
    cwd: fx.repo.dir,
    env,
    encoding: 'utf8',
  });
  return { status: res.status, stdout: res.stdout ?? '', stderr: res.stderr ?? '' };
}

function outLines(text) {
  const trimmed = text.replace(/\r?\n$/, '');
  return trimmed === '' ? [] : trimmed.split(/\r?\n/);
}

function git(repoDir, ...args) {
  const res = spawnSync('git', args, { cwd: repoDir, encoding: 'utf8' });
  assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout.trim();
}

function assertStop(res, label) {
  assert.equal(res.status, 3, `${label}: stdout: ${res.stdout} stderr: ${res.stderr}`);
  const lines = outLines(res.stdout);
  assert.equal(lines.length, 2, `${label}: expected two stop lines, got: ${res.stdout}`);
  return lines;
}

test('[R193-01] ready runs the lint script once from the repository root with check, the config args, and --', () => {
  const fx = setup();
  try {
    const res = run(fx, ['ready', 'work-planner', 'calc']);
    assert.equal(res.status, 0, `stdout: ${res.stdout} stderr: ${res.stderr}`);
    assert.equal(res.stdout, '');

    const calls = fx.calls();
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0].argv, ['check', ...CONFIG_ARGS, '--']);
    assert.equal(realpathSync.native(calls[0].cwd), realpathSync.native(fx.repo.dir));
  } finally {
    fx.cleanup();
  }
});

test('[R193-02] ready stops on an unknown key or bad args and leaves the tree and HEAD unchanged', () => {
  const cases = [
    { label: 'unknown key warn', config: { addon: 'acme-lint', warn: true }, names: 'warn' },
    { label: 'args is a string', config: { addon: 'acme-lint', args: 'x' } },
    { label: 'args holds a number', config: { addon: 'acme-lint', args: [1] } },
  ];
  for (const { label, config, names } of cases) {
    const fx = setup({ config: JSON.stringify(config) });
    try {
      const [stop, next] = assertStop(run(fx, ['ready', 'work-planner', 'calc']), label);
      assert.ok(stop.startsWith(INVALID), `${label}: ${stop}`);
      if (names) assert.ok(stop.slice(INVALID.length).includes(names), `${label}: ${stop}`);
      assert.equal(next, CONTINUE, label);
      assert.equal(git(fx.repo.dir, 'status', '--porcelain'), '', label);
      assert.equal(git(fx.repo.dir, 'rev-parse', 'HEAD'), fx.head, label);
    } finally {
      fx.cleanup();
    }
  }
});

test('[R193-03] ready with no valid addon name ends with the correct-or-delete line for its command', () => {
  const cases = [
    { label: 'not JSON', config: '{"addon": "acme-lint",' },
    { label: 'an array', config: '[]' },
    { label: 'no addon', config: '{"args": []}' },
    { label: 'addon is a path', config: '{"addon": "../x"}' },
  ];
  for (const { label, config } of cases) {
    const fx = setup({ config });
    try {
      for (const command of ['work-planner', 'pull-work']) {
        const where = `${label} (${command})`;
        const [stop, next] = assertStop(run(fx, ['ready', command, 'calc']), where);
        assert.ok(stop.startsWith(INVALID), `${where}: ${stop}`);
        assert.equal(next, `Correct or delete lint.workflow.json, then rerun /${command} calc.`, where);
      }
    } finally {
      fx.cleanup();
    }
  }
});

test('[R193-04] ready stops when the add-on folder, its Lint stack line, or its lint script is missing', () => {
  const cases = [
    { label: 'no add-on folder', options: { projectAddon: false } },
    { label: 'no Lint stack line', options: { skill: '# acme-lint\n' } },
    { label: 'no lint script', options: { script: null } },
  ];
  for (const { label, options } of cases) {
    const fx = setup(options);
    try {
      const lines = assertStop(run(fx, ['ready', 'pull-work', 'calc']), label);
      assert.deepEqual(lines, [NOT_INSTALLED, CONTINUE], label);
    } finally {
      fx.cleanup();
    }
  }
});

test('[R193-05] ready stops when the add-on stack is not in Stack:', () => {
  const cases = [
    { instructions: '# Demo\n\nStack: other-stack, third-stack\n', ids: 'other-stack, third-stack' },
    { instructions: '# Demo\n', ids: 'none' },
  ];
  for (const { instructions, ids } of cases) {
    const fx = setup({ instructions });
    try {
      const lines = assertStop(run(fx, ['ready', 'pull-work', 'calc']), ids);
      assert.deepEqual(lines, [
        `Lint stopped: add-on 'acme-lint' is for stack 'acme-stack' but Stack: is '${ids}'`,
        CONTINUE,
      ]);
    } finally {
      fx.cleanup();
    }
  }
});

test('[R193-06] ready prints the lint script cause when the run is unusable', () => {
  const fx = setup({
    script: { stdout: jsonLine({ ...CLEAN, cause: 'acme tool is not installed' }), exit: 1 },
  });
  try {
    const lines = assertStop(run(fx, ['ready', 'pull-work', 'calc']), 'exit 1 with a cause');
    assert.deepEqual(lines, ['Lint stopped: acme tool is not installed', CONTINUE]);
  } finally {
    fx.cleanup();
  }
});

test('[R193-07] ready stops when the lint script breaks its contract', () => {
  const oneError = { file: 'src/a.mjs', line: 1, rule: 'acme-rule', message: 'acme message' };
  const cases = [
    { label: '2 JSON lines', script: { stdout: jsonLine(CLEAN) + jsonLine(CLEAN), exit: 0 } },
    { label: 'no JSON', script: { stdout: 'all good\n', exit: 0 } },
    { label: 'exit 5', script: { stdout: jsonLine(CLEAN), exit: 5 } },
    { label: 'exit 0 with 1 error', script: { stdout: jsonLine({ ...CLEAN, errors: [oneError] }), exit: 0 } },
    { label: 'exit 1 with cause null', script: { stdout: jsonLine(CLEAN), exit: 1 } },
    { label: 'exit 2 with nothing', script: { stdout: jsonLine(CLEAN), exit: 2 } },
  ];
  for (const { label, script } of cases) {
    const fx = setup({ script });
    try {
      const [stop, next] = assertStop(run(fx, ['ready', 'pull-work', 'calc']), label);
      assert.ok(stop.startsWith(BROKEN), `${label}: ${stop}`);
      assert.equal(next, CONTINUE, label);
    } finally {
      fx.cleanup();
    }
  }
});

test('[R193-08] the Home layout runs the Home add-on and never the Project Repo copy', () => {
  for (const projectAddon of [false, true]) {
    const label = projectAddon ? 'add-on in both places' : 'add-on in the Home Repo only';
    const fx = setup({ projectAddon });
    try {
      fx.addHomeAddon();
      const res = run(fx, ['ready', 'pull-work', 'calc'], { home: fx.home });
      assert.equal(res.status, 0, `${label}: stdout: ${res.stdout} stderr: ${res.stderr}`);
      assert.equal(res.stdout, '', label);
      assert.deepEqual(fx.calls().map((call) => call.who), ['home'], label);
    } finally {
      fx.cleanup();
    }
  }

  const fx = setup();
  try {
    const res = run(fx, ['ready', 'pull-work', 'calc'], { home: fx.home });
    const lines = assertStop(res, 'add-on in the Project Repo only');
    assert.deepEqual(lines, [NOT_INSTALLED, CONTINUE]);
    assert.deepEqual(fx.calls(), []);
  } finally {
    fx.cleanup();
  }
});

test('[R193-09] bad arguments exit 2 with the usage on stderr and nothing on stdout', () => {
  const fx = setup();
  try {
    for (const args of [['ready'], ['ready', 'brain-storm', 'calc'], ['nope']]) {
      const label = args.join(' ');
      const res = run(fx, args);
      assert.equal(res.status, 2, `${label}: stderr: ${res.stderr}`);
      assert.ok(
        outLines(res.stderr).some((line) => line.startsWith('usage: node focused-lint.mjs')),
        `${label}: ${res.stderr}`,
      );
      assert.equal(res.stdout, '', label);
    }
  } finally {
    fx.cleanup();
  }
});

test('[R199-01] without a Lint Config ready prints nothing and runs no lint script', () => {
  const fx = setup({ config: null });
  try {
    for (const command of ['work-planner', 'pull-work']) {
      const res = run(fx, ['ready', command, 'calc']);
      assert.equal(res.status, 0, `${command}: stderr: ${res.stderr}`);
      assert.equal(res.stdout, '', command);
      assert.equal(res.stderr, '', command);
    }
    assert.deepEqual(fx.calls(), []);
  } finally {
    fx.cleanup();
  }
});
