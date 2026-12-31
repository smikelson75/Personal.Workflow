// P61 S02: the mutation step gives the same output with fewer Git and Node starts.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPTS = join(repoRoot, 'core/skills/pull-work/scripts');
const ROUND = join(SCRIPTS, 'mutation-round.mjs');
const RUN = join(SCRIPTS, 'mutation-run.mjs');
const PLAN = '.workflow/plans/calc/plan.md';
const PHASE = '.workflow/plans/calc/phase-04.md';
const SKILL = '.github/skills/fake-mut/SKILL.md';
const SOURCE = 'src/total.mjs';
const UNIT = 'tests/unit/total.test.mjs';
const UNIT_SUITE = 'node --test "tests/unit/*.test.mjs"';
const CAUSE = 'fake engine could not start';
// The Git commands that look a path up, restore it, or unstage it.
const PATH_COMMANDS = ['cat-file', 'ls-tree', 'restore', 'rm', 'reset'];

// Loaded into every Node process of a run: records the process, and each Git command that it starts with its
// standard input, which Git's own trace does not hold.
const SPY = [
  "import childProcess from 'node:child_process';",
  "import { appendFileSync } from 'node:fs';",
  "import { syncBuiltinESMExports } from 'node:module';",
  'const log = (entry) => appendFileSync(process.env.SPY_LOG, `${JSON.stringify(entry)}\\n`);',
  'log({ node: { pid: process.pid, ppid: process.ppid, argv: process.argv.slice(1) } });',
  "for (const name of ['spawnSync', 'execFileSync']) {",
  '  const real = childProcess[name];',
  '  childProcess[name] = function spy(file, args, options) {',
  "    if (file === 'git') log({ git: args, input: options?.input === undefined ? '' : String(options.input) });",
  '    return real.apply(this, arguments);',
  '  };',
  '}',
  'syncBuiltinESMExports();',
  '',
].join('\n');

const sourceText = (changed = []) =>
  Array.from({ length: 45 }, (_, i) => `export const v${i + 1} = ${changed.includes(i + 1) ? i + 101 : i + 1};\n`).join(
    '',
  );

const suiteText = (title) => `import { test } from 'node:test';\n\ntest('${title}', () => {});\n`;

const survivor = {
  id: `${SOURCE}:12:1:Arithmetic`,
  file: SOURCE,
  line: 12,
  mutator: 'Arithmetic',
  status: 'survived',
  diff: '12 - 1',
};

// A canned gate run as { status, result }.
const passing = () => ({ status: 0, result: gateResult([]) });
const surviving = (unitSuites = [UNIT]) => ({ status: 2, result: gateResult([survivor], unitSuites) });
const failing = () => ({ status: 1, result: { ...gateResult([], []), files: [], cause: CAUSE } });

function gateResult(survivors, unitSuites = [UNIT]) {
  return {
    files: [SOURCE],
    unitSuites,
    counts: { killed: 40, timeout: 0, survived: survivors.length, noCoverage: 0 },
    survivors,
    cause: null,
  };
}

const planText = (base) =>
  [
    '# calc plan',
    '',
    '- Spec: [calc-spec.md](../../specs/calc-spec.md)',
    '- Lane: standard',
    '- Next: gate P04',
    `- Tests locked: \`${base}\``,
    '- Oracle: `tests/calc`',
    `- Phase base: \`${base}\``,
    `- Reconciled: \`${base}\``,
    '',
    '## P04 slices',
    '',
    '| ID | Title | Status |',
    '| --- | --- | --- |',
    '| S01 | First slice | completed |',
    '',
  ].join('\n');

