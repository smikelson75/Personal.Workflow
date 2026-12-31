// Locked unit suite for the round cases of P34 S05 and P49 S05 that prove only logic, over an in-memory repository.
import assert from 'node:assert/strict';
import test from 'node:test';
import { memoryStep } from '../support/mutation-memory.mjs';

const stepCore = await import('../../../../skills/pull-work/scripts/mutation-step-core.mjs').catch(() => ({}));

const AGENT_INSTRUCTIONS = ['AGENTS', 'md'].join('.');
const PLAN = '.workflow/plans/calc/plan.md';

const run = (step, ...args) => stepCore.mutationStep(args, step.port);

// Moved from acceptance/p34-s05.test.mjs.
{
  const PHASE = '.workflow/plans/calc/phase-01.md';
  const SUITE = 'tests/unit/total.test.mjs';
  const SUITE_TEXT = "import { test } from 'node:test';\ntest('total', () => {});\n";
  const ID = 'src/total.mjs:2:3:Cond';
  const CHANGED = 'Changed during the mutation run:';

  const survivors = {
    files: ['src/total.mjs'],
    unitSuites: [SUITE],
    counts: { killed: 1, survived: 1 },
    survivors: [{ id: ID, file: 'src/total.mjs', line: 2, mutator: 'Cond', status: 'survived', diff: 'n - 1' }],
    cause: null,
  };

  // A clean repository at `gate P01`; the gate diffs from an empty tree, so every file holds only changed lines.
  function roundStep() {
    const step = memoryStep();
    step.write('.gitignore', 'reports/\n');
    step.write(AGENT_INSTRUCTIONS, '# Calc\nStack: fake-stack\n');
    step.write('src/total.mjs', 'export function total(n) {\n  return n + 1;\n}\n');
    step.write(SUITE, SUITE_TEXT);
    const base = step.commit();
    step.write(
      PLAN,
      [
        '# Calc plan',
        '',
        '- Lane: standard',
        '- Next: gate P01',
        `- Tests locked: \`${base}\``,
        '- Oracle: `tests/acceptance`',
        '- Phase base: `base0`',
        '',
        '## P01 slices',
        '',
        '| # | Slice | Status |',
        '|---|-------|--------|',
        '| S01 | Total | completed |',
        '',
      ].join('\n'),
    );
    step.write(
      PHASE,
      [
        '# P01 - Totals',
        '',
        '- **Gate:**',
        '  - suite: `node --test "tests/unit/*.test.mjs"`',
        '  - mutation: fake-mut (fake-stack)',
        '',
        '## S01 - Total',
        '',
        '- **Kind:** build',
        '',
      ].join('\n'),
    );
    step.write('mutation.workflow.json', '{"addon": "fake-mut"}\n');
    step.write('.github/skills/fake-mut/SKILL.md', '# fake-mut\n\n- **Mutation stack:** fake-stack\n');
    step.commit();
    return step;
  }

  function round(step, verb, ...rest) {
    const res = run(step, verb, 'calc', 'P01', ...rest);
    return { status: res.code, lines: res.stdout.trimEnd().split(/\r?\n/), stderr: res.stderr };
  }

  test('[R127-20] a file created during a fix-round rerun survives the stop, and every round change is reverted', () => {
    const step = roundStep();
    step.gate(2, survivors);
    const opened = round(step, 'open');
    assert.equal(opened.status, 3);
    step.write(SUITE, `${SUITE_TEXT}test('more', () => {});\n`);
    step.gate(
      0,
      { ...survivors, survivors: [], counts: { killed: 2, survived: 0 } },
      { adds: { 'notes.md': 'mine\n' } },
    );
    const checked = round(step, 'check');
    assert.equal(checked.status, 4);
    const res = round(step, 'verdict');
    assert.equal(res.status, 1, res.stderr);
    assert.deepEqual(res.lines.slice(-3), [
      `${CHANGED} notes.md`,
      'If another session made these changes, commit or move them, then rerun /pull-work calc.',
      'Continue: run /fake-mut in a fresh Conversation.',
    ]);
    for (const path of [SUITE, PLAN, PHASE]) assert.equal(step.text(path), step.atHead(path), path);
    assert.equal(step.text('notes.md'), 'mine\n');
    assert.equal(step.atHead('notes.md'), null);
    assert.deepEqual(step.changed(), ['notes.md']);
  });

  test('[R127-21] a stop on the first gate run leaves files that were already there', () => {
    const step = roundStep();
    step.write('notes.md', 'mine\n');
    step.nest('.worktrees/fix', { 'a.txt': 'work\n' });
    step.gate(1, { ...survivors, survivors: [], cause: 'tool is missing' });
    // The in-memory repository cannot damage a nested one, so the case checks that nothing tries to change a path.
    const touched = [];
    for (const name of ['write', 'unstage', 'resetPath', 'restorePath']) {
      const method = step.port[name];
      step.port[name] = (...args) => {
        touched.push([name, ...args]);
        return method(...args);
      };
    }
    const res = round(step, 'open');
    assert.equal(res.status, 1, res.stderr);
    assert.ok(
      res.lines.every((line) => !line.startsWith(CHANGED)),
      res.lines.join('\n'),
    );
    assert.equal(step.text('notes.md'), 'mine\n');
    assert.equal(step.text('.worktrees/fix/a.txt'), 'work\n');
    assert.deepEqual(touched, []);
  });

  test('[R127-23] a Waiver File made during the first gate run survives the stop when no fix round exists', () => {
    const step = roundStep();
    const waivers = '.workflow/mutation-waivers.json';
    const log = 'reports/mutation.log';
    const payload = { files: [], unitSuites: [], counts: { killed: 0, survived: 0 }, survivors: [], cause: null, log };
    // The run log is under the ignored `reports/`, so it is no path that the run adds.
    step.gate(0, payload, { adds: { [waivers]: '{"waivers": []}\n' } });
    assert.deepEqual(step.changed(), []);
    const res = round(step, 'open');
    assert.equal(res.status, 1, res.stderr);
    assert.deepEqual(res.lines, [
      'Mutation stopped: gate script broke the Mutation Contract - run changed the working tree',
      `Log: ${log}`,
      `${CHANGED} ${waivers}`,
      'If another session made these changes, commit or move them, then rerun /pull-work calc.',
      'Continue: run /fake-mut in a fresh Conversation.',
    ]);
    assert.deepEqual(step.changed(), [waivers]);
    assert.equal(step.atHead(waivers), null);
    assert.equal(step.text(waivers), '{"waivers": []}\n');
    for (const path of [PLAN, PHASE]) assert.equal(step.text(path), step.atHead(path), path);
  });
}

