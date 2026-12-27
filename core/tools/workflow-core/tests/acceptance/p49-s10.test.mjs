import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { lines as fileLines, read, repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPTS = 'core/skills/pull-work/scripts';
const SOURCE = 'src/total.mjs';
const SUITE = 'tests/unit/total.test.mjs';
const PHASE_FILE = '.workflow/plans/calc/phase-04.md';
const PLAN_FILE = '.workflow/plans/calc/plan.md';
const INPUT = 'len = -1';
const CODE = 'throws';
const MUTANT = 'returns 0';
const SUITE_TEXT = "import { test } from 'node:test';\ntest('total', () => {});\n";

// The source line of survivor k (0..19). With `shared`, survivors 0 to 2 sit on copies of one line.
const sourceLine = (k, shared) => (shared && k < 3 ? '  sum += a.length;' : `  sum += a[${k}];`);

// Survivor k of the 20, on line 3 + k of the source file, which is new on the branch.
function survivor(k, shared) {
  const line = 3 + k;
  const diff = shared && k < 3 ? 'sum -= a.length' : `sum -= a[${k}]`;
  return { id: `${SOURCE}:${line}:3:Arith`, file: SOURCE, line, mutator: 'Arith', status: 'survived', diff };
}

function gateResult(killed, survivors) {
  return {
    files: [SOURCE],
    unitSuites: [SUITE],
    counts: { killed, timeout: 0, survived: survivors.length, noCoverage: 0 },
    survivors,
    cause: null,
    log: 'reports/m.log',
  };
}

function script(dir, name, args, env = {}) {
  const childEnv = { ...process.env, ...env };
  delete childEnv.WORKFLOW_HOME;
  delete childEnv.NODE_OPTIONS;
  delete childEnv.NODE_TEST_CONTEXT;
  const res = spawnSync(process.execPath, [join(repoRoot, SCRIPTS, name), ...args], {
    cwd: dir,
    encoding: 'utf8',
    env: childEnv,
  });
  const stdout = res.stdout ?? '';
  return { status: res.status, lines: stdout.split(/\r?\n/).filter((l) => l !== ''), text: `${stdout}${res.stderr}` };
}

const planText = (next) =>
  [
    '# calc plan',
    '',
    '- Lane: standard',
    `- Next: ${next}`,
    '- Oracle: `tests/calc`',
    '',
    '## Phases',
    '',
    '| # | Phase | Status | Covers | Detail |',
    '|---|-------|--------|--------|--------|',
    '| P04 | work | gating | R3 | |',
    '',
    '## P04 slices',
    '',
    '| Slice | Goal | Status |',
    '| --- | --- | --- |',
    '| S01 | Add total | completed |',
    '',
  ].join('\n');

const PHASE_TEXT = [
  '# P04 - work',
  '',
  '- **Outcome:** work',
  '- **Harness:**',
  '  - run: `node --test`; select `--test-name-pattern="<ids>"`; exclude with `--test-skip-pattern="<regex>"`',
  '- **Gate:**',
  '  - suite: `node --test "tests/unit/*.test.mjs" "tests/calc/*.test.mjs"`',
  '  - traceability: `node trace.mjs`',
  '  - mutation: fake-mut (fake-stack)',
  '',
  '## S01 - Add total',
  '',
  '- **Kind:** build',
  '- **Goal:** total',
  '- **Depends on:** none',
  '- **Tier:** junior',
  `- **Files:** create \`${SOURCE}\``,
  `- **Done when:** \`node --test ${SUITE}\` exits 0`,
  '',
].join('\n');

function fakeAddon(repo) {
  repo.write('.github/skills/fake-mut/SKILL.md', '# fake-mut\n\n- **Mutation stack:** fake-stack\n');
  repo.write(
    '.github/skills/fake-mut/scripts/mutation-gate.mjs',
    [
      "import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';",
      "const spec = JSON.parse(readFileSync(process.env.GATE_RESPONSE_FILE, 'utf8'));",
      "mkdirSync('reports', { recursive: true });",
      "writeFileSync(spec.log, 'fake mutation log\\n');",
      'console.log(JSON.stringify(spec));',
      'process.exit(2);',
      '',
    ].join('\n'),
  );
}

// `calc` P04 after a `verdict` that exited 5: 20 targets, 10 unproven survivors, 4 rejected claims.
// The verdict's changes are committed, as the session does.
function settleRepo({ shared = false } = {}) {
  const repo = tempRepo();
  const outside = mkdtempSync(join(tmpdir(), 'wfcore-p49-s10-'));
  const response = join(outside, 'gate.json');
  const env = { GATE_RESPONSE_FILE: response };
  const git = (...args) => {
    const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
    assert.equal(res.status, 0, `git ${args.join(' ')}: ${res.stderr}`);
    return res.stdout.trim();
  };
  const cleanup = () => {
    repo.cleanup();
    rmSync(outside, { recursive: true, force: true });
  };
  const round = (args) => script(repo.dir, 'mutation-round.mjs', args, env);

  try {
    repo.write('.gitignore', 'reports/\n');
    repo.write(['AGENTS', 'md'].join('.'), '# calc\n\nStack: fake-stack\n');
    repo.write('.workflow/language.md', '# Language\n');
    repo.write('mutation.workflow.json', '{"addon": "fake-mut"}\n');
    fakeAddon(repo);
    repo.write(SUITE, SUITE_TEXT);
    repo.commit('docs: start main');
    git('switch', '-c', 'workflow/calc-p04');

    const all = Array.from({ length: 20 }, (_, k) => survivor(k, shared));
    const body = all.map((_, k) => sourceLine(k, shared));
    repo.write(SOURCE, ['export function total(a) {', '  let sum = 0;', ...body, '  return sum;', '}', ''].join('\n'));
    repo.write(PLAN_FILE, planText('gate P04'));
    repo.write(PHASE_FILE, PHASE_TEXT);
    repo.commit('docs(calc): start P04');
    repo.commit('docs(calc): complete P04 review');

    writeFileSync(response, JSON.stringify(gateResult(41, all)));
    const opened = round(['open', 'calc', 'P04']);
    assert.equal(opened.status, 3, `open: ${opened.text}`);
    assert.ok(opened.lines.includes('Dispatch: S02'), `open: ${opened.text}`);

    // With `shared`, the first claim's key covers survivors 0, 1, and 2.
    const claimed = (shared ? [0, 3, 4, 5] : [0, 1, 2, 3]).map((k) => all[k]);
    repo.write(SUITE, `${SUITE_TEXT}test('total of none', () => {});\n`);
    const checked = round(['check', 'calc', 'P04', ...claimed.flatMap((s) => ['--claim', `${s.id}=same result`])]);
    assert.equal(checked.status, 4, `check: ${checked.text}`);
    assert.deepEqual(checked.lines, ['Review: S02'], checked.text);

    writeFileSync(response, JSON.stringify(gateResult(51, all.slice(0, 10))));
    const rejected = claimed.flatMap((s) => ['--rejected', `${s.id}=${INPUT} | ${CODE} | ${MUTANT}`]);
    const judged = round(['verdict', 'calc', 'P04', ...rejected]);
    assert.equal(judged.status, 5, `verdict: ${judged.text}`);
    repo.commit('test(calc): kill P04 mutation survivors');

    const folder = join(repo.dir, git('rev-parse', '--git-path', 'workflow-core/gate/calc-P04'));
    const recordText = () => readFileSync(join(folder, 'state.json'), 'utf8');
    const record = () => JSON.parse(recordText()).mutation;
    assert.equal(record().state, 'settle');

    return {
      all,
      claimed,
      record,
      recordText,
      cleanup,
      dir: repo.dir,
      // Runs `settle` and checks that it leaves the working tree clean.
      settle(results) {
        const res = round(['settle', 'calc', 'P04', ...results.flatMap((r) => ['--result', r])]);
        assert.equal(git('status', '--porcelain'), '', `working tree not clean after settle: ${res.text}`);
        return res;
      },
    };
  } catch (error) {
    cleanup();
    throw error;
  }
}

const mutationLine = (unproven, score) =>
  `Mutation: fake-mut - 1 files, 51 killed, ${unproven} unproven survivors, score ${score}% on changed lines`;
const roundLine = (closed) => `Mutation fix round: closed ${closed} of 20 survivors, 0 equivalents`;

function assertSummary(res, unproven, score, closed) {
  assert.equal(res.status, 0, `settle: ${res.text}`);
  assert.ok(res.lines.includes(mutationLine(unproven, score)), res.text);
  assert.ok(res.lines.includes(roundLine(closed)), res.text);
  assert.equal(
    res.lines.some((l) => l.startsWith('Commit:')),
    false,
    res.text,
  );
}

test('[R204-01] settle counts fixed and dropped claims as closed and records the open one as a question', () => {
  const fx = settleRepo();
  try {
    const [fixed, needsTest, dropped, open] = fx.claimed;
    const res = fx.settle([
      `${fixed.id}=fixed - fix card built`,
      `${needsTest.id}=needs-test - the spec requires the result`,
      `${dropped.id}=dropped - the spec leaves the order unset`,
      `${open.id}=open - the spec does not say`,
    ]);
    assertSummary(res, 8, '86.4', 12);
    assert.deepEqual(
      res.lines.filter((l) => l.startsWith('Claim dropped:')),
      [`Claim dropped: ${dropped.id} - the spec leaves the order unset`],
    );
    assert.deepEqual(fx.record().questions, [
      { id: open.id, path: SOURCE, line: open.line, input: INPUT, code: CODE, mutant: MUTANT },
    ]);
    assert.equal(fx.record().state, 'ended');
    assert.equal(existsSync(join(fx.dir, '.workflow/mutation-waivers.json')), false, 'a Waiver was written');
  } finally {
    fx.cleanup();
  }
});

test('[R204-06] a dropped claim settles every unproven target that its Waiver key covers', () => {
  const fx = settleRepo({ shared: true });
  try {
    const res = fx.settle([`${fx.claimed[0].id}=dropped - the spec does not care`]);
    assertSummary(res, 7, '87.9', 13);
    assert.equal(existsSync(join(fx.dir, '.workflow/mutation-waivers.json')), false, 'a Waiver was written');
  } finally {
    fx.cleanup();
  }
});

test('[R204-02] settle without a result keeps every claim unproven and ends the settle step', () => {
  const fx = settleRepo();
  try {
    const before = script(fx.dir, 'phase-step.mjs', ['calc', 'P04']);
    assert.ok(before.lines.includes('Step: settle'), `phase-step before settle: ${before.text}`);

    const res = fx.settle([]);
    assertSummary(res, 10, '83.6', 10);
    assert.deepEqual(fx.record().questions, []);

    const after = script(fx.dir, 'phase-step.mjs', ['calc', 'P04']);
    assert.equal(after.status, 0, `phase-step after settle: ${after.text}`);
    assert.ok(after.lines.includes('Step: suite'), `phase-step after settle: ${after.text}`);
    assert.equal(after.lines.includes('Step: settle'), false, after.text);
  } finally {
    fx.cleanup();
  }
});

test('[R204-03] settle rejects an id that is no rejected claim and an unknown word, and changes nothing', () => {
  const fx = settleRepo();
  try {
    const record = fx.recordText();
    for (const result of [`${fx.all[4].id}=dropped - not claimed`, `${fx.claimed[0].id}=maybe`]) {
      const res = fx.settle([result]);
      assert.equal(res.status, 2, `${result}: ${res.text}`);
      assert.equal(fx.recordText(), record, `record changed by ${result}`);
    }
    // The same record takes a valid result, so the two calls above were refused for their value.
    const valid = fx.settle([`${fx.claimed[0].id}=dropped - the spec does not care`]);
    assert.equal(valid.status, 0, valid.text);
  } finally {
    fx.cleanup();
  }
});

// The lines of one `## <title>` section, without the heading; a heading inside a code fence does not end it.
function section(rel, title) {
  const all = fileLines(rel);
  const start = all.indexOf(`## ${title}`);
  assert.notEqual(start, -1, `${rel} has no "## ${title}" section`);
  const out = [];
  let fenced = false;
  for (const line of all.slice(start + 1)) {
    if (line.startsWith('```')) fenced = !fenced;
    if (!fenced && line.startsWith('## ')) break;
    out.push(line);
  }
  return out;
}

test('[R204-04] phase-lead has a Rejected claims section and a Claim output line', () => {
  const file = 'core/agents/phase-lead.agent.md';
  const rules = section(file, 'Rejected claims').join('\n');
  for (const word of ['fixed', 'needs-test', 'dropped', 'open']) {
    assert.match(rules, new RegExp(`\\b${word}\\b`), `Rejected claims does not name ${word}`);
  }
  assert.ok(rules.includes('.workflow/language.md'), 'Rejected claims does not name the glossary');
  assert.match(rules, /never stop/i);
  assert.ok(section(file, 'Output').includes('Claim: <id> - <fixed|needs-test|dropped|open> - <reason>'));
});

test('[R129-16] mutation-reviewer judges before the rerun and returns only the new output lines', () => {
  const file = 'core/agents/mutation-reviewer.agent.md';
  assert.ok(read(file).includes('before the rerun'), 'the agent file does not say "before the rerun"');
  const output = section(file, 'Output');
  for (const line of [
    'Confirmed: <id> - <one-line reason>',
    'Rejected: <id> - input: <input> - code: <behavior>; mutant: <behavior>',
    'Rejected test: <path>:<line> - <test case> - <why>',
  ]) {
    assert.ok(output.includes(line), `Output lacks: ${line}`);
  }
  assert.deepEqual(
    fileLines(file).filter((l) => l.startsWith('Verdict:') || l.startsWith('Critique:')),
    [],
  );
});

// Like `settleRepo`, but the `verdict` confirms the first 3 claims and rejects the 4th.
function confirmedSettleRepo() {
  const repo = tempRepo();
  const outside = mkdtempSync(join(tmpdir(), 'wfcore-p49-s10-'));
  const response = join(outside, 'gate.json');
  const env = { GATE_RESPONSE_FILE: response };
  const git = (...args) => {
    const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
    assert.equal(res.status, 0, `git ${args.join(' ')}: ${res.stderr}`);
    return res.stdout.trim();
  };
  const cleanup = () => {
    repo.cleanup();
    rmSync(outside, { recursive: true, force: true });
  };
  const round = (args) => script(repo.dir, 'mutation-round.mjs', args, env);

  try {
    repo.write('.gitignore', 'reports/\n');
    repo.write(['AGENTS', 'md'].join('.'), '# calc\n\nStack: fake-stack\n');
    repo.write('.workflow/language.md', '# Language\n');
    repo.write('mutation.workflow.json', '{"addon": "fake-mut"}\n');
    fakeAddon(repo);
    repo.write(SUITE, SUITE_TEXT);
    repo.commit('docs: start main');
    git('switch', '-c', 'workflow/calc-p04');

    const all = Array.from({ length: 20 }, (_, k) => survivor(k, false));
    const body = all.map((_, k) => sourceLine(k, false));
    repo.write(SOURCE, ['export function total(a) {', '  let sum = 0;', ...body, '  return sum;', '}', ''].join('\n'));
    repo.write(PLAN_FILE, planText('gate P04'));
    repo.write(PHASE_FILE, PHASE_TEXT);
    repo.commit('docs(calc): start P04');
    repo.commit('docs(calc): complete P04 review');

    writeFileSync(response, JSON.stringify(gateResult(41, all)));
    const opened = round(['open', 'calc', 'P04']);
    assert.equal(opened.status, 3, `open: ${opened.text}`);

    const claimed = all.slice(0, 4);
    repo.write(SUITE, `${SUITE_TEXT}test('total of none', () => {});\n`);
    const checked = round(['check', 'calc', 'P04', ...claimed.flatMap((s) => ['--claim', `${s.id}=same result`])]);
    assert.equal(checked.status, 4, `check: ${checked.text}`);

    writeFileSync(response, JSON.stringify(gateResult(51, all.slice(0, 10))));
    const confirmed = claimed.slice(0, 3);
    const open = claimed[3];
    const judged = round([
      'verdict',
      'calc',
      'P04',
      ...confirmed.flatMap((s, k) => ['--confirmed', `${s.id}=same total ${k}`]),
      '--rejected',
      `${open.id}=${INPUT} | ${CODE} | ${MUTANT}`,
    ]);
    assert.equal(judged.status, 5, `verdict: ${judged.text}`);
    const equivalents = confirmed.map((s, k) => `Equivalent: ${s.id} - same total ${k}`);
    assert.deepEqual(
      judged.lines.filter((l) => l.startsWith('Equivalent:')),
      equivalents,
      judged.text,
    );
    repo.commit('test(calc): kill P04 mutation survivors');

    return {
      open,
      equivalents,
      cleanup,
      // Runs `settle` and checks that it leaves the working tree clean.
      settle(results) {
        const res = round(['settle', 'calc', 'P04', ...results.flatMap((r) => ['--result', r])]);
        assert.equal(git('status', '--porcelain'), '', `working tree not clean after settle: ${res.text}`);
        return res;
      },
    };
  } catch (error) {
    cleanup();
    throw error;
  }
}

// The summary of a `settle` that leaves 7 targets unproven after 3 confirmed equivalents.
function assertConfirmedSummary(res, equivalents) {
  assert.equal(res.status, 0, `settle: ${res.text}`);
  assert.ok(res.lines.includes(mutationLine(7, '87.9')), res.text);
  assert.ok(res.lines.includes('Mutation fix round: closed 13 of 20 survivors, 3 equivalents'), res.text);
  assert.deepEqual(
    res.lines.filter((l) => l.startsWith('Equivalent:')),
    equivalents,
    res.text,
  );
  assert.ok(res.lines.includes('Mutation waivers: 3 persisted, 0 matched this run, 3 new'), res.text);
}

test('[R127-34] settle with a result shows the equivalents that the round confirmed', () => {
  const fx = confirmedSettleRepo();
  try {
    const res = fx.settle([`${fx.open.id}=needs-test - the spec requires the result`]);
    assertConfirmedSummary(res, fx.equivalents);
  } finally {
    fx.cleanup();
  }
});

test('[R127-35] settle without a result shows the equivalents that the round confirmed', () => {
  const fx = confirmedSettleRepo();
  try {
    const res = fx.settle([]);
    assertConfirmedSummary(res, fx.equivalents);
  } finally {
    fx.cleanup();
  }
});