const phaseText = (base) =>
  [
    '# P04 - Totals',
    '',
    '- **Outcome:** totals work',
    '- **Covers:** R3',
    '- **Invariants:** none',
    '- **Harness:**',
    '  - run: `node --test`',
    '  - tag: test title starts with the scenario ID',
    '  - count: `pass`',
    '  - assert: `assert`',
    '- **Gate:**',
    `  - suite: \`${UNIT_SUITE}\``,
    '  - traceability: `node trace.mjs R3`',
    `  - lock: \`git diff --exit-code ${base} -- tests/calc\``,
    '  - mutation: fake-mut (fake-stack)',
    '',
    '## S01 - First slice',
    '',
    '- **Kind:** build',
    '- **Goal:** First slice',
    '- **Depends on:** none',
    '- **Tier:** senior',
    '- **Review:** none',
    `- **Files:** edit \`${SOURCE}\``,
    `- **Done when:** \`${UNIT_SUITE}\` exits 0`,
    '',
  ].join('\n');

function baseEnv() {
  const env = { ...process.env };
  delete env.WORKFLOW_HOME;
  delete env.NODE_OPTIONS;
  delete env.NODE_TEST_CONTEXT;
  // Inherited from a parent Git process, it would make every traced command look like a child.
  delete env.GIT_TRACE2_PARENT_SID;
  return env;
}

const jsonLines = (path) =>
  existsSync(path)
    ? readFileSync(path, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line))
    : [];

// A Git command as { name, args }: its command word and what follows it.
function command(argv) {
  let i = 0;
  while (argv[i]?.startsWith('-')) i += argv[i] === '-c' || argv[i] === '-C' ? 2 : 1;
  return { name: argv[i], args: argv.slice(i + 1) };
}

// `calc` P04 on `workflow/calc-p04` with the add-on `fake-mut`. `suites` are unit suites that the base commit holds
// beside UNIT. The canned gate run stays outside the repository.
function fixture({ gate = passing(), suites = [] } = {}) {
  const outside = mkdtempSync(join(tmpdir(), 'p61-s02-mut-'));
  const state = join(outside, 'gate-state.json');
  const log = join(outside, 'native.log');
  writeFileSync(log, 'native log line\n');
  const setGate = ({ status, result }) => writeFileSync(state, JSON.stringify({ status, result: { ...result, log } }));
  setGate(gate);

  const repo = tempRepo();
  const git = (...args) => {
    const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
    assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
    return res.stdout;
  };
  repo.write('.workflow/language.md', '# Language\n');
  repo.write('mutation.workflow.json', '{"addon":"fake-mut"}\n');
  repo.write(SKILL, '# fake-mut\n\n- **Mutation stack:** fake-stack\n');
  repo.write(
    '.github/skills/fake-mut/scripts/mutation-gate.mjs',
    [
      "import { readFileSync } from 'node:fs';",
      `const state = JSON.parse(readFileSync(${JSON.stringify(state)}, 'utf8'));`,
      'console.log(JSON.stringify(state.result));',
      'process.exitCode = state.status;',
      '',
    ].join('\n'),
  );
  repo.write(SOURCE, sourceText());
  repo.write(UNIT, suiteText('totals'));
  for (const path of suites) repo.write(path, suiteText(`${path} at HEAD`));
  repo.write('tests/calc/sum.test.mjs', suiteText('sum'));
  const base = repo.commit('base');
  git('switch', '-q', '-c', 'workflow/calc-p04');
  repo.write(PLAN, planText(base));
  repo.write(PHASE, phaseText(base));
  repo.commit('docs(calc): start P04');
  repo.write(SOURCE, sourceText([10, 11, 12, 13, 14]));
  repo.commit('feat(calc): change totals');

  const outcome = (res) => ({ status: res.status, stdout: res.stdout, stderr: res.stderr });
  const start = (args, env = baseEnv()) =>
    outcome(spawnSync(process.execPath, args, { cwd: repo.dir, encoding: 'utf8', env }));

  return {
    dir: repo.dir,
    outside,
    write: repo.write,
    git,
    setGate,
    start,
    round: (...args) => start([ROUND, ...args]),
    // Runs `node <args>` and also returns `nodes`, every Node process of the run; `started`, the Git commands that
    // those processes started (a `/` in the session ID marks a process that Git started on its own); and `inputs`,
    // the same commands with their standard input.
    traced(...args) {
      const temp = mkdtempSync(join(outside, 'trace-'));
      const trace = join(temp, 'trace2.jsonl');
      const spy = join(temp, 'spy.mjs');
      const spyLog = join(temp, 'spy.log');
      writeFileSync(spy, SPY);
      const res = start(args, {
        ...baseEnv(),
        GIT_TRACE2_EVENT: trace,
        SPY_LOG: spyLog,
        NODE_OPTIONS: `--import=${pathToFileURL(spy).href}`,
      });
      const entries = jsonLines(spyLog);
      return {
        ...res,
        nodes: entries.filter((entry) => entry.node).map((entry) => entry.node),
        inputs: entries.filter((entry) => entry.git).map((entry) => ({ ...command(entry.git), input: entry.input })),
        started: jsonLines(trace)
          .filter((event) => event.event === 'start' && !event.sid.includes('/'))
          .map((event) => command(event.argv.slice(1))),
      };
    },
    exists: (rel) => existsSync(join(repo.dir, rel)),
    read: (rel) => readFileSync(join(repo.dir, rel), 'utf8'),
    cleanup() {
      repo.cleanup();
      rmSync(outside, { recursive: true, force: true });
    },
  };
}