// Moved from acceptance/p49-s05.test.mjs.
{
  const PHASE = '.workflow/plans/calc/phase-04.md';
  const SOURCE = 'src/total.mjs';
  const UNIT = 'tests/unit/total.test.mjs';
  const UNIT_SUITE = 'node --test "tests/unit/*.test.mjs"';
  const OVER_SUBJECT = 'Commit: docs(calc): record P04 mutation round';
  const LOG = '/outside/native.log';

  // 45 lines, one export each; `changed` lines differ from the text on main.
  function sourceText(prefix, changed = []) {
    const lines = [];
    for (let n = 1; n <= 45; n += 1) {
      lines.push(`export const ${prefix}${n} = ${changed.includes(n) ? `${n} + 100` : n};`);
    }
    return `${lines.join('\n')}\n`;
  }

  const survivor = (line) => ({
    id: `${SOURCE}:${line}:1:Arithmetic`,
    file: SOURCE,
    line,
    mutator: 'Arithmetic',
    status: 'survived',
    diff: `${line} - 1`,
  });

  function gateResult({ files = [SOURCE], survivors = [], killed = 40, timeout = 0 } = {}) {
    return {
      files,
      unitSuites: files.length === 0 ? [] : [UNIT],
      counts: { killed, timeout, survived: survivors.length, noCoverage: 0 },
      survivors,
      cause: null,
    };
  }

  function planText(baseSha) {
    return [
      '# calc plan',
      '',
      '- Spec: [calc-spec.md](../../specs/calc-spec.md)',
      '- Lane: standard',
      '- Next: gate P04',
      `- Tests locked: \`${baseSha}\``,
      '- Oracle: `tests/calc`',
      `- Phase base: \`${baseSha}\``,
      `- Reconciled: \`${baseSha}\``,
      '',
      '## P04 slices',
      '',
      '| ID | Title | Status |',
      '| --- | --- | --- |',
      '| S01 | First slice | completed |',
      '| S02 | Second slice | completed |',
      '',
    ].join('\n');
  }

  function phaseText(baseSha, mutation) {
    const card = (id, title, files) => [
      `## ${id} - ${title}`,
      '',
      '- **Kind:** build',
      `- **Goal:** ${title}`,
      '- **Depends on:** none',
      '- **Tier:** senior',
      '- **Review:** none',
      `- **Files:** edit \`${files}\``,
      `- **Done when:** \`${UNIT_SUITE}\` exits 0`,
      '',
    ];
    return [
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
      `  - lock: \`git diff --exit-code ${baseSha} -- tests/calc\``,
      `  - mutation: ${mutation}`,
      '',
      ...card('S01', 'First slice', SOURCE),
      ...card('S02', 'Second slice', UNIT),
    ].join('\n');
  }

  // `calc` P04. `sources` maps a path to its [text on main, text on the branch]; the gate diffs from main.
  function fixture({
    status = 0,
    result = gateResult(),
    sources = { [SOURCE]: [sourceText('v'), sourceText('v', [10, 11, 12, 13, 14])] },
    config = { addon: 'fake-mut' },
    mutation = 'fake-mut (fake-stack)',
  } = {}) {
    const step = memoryStep();
    step.gate(status, { ...result, log: LOG });
    step.write(AGENT_INSTRUCTIONS, '# Demo\nStack: fake-stack\n');
    step.write('.workflow/language.md', '# Language\n');
    step.write('mutation.workflow.json', `${JSON.stringify(config)}\n`);
    step.write('.github/skills/fake-mut/SKILL.md', '# fake-mut\n\n- **Mutation stack:** fake-stack\n');
    for (const [path, [before]] of Object.entries(sources)) step.write(path, before);
    step.write(UNIT, "import { test } from 'node:test';\n\ntest('totals', () => {});\n");
    step.write('tests/calc/sum.test.mjs', "import { test } from 'node:test';\n\ntest('sum', () => {});\n");
    const baseSha = step.commit();
    step.base();
    step.write(PLAN, planText(baseSha));
    step.write(PHASE, phaseText(baseSha, mutation));
    step.commit();
    for (const [path, [, after]] of Object.entries(sources)) step.write(path, after);
    step.commit();
    return step;
  }

  const append = (step, path, text) => step.write(path, `${step.text(path)}${text}`);

  function call(step, ...args) {
    const res = run(step, ...args);
    const lines = res.stdout.split(/\r?\n/).filter((line) => line !== '');
    return { status: res.code, stdout: res.stdout, stderr: res.stderr, lines };
  }

  // The lines of one Card of the phase file, or null.
  function cardLines(text, id) {
    const lines = text.split(/\r?\n/);
    const start = lines.findIndex((line) => line.startsWith(`## ${id} - `));
    if (start === -1) return null;
    const end = lines.findIndex((line, i) => i > start && line.startsWith('## '));
    return lines.slice(start, end === -1 ? lines.length : end);
  }

  // The survivor ids under the Card's `Targets`.
  function targetIds(card) {
    const start = card.findIndex((line) => line.startsWith('- **Targets:**'));
    assert.notEqual(start, -1, 'the Card has no Targets line');
    const ids = [];
    for (let i = start + 1; i < card.length && /^\s+- /.test(card[i]); i += 1) {
      ids.push(/`([^`]+)`/.exec(card[i])[1]);
    }
    return ids;
  }

  const mutationLines = (lines) => lines.filter((line) => line.startsWith('Mutation: '));

  function openRound(step) {
    const res = call(step, 'open', 'calc', 'P04');
    assert.equal(res.status, 3, `open: ${res.stdout}${res.stderr}`);
    assert.equal(res.lines.at(-1), 'Dispatch: S03');
    return res;
  }

  // Two targets on changed lines and one survivor on an unchanged line, 40 kills, and no `killedLines`.
  const twoTargets = () => ({
    status: 2,
    result: gateResult({ survivors: [survivor(11), survivor(12), survivor(40)] }),
  });

  // What a round that is over leaves behind, for the fixture of `twoTargets`.
  function assertRoundOver(step, res, reason) {
    assert.equal(res.status, 0, `${res.stdout}${res.stderr}`);
    assert.equal(res.lines[0], `Mutation round over: ${reason}`);
    assert.equal(res.lines.at(-1), OVER_SUBJECT);
    assert.deepEqual(mutationLines(res.lines), [
      'Mutation: fake-mut - 1 files, 40 killed, 2 unproven survivors, score at most 95.2% on changed lines',
    ]);
    assert.ok(res.lines.includes('Mutation fix round: closed 0 of 2 survivors, 0 equivalents'), res.stdout);
    assert.deepEqual(
      step.changed().filter((path) => path === SOURCE || path.startsWith('tests/unit/')),
      [],
    );
    assert.match(step.text(PLAN), /^\|\s*S03\s*\|.*\|\s*completed\s*\|\s*$/m);
    assert.match(step.text(PLAN), /^- Next: gate P04\r?$/m);
    assert.equal(cardLines(step.text(PHASE), 'S04'), null);
  }

  test('[R205-01] open targets only the survivor on a changed line', () => {
    const step = fixture({ status: 2, result: gateResult({ survivors: [survivor(12), survivor(40)] }) });
    openRound(step);
    assert.equal(step.runs(), 1);
    assert.deepEqual(targetIds(cardLines(step.text(PHASE), 'S03')), [survivor(12).id]);
  });

  test('[R205-02] survivors on unchanged lines only open no round and score 100.0%', () => {
    const step = fixture({ status: 2, result: gateResult({ survivors: [survivor(3), survivor(40)] }) });
    const planBefore = step.text(PLAN);
    const phaseBefore = step.text(PHASE);

    const res = call(step, 'open', 'calc', 'P04');

    assert.equal(res.status, 0, `${res.stdout}${res.stderr}`);
    assert.deepEqual(mutationLines(res.lines), [
      'Mutation: fake-mut - 1 files, 40 killed, 0 unproven survivors, score 100.0% on changed lines',
    ]);
    assert.equal(step.text(PLAN), planBefore);
    assert.equal(step.text(PHASE), phaseBefore);
  });

  test('[R127-33] open on a clean gate result prints exactly the Mutation and log lines', () => {
    const files = [SOURCE, 'src/sum.mjs', 'src/avg.mjs'];
    const sources = Object.fromEntries(
      files.map((path) => [path, [sourceText('v'), sourceText('v', [10, 11, 12, 13, 14])]]),
    );
    const step = fixture({ sources, result: gateResult({ files, killed: 41, timeout: 1 }) });

    const res = call(step, 'open', 'calc', 'P04');

    assert.equal(res.status, 0, `${res.stdout}${res.stderr}`);
    assert.deepEqual(res.lines, [
      'Mutation: fake-mut - 3 files, 41 killed, 0 unproven survivors, score 100.0% on changed lines',
      `Mutation log: ${LOG}`,
    ]);
  });

  test('[R128-28] check after a unit-suite-only edit asks for Review and runs no gate script', () => {
    const step = fixture(twoTargets());
    openRound(step);
    append(step, UNIT, "\ntest('total of none', () => {});\n");

    const res = call(step, 'check', 'calc', 'P04');

    assert.equal(res.status, 4, `${res.stdout}${res.stderr}`);
    assert.ok(res.lines.includes('Review: S03'), res.stdout);
    assert.equal(step.runs(), 1);
  });

  test('[R128-29] check after a production edit reverts the round and ends the step', () => {
    const step = fixture(twoTargets());
    openRound(step);
    append(step, UNIT, "\ntest('total of none', () => {});\n");
    append(step, SOURCE, 'export const extra = 1;\n');

    const res = call(step, 'check', 'calc', 'P04');

    assertRoundOver(step, res, `changed ${SOURCE} outside unitSuites`);
    assert.equal(step.runs(), 1);
  });

  test('[R128-30] fail ends the step, and a second open repeats the line without a gate run', () => {
    const step = fixture(twoTargets());
    openRound(step);
    append(step, UNIT, "\ntest('total of none', () => {});\n");

    const failed = call(step, 'fail', 'calc', 'P04', '--reason', 'no verdict');
    assertRoundOver(step, failed, 'no verdict');
    assert.equal(step.runs(), 1);

    const again = call(step, 'open', 'calc', 'P04');

    assert.equal(again.status, 0, `${again.stdout}${again.stderr}`);
    assert.deepEqual(mutationLines(again.lines), mutationLines(failed.lines));
    assert.equal(step.runs(), 1);
    assert.equal(cardLines(step.text(PHASE), 'S04'), null);
  });

  test('[R129-17] check with no test change and no claim ends the round without Review', () => {
    const step = fixture(twoTargets());
    openRound(step);

    const res = call(step, 'check', 'calc', 'P04');

    assertRoundOver(step, res, 'no test change and no claim');
    assert.deepEqual(
      res.lines.filter((line) => line.startsWith('Review:')),
      [],
    );
    assert.equal(step.runs(), 1);
  });
}