const all = (res) => `status ${res.status}\n${res.stdout}\n${res.stderr}`;
const shown = (commands) => commands.map((c) => `git ${c.name} ${c.args.join(' ')}`).join('\n');

// The script name of a Node process.
const scriptOf = (node) => (node.argv[0] ?? '').split(/[\\/]/).at(-1);

// The Git starts that looked up, restored, or unstaged one of `paths`, on the command line or by standard input.
function pathStarts(res, paths) {
  const names = (list) => list.filter((c) => PATH_COMMANDS.includes(c.name)).map((c) => c.name);
  // Every start is seen with its standard input, so no path can hide in a batch call.
  assert.deepEqual(names(res.inputs), names(res.started), shown(res.started));
  return res.inputs.filter(
    (c) =>
      PATH_COMMANDS.includes(c.name) &&
      paths.some((path) => c.input.includes(path) || c.args.some((arg) => arg.includes(path))),
  );
}

const HELD = [1, 2, 3, 4, 5].map((n) => `tests/unit/held-${n}.test.mjs`);
const ADDED = [1, 2].map((n) => `tests/unit/added-${n}.test.mjs`);

// Opens a fix round over 5 suites that HEAD holds and 2 new ones, changes all 7, stages one of each kind, checks the
// round, and sets the gate to break the Mutation Contract, so that the next `verdict` reverts the round to HEAD.
function roundToRevert() {
  const fx = fixture({ gate: surviving([...HELD, ...ADDED]), suites: HELD });
  try {
    const opened = fx.round('open', 'calc', 'P04');
    assert.equal(opened.status, 3, `open: ${all(opened)}`);
    for (const path of [...HELD, ...ADDED]) fx.write(path, suiteText(`${path} of the round`));
    fx.git('add', '--', HELD[0], ADDED[0]);
    const checked = fx.round('check', 'calc', 'P04');
    assert.equal(checked.status, 4, `check: ${all(checked)}`);
    fx.setGate({ status: 0, result: gateResult([survivor], [...HELD, ...ADDED]) });
    return fx;
  } catch (err) {
    fx.cleanup();
    throw err;
  }
}

const BREACH = 'Mutation stopped: gate script broke the Mutation Contract - exit 0 with survivors';

const assertAtHead = (fx, paths) => {
  for (const path of paths) assert.equal(fx.read(path), suiteText(`${path} at HEAD`), path);
  assert.equal(fx.git('status', '--porcelain', '--untracked-files=all', '--', ...paths), '');
};

const assertGone = (fx, paths) => {
  for (const path of paths) assert.equal(fx.exists(path), false, path);
  assert.equal(fx.git('ls-files', '--', ...paths), '');
};

test('[R226-11] open starts the gate script from its own process as its only Node start', () => {
  const fx = fixture();
  try {
    const res = fx.traced(ROUND, 'open', 'calc', 'P04');

    assert.equal(res.status, 0, all(res));
    const rounds = res.nodes.filter((node) => scriptOf(node) === 'mutation-round.mjs');
    const gates = res.nodes.filter((node) => scriptOf(node) === 'mutation-gate.mjs');
    assert.equal(rounds.length, 1, JSON.stringify(res.nodes));
    assert.equal(gates.length, 1, JSON.stringify(res.nodes));
    assert.equal(gates[0].ppid, rounds[0].pid, JSON.stringify(res.nodes));
    assert.deepEqual(res.nodes.map(scriptOf), ['mutation-round.mjs', 'mutation-gate.mjs']);
  } finally {
    fx.cleanup();
  }
});

test('[R226-12] a revert to HEAD restores 5 suites and removes 2 with at most 3 Git starts', () => {
  const fx = roundToRevert();
  try {
    const res = fx.traced(ROUND, 'verdict', 'calc', 'P04');

    assert.equal(res.status, 1, all(res));
    assert.ok(res.stdout.split(/\r?\n/).includes(BREACH), all(res));
    assertAtHead(fx, HELD);
    assertGone(fx, ADDED);
    const starts = pathStarts(res, [...HELD, ...ADDED]);
    assert.ok(starts.length >= 1 && starts.length <= 3, `${starts.length} starts:\n${shown(starts)}`);
  } finally {
    fx.cleanup();
  }
});

test('[R226-13] a suite whose smudge filter fails does not keep the other 6 paths from being reverted', () => {
  const fx = roundToRevert();
  try {
    const refused = HELD[2];
    fx.git('config', 'filter.bad.smudge', 'false');
    fx.git('config', 'filter.bad.clean', 'cat');
    fx.git('config', 'filter.bad.required', 'true');
    fx.write('.git/info/attributes', `${refused} filter=bad\n`);
    const probe = spawnSync('git', ['restore', '--source=HEAD', '--staged', '--worktree', '--', refused], {
      cwd: fx.dir,
      encoding: 'utf8',
    });
    assert.notEqual(probe.status, 0, 'fixture: Git must refuse to restore the path');
    fx.write(refused, suiteText(`${refused} of the round`));

    const res = fx.round('verdict', 'calc', 'P04');

    assert.equal(res.status, 1, all(res));
    assert.ok(res.stdout.split(/\r?\n/).includes(BREACH), all(res));
    assertAtHead(
      fx,
      HELD.filter((path) => path !== refused),
    );
    assertGone(fx, ADDED);
  } finally {
    fx.cleanup();
  }
});

test('[R226-14] a round with no result restores 3 suites and removes 1 with at most 2 Git starts', () => {
  const held = HELD.slice(0, 3);
  const added = ADDED[0];
  const fx = fixture({ gate: surviving([...held, added]), suites: held });
  try {
    // An uncommitted text at `open` is part of the Round base, so the Round base differs from HEAD.
    fx.write(held[0], suiteText('before the round'));
    const atBase = held.map((path) => (path === held[0] ? suiteText('before the round') : fx.read(path)));
    const opened = fx.round('open', 'calc', 'P04');
    assert.equal(opened.status, 3, `open: ${all(opened)}`);
    for (const path of [...held, added]) fx.write(path, suiteText(`${path} of the round`));

    const res = fx.traced(ROUND, 'fail', 'calc', 'P04', '--reason', 'no result');

    assert.equal(res.status, 0, all(res));
    assert.ok(res.stdout.split(/\r?\n/).includes('Mutation round over: no result'), all(res));
    assert.deepEqual(
      held.map((path) => fx.read(path)),
      atBase,
    );
    assert.equal(fx.exists(added), false);
    const starts = pathStarts(res, [...held, added]);
    assert.ok(starts.length >= 1 && starts.length <= 2, `${starts.length} starts:\n${shown(starts)}`);
  } finally {
    fx.cleanup();
  }
});

test('[R226-15] mutation-run.mjs still acts as a command through a linked pull-work folder', () => {
  const fx = fixture({ gate: failing() });
  const link = join(fx.dir, '.github', 'skills', 'pull-work');
  let linked = false;
  try {
    // A copy, so that no cleanup can reach the scripts of this repository through the link.
    const target = join(fx.outside, 'pull-work');
    cpSync(SCRIPTS, join(target, 'scripts'), { recursive: true });
    symlinkSync(target, link, 'junction');
    linked = true;

    const res = fx.start(['.github/skills/pull-work/scripts/mutation-run.mjs', 'calc', 'P04']);

    assert.equal(res.status, 1, all(res));
    assert.ok(res.stdout.split(/\r?\n/).includes(`Mutation stopped: ${CAUSE}`), all(res));
  } finally {
    if (linked) unlinkSync(link);
    fx.cleanup();
  }
});

test('[R226-16] a script that imports mutation-run.mjs prints nothing, starts no process, and exits 0', () => {
  const fx = fixture();
  try {
    const importer = join(fx.outside, 'importer.mjs');
    writeFileSync(importer, `import ${JSON.stringify(pathToFileURL(RUN).href)};\n`);

    const res = fx.traced(importer, 'calc', 'P04');

    assert.equal(res.status, 0, all(res));
    assert.equal(res.stdout, '', all(res));
    assert.equal(res.stderr, '', all(res));
    assert.equal(res.started.length, 0, shown(res.started));
    assert.deepEqual(res.nodes.map(scriptOf), ['importer.mjs']);
  } finally {
    fx.cleanup();
  }
});

test('[R226-17] open asks Git for the results folder once', () => {
  const fx = fixture({ gate: surviving() });
  try {
    const res = fx.traced(ROUND, 'open', 'calc', 'P04');

    assert.equal(res.status, 3, all(res));
    const asks = res.started.filter(
      (c) => c.name === 'rev-parse' && c.args.join(' ') === '--git-path workflow-core/gate/calc-P04',
    );
    assert.equal(asks.length, 1, `${asks.length} starts:\n${shown(res.started)}`);
  } finally {
    fx.cleanup();
  }
});

test('[R226-18] recordFolder answers for each repository and Phase and keeps no failed answer', () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'p61-s02-record-')));
  try {
    const [a, b, plain] = ['a', 'b', 'plain'].map((name) => join(root, name));
    for (const dir of [a, b, plain]) mkdirSync(dir);
    for (const dir of [a, b]) {
      const init = spawnSync('git', ['init', '-q', '-b', 'main'], { cwd: dir, encoding: 'utf8' });
      assert.equal(init.status, 0, init.stderr);
    }
    const script = join(root, 'ask.mjs');
    const record = pathToFileURL(join(SCRIPTS, 'phase-record.mjs')).href;
    writeFileSync(
      script,
      [
        "import { spawnSync } from 'node:child_process';",
        `import { recordFolder } from ${JSON.stringify(record)};`,
        'const answers = [];',
        'const ask = (dir, phase) => {',
        '  process.chdir(dir);',
        '  try {',
        "    answers.push({ folder: recordFolder('calc', phase) });",
        '  } catch (err) {',
        '    answers.push({ error: err.message });',
        '  }',
        '};',
        'const [a, b, plain] = process.argv.slice(2);',
        "ask(a, 'P04');",
        "ask(a, 'P05');",
        "ask(b, 'P04');",
        "ask(a, 'P04');",
        "ask(plain, 'P04');",
        "spawnSync('git', ['init', '-q'], { cwd: plain });",
        "ask(plain, 'P04');",
        'console.log(JSON.stringify(answers));',
        '',
      ].join('\n'),
    );
    const env = { ...baseEnv(), GIT_CEILING_DIRECTORIES: dirname(plain) };

    const res = spawnSync(process.execPath, [script, a, b, plain], { cwd: root, encoding: 'utf8', env });

    assert.equal(res.status, 0, res.stderr);
    const folder = (dir, phase) => ({ folder: join(dir, '.git', 'workflow-core', 'gate', `calc-${phase}`) });
    assert.deepEqual(JSON.parse(res.stdout), [
      folder(a, 'P04'),
      folder(a, 'P05'),
      folder(b, 'P04'),
      folder(a, 'P04'),
      { error: 'cannot find the Git folder of the repository' },
      folder(plain, 'P04'),
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('[R226-19] an unreadable add-on SKILL.md exits 1 silently from open and with EISDIR from mutation-run.mjs', () => {
  const fx = fixture();
  try {
    rmSync(join(fx.dir, SKILL));
    fx.write(`${SKILL}/note.txt`, 'a folder, not a file\n');

    const opened = fx.round('open', 'calc', 'P04');

    assert.equal(opened.status, 1, all(opened));
    assert.equal(opened.stdout, '', all(opened));
    assert.equal(opened.stderr, '', all(opened));

    const ran = fx.start([RUN, 'calc', 'P04']);

    assert.equal(ran.status, 1, all(ran));
    assert.equal(ran.stdout, '', all(ran));
    assert.match(ran.stderr, /EISDIR/);
  } finally {
    fx.cleanup();
  }
});

test('[R226-20] a failed gate run prints its Mutation stopped line once and exits 1', () => {
  const fx = fixture({ gate: failing() });
  try {
    const res = fx.round('open', 'calc', 'P04');

    assert.equal(res.status, 1, all(res));
    const stops = `${res.stdout}\n${res.stderr}`.split(/\r?\n/).filter((line) => line.startsWith('Mutation stopped:'));
    assert.deepEqual(stops, [`Mutation stopped: ${CAUSE}`], all(res));
    assert.ok(res.stdout.split(/\r?\n/).includes(`Mutation stopped: ${CAUSE}`), all(res));
  } finally {
    fx.cleanup();
  }
});

const linesOfOutput = (res) => res.stdout.split(/\r?\n/);
const indexed = (fx) => fx.git('ls-files', '--', 'tests/unit').split('\n').filter(Boolean);

// Opens a fix round over the suite `from`, renames it to `to`, whose name differs only in case, stages the new text,
// and checks the round. Without `text`, the new text is the text at HEAD with one more line.
function renamedRound(from, to, text = `${suiteText(`${from} at HEAD`)}// one line of the round\n`) {
  const fx = fixture({ gate: surviving([from]), suites: [from] });
  try {
    fx.git('config', 'core.ignorecase', 'true');
    const opened = fx.round('open', 'calc', 'P04');
    assert.equal(opened.status, 3, `open: ${all(opened)}`);
    // Makes the folder of the new name on a case-sensitive file system; a case-insensitive one has it already.
    mkdirSync(dirname(join(fx.dir, to)), { recursive: true });
    fx.git('mv', '--', from, to);
    fx.write(to, text);
    fx.git('add', '--', to);
    assert.deepEqual(
      indexed(fx).filter((path) => path === from || path === to),
      [to],
      'fixture: the index holds only the new name',
    );
    const checked = fx.round('check', 'calc', 'P04');
    assert.equal(checked.status, 4, `check: ${all(checked)}`);
    return fx;
  } catch (err) {
    fx.cleanup();
    throw err;
  }
}

// Sets the gate to break the Mutation Contract and runs `verdict`, which reverts the round to HEAD.
function breachVerdict(fx, suite) {
  fx.setGate({ status: 0, result: gateResult([survivor], [suite]) });
  const res = fx.round('verdict', 'calc', 'P04');
  assert.equal(res.status, 1, all(res));
  assert.ok(linesOfOutput(res).includes(BREACH), all(res));
}

// The suite is on disk with its text at HEAD, and Git sees no change under tests/unit.
const assertSuiteBack = (fx, path) => {
  assert.equal(fx.git('status', '--porcelain', '--untracked-files=all', '--', 'tests/unit'), '');
  assert.equal(fx.exists(path), true, `${path} is missing on disk`);
  assert.equal(fx.read(path), suiteText(`${path} at HEAD`), path);
};

test('[R226-21] a breach revert keeps a suite that a staged rename changed only in case', () => {
  const from = 'tests/unit/lower.test.mjs';
  const fx = renamedRound(from, 'tests/unit/Lower.test.mjs');
  try {
    breachVerdict(fx, from);

    assertSuiteBack(fx, from);
  } finally {
    fx.cleanup();
  }
});

test('[R226-22] a revert for a malformed Waiver File keeps a suite renamed only in case', () => {
  const from = 'tests/unit/lower.test.mjs';
  const fx = renamedRound(from, 'tests/unit/Lower.test.mjs');
  try {
    fx.setGate({ status: 0, result: gateResult([], [from]) });
    fx.write('.workflow/mutation-waivers.json', '{');

    const res = fx.round('verdict', 'calc', 'P04');

    assert.equal(res.status, 1, all(res));
    assert.ok(
      linesOfOutput(res).some((line) => line.startsWith('Mutation stopped: ')),
      all(res),
    );
    assertSuiteBack(fx, from);
  } finally {
    fx.cleanup();
  }
});

test('[R226-23] a failed open --again keeps a suite that an ended round renamed only in case', () => {
  const from = 'tests/unit/lower.test.mjs';
  const to = 'tests/unit/Lower.test.mjs';
  const fx = renamedRound(from, to);
  try {
    fx.setGate({ status: 0, result: gateResult([], [from]) });
    const ended = fx.round('verdict', 'calc', 'P04');
    assert.equal(ended.status, 0, `verdict: ${all(ended)}`);
    assert.deepEqual(
      indexed(fx).filter((path) => path === from || path === to),
      [to],
      'fixture: the ended round keeps the new name',
    );
    fx.setGate(failing());

    const res = fx.round('open', 'calc', 'P04', '--again');

    assert.equal(res.status, 1, all(res));
    assert.ok(linesOfOutput(res).includes(`Mutation stopped: ${CAUSE}`), all(res));
    assertSuiteBack(fx, from);
  } finally {
    fx.cleanup();
  }
});

test('[R226-24] a breach revert keeps a suite whose folder a staged rename changed only in case', () => {
  const from = 'tests/unit/sub/a.test.mjs';
  const fx = renamedRound(from, 'tests/unit/Sub/a.test.mjs');
  try {
    breachVerdict(fx, from);

    assertSuiteBack(fx, from);
  } finally {
    fx.cleanup();
  }
});

test('[R127-36] a breach revert keeps a suite that was renamed only in case and fully rewritten', () => {
  const from = 'tests/unit/Lower.test.mjs';
  const to = 'tests/unit/lower.test.mjs';
  const rewritten = Array.from({ length: 12 }, (_, i) => `export const rewritten${i} = 'round ${i}';\n`).join('');
  const fx = renamedRound(from, to, rewritten);
  try {
    assert.equal(
      fx.git('diff', '--cached', '--name-status', '-M', 'HEAD', '--', 'tests/unit'),
      `D\t${from}\nA\t${to}\n`,
      'fixture: Git lists a delete and an add, not a rename',
    );

    breachVerdict(fx, from);

    assertSuiteBack(fx, from);
  } finally {
    fx.cleanup();
  }
});
