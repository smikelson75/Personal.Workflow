import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const SCRIPT = '.github/skills/work-planner/scripts/card-review.mjs';
const USAGE =
  'usage: node card-review.mjs <report <slug> <PNN> <report-file> <SNN>... [--recheck]|due <slug> <PNN> [--setup]|record <slug> <PNN> <SNN>...|ready <slug> <PNN> [--setup]>';
const BAD = 'Card Check report unusable: ';
const SPEC = '.workflow/specs/calc-spec.md';

const DECISIONS = {
  S01: 'Print "total" once.',
  S02: 'An empty cart totals 0.',
  S03: 'Revert leftovers.',
  S04: 'Round each line first.',
  S05: 'A refund over 100 needs a manager.',
};

const IDS = ['S01', 'S02', 'S03', 'S04', 'S05'];
const ROWS = IDS.map((id) => `| ${id} | Card ${id} | planned |`).join('\n');
const PLAN = `# calc plan\n\n## P02 slices\n\n| # | Slice | Status |\n|---|-------|--------|\n${ROWS}\n`;

function cardText(id) {
  return [
    `## ${id} - Card ${id}`,
    '',
    '- **Kind:** build',
    `- **Goal:** Card ${id} works.`,
    '- **Depends on:** none',
    '- **Tier:** junior - one file',
    '- **Scenarios:**',
    `  - R3-0${id.slice(2)}: Given a cart, when it runs, then it totals.`,
    '- **Restores:** none',
    '- **Acceptance tests:** `tests/calc/a.test.mjs`',
    '- **Files:** edit `src/calc.mjs`',
    '- **Patterns:** `src/calc.mjs:1 - header comment`',
    '- **Decisions:**',
    `  - ${DECISIONS[id]}`,
    '- **Do not:** add dependencies',
    '- **Done when:** written at Phase Review',
    '- **Stop and report if:** a file outside Files must change',
    '',
  ].join('\n');
}

function phaseText() {
  return [
    '# P02 - Totals',
    '',
    '- **Outcome:** totals work',
    '- **Covers:** R3',
    '- **Harness:**',
    '  - run: `node --test`',
    '  - tag: test title starts with `[R3-01]`',
    '  - count: the `# pass N` line of the tap output',
    '  - assert: `^\\s*assert|\\btest\\(`',
    '- **Planning sweeps:**',
    '  - Locked tests: none',
    '  - Sibling rules: not applicable - no Card changes such a rule',
    '  - Path case: not applicable - no Card compares Git paths',
    '- **Gate:**',
    '  - suite: `node --test tests/calc/*.test.mjs`',
    '  - traceability: `node trace.mjs R3-01`',
    '  - mutation: acme-mut (node-esm)',
    '',
    ...IDS.map(cardText),
  ].join('\n');
}

function specText(named) {
  const out = [];
  for (let n = 1; n <= 100; n += 1) out.push(named[n] ?? `Note ${n}.`);
  return out.join('\n') + '\n';
}

function rulesText() {
  const out = [];
  for (let n = 1; n <= 60; n += 1) out.push(n === 58 ? 'Revert every leftover path before the next Card.' : `Rule ${n}.`);
  return out.join('\n') + '\n';
}

function withRepo({ spec = {}, phase = true } = {}, fn) {
  const repo = tempRepo();
  const reports = mkdtempSync(join(tmpdir(), 'wfcore-rep-'));
  try {
    repo.write('.workflow/plans/calc/plan.md', PLAN);
    if (phase) repo.write('.workflow/plans/calc/phase-02.md', phaseText());
    repo.write(SPEC, specText(spec));
    repo.write('src/calc.mjs', '// calc\n');
    repo.write('tests/calc/a.test.mjs', 'x\n');
    repo.write('docs/rules.md', rulesText());
    repo.commit('fixture');
    const report = (name, lines) => {
      const file = join(reports, name);
      writeFileSync(file, lines.join('\n') + '\n');
      return file;
    };
    fn(repo, report, reports);
  } finally {
    repo.cleanup();
    rmSync(reports, { recursive: true, force: true });
  }
}

const run = (repo, file, ids, extra = []) => repo.run(SCRIPT, ['report', 'calc', 'P02', file, ...ids, ...extra]);

function porcelain(repo) {
  return spawnSync('git', ['status', '--porcelain'], { cwd: repo.dir, encoding: 'utf8' }).stdout;
}

function assertUnusable(res, cause) {
  assert.equal(res.stdout, `${BAD}${cause}\n`);
  assert.equal(res.status, 1);
}

test('[R174-01] a faithful spec fault is printed unchanged', () => {
  const fault =
    'Fault: S05 Decisions - card: "A refund over 100 needs a manager." - spec: R3 line 40 "A refund over 100 needs a manager, except for a damaged item." - a damaged item is refused';
  withRepo({ spec: { 40: 'A refund over 100 needs a manager, except for a damaged item.' } }, (repo, report) => {
    const res = run(repo, report('r.txt', ['Checked: S05', fault]), ['S05']);
    assert.ok(res.stdout.split('\n').includes(fault), `stdout was: ${JSON.stringify(res.stdout)}`);
    assert.equal(res.status, 0);
  });
});

test('[R174-02] a report with no fault prints Faults: none and leaves the working tree clean', () => {
  withRepo({}, (repo, report) => {
    const res = run(repo, report('r.txt', ['Checked: S01, S02', 'Faults: none']), ['S01', 'S02']);
    assert.ok(res.stdout.split('\n').includes('Faults: none'), `stdout was: ${JSON.stringify(res.stdout)}`);
    assert.equal(res.status, 0);
    assert.equal(porcelain(repo), '');
  });
});

test('[R174-03] a file fault line number is corrected to the real line', () => {
  const fault = (n) =>
    `Fault: S03 Decisions - card: "Revert leftovers." - file: docs/rules.md:${n} "Revert every leftover path before the next Card." - the file reverts only some paths`;
  withRepo({}, (repo, report) => {
    const res = run(repo, report('r.txt', ['Checked: S03', fault(57)]), ['S03']);
    assert.ok(res.stdout.split('\n').includes(fault(58)), `stdout was: ${JSON.stringify(res.stdout)}`);
    assert.ok(!res.stdout.includes('docs/rules.md:57'));
    assert.equal(res.status, 0);
  });
});

test('[R174-04] a report with no Checked: line is unusable', () => {
  withRepo({}, (repo, report) => {
    const res = run(repo, report('r.txt', ['Faults: none']), ['S01']);
    assertUnusable(res, 'no Checked: line');
  });
});

test('[R174-05] a given Card missing from Checked: is unusable', () => {
  withRepo({}, (repo, report) => {
    const res = run(repo, report('r.txt', ['Checked: S01, S02', 'Faults: none']), ['S01', 'S02', 'S03']);
    assertUnusable(res, 'Checked: does not name S03');
  });
});

test('[R174-06] a report with neither a finding nor Faults: none is unusable', () => {
  withRepo({}, (repo, report) => {
    const res = run(repo, report('r.txt', ['Checked: S01']), ['S01']);
    assertUnusable(res, 'no finding and no Faults: none');
  });
});

test('[R174-07] a quote that is not in its file makes the report unusable', () => {
  const cardQuote = 'A refund over 100 needs a manager.';
  withRepo({ spec: { 40: 'A refund over 100 needs a manager.' } }, (repo, report) => {
    const specFault = `Fault: S05 Decisions - card: "${cardQuote}" - spec: R3 line 40 "Refunds are free." - the rule is missing`;
    assertUnusable(
      run(repo, report('a.txt', ['Checked: S05', specFault]), ['S05']),
      `quote not in ${SPEC}: "Refunds are free."`,
    );
    const cardFault = `Fault: S05 Decisions - card: "Ship it." - spec: R3 line 40 "${cardQuote}" - the card is wrong`;
    assertUnusable(run(repo, report('b.txt', ['Checked: S05', cardFault]), ['S05']), 'quote not in S05: "Ship it."');
    const fileFault = `Fault: S05 Decisions - card: "${cardQuote}" - file: docs/gone.md:3 "Old rule." - the file is gone`;
    assertUnusable(
      run(repo, report('c.txt', ['Checked: S05', fileFault]), ['S05']),
      'quote not in docs/gone.md: "Old rule."',
    );
  });
});

test('[R174-08] a Fault: line that cannot be read is unusable and printed whole', () => {
  withRepo({ spec: { 40: 'A refund over 100 needs a manager.' } }, (repo, report) => {
    const lines = [
      'Fault: S05 Decisions - card: "A refund over 100 needs a manager." - spec: R3 line 40 "" - the quote is empty',
      'Fault: S05 Tier - card: "A refund over 100 needs a manager." - spec: R3 line 40 "A refund over 100 needs a manager." - wrong field',
    ];
    lines.forEach((line, i) => {
      const res = run(repo, report(`r${i}.txt`, ['Checked: S05', line]), ['S05']);
      assert.ok(res.stdout.startsWith(`${BAD}cannot read `), `stdout was: ${JSON.stringify(res.stdout)}`);
      assert.ok(res.stdout.includes(line), `stdout was: ${JSON.stringify(res.stdout)}`);
      assert.equal(res.status, 1);
    });
  });
});

test('[R174-09] a spec quote that holds quotes and a dash is printed unchanged', () => {
  const fault =
    'Fault: S01 Decisions - card: "Print "total" once." - spec: R2 line 12 "Print "total" - then stop." - the card never stops';
  withRepo({ spec: { 12: 'Print "total" - then stop.' } }, (repo, report) => {
    const res = run(repo, report('r.txt', ['Checked: S01', fault]), ['S01']);
    assert.ok(res.stdout.split('\n').includes(fault), `stdout was: ${JSON.stringify(res.stdout)}`);
    assert.equal(res.status, 0);
  });
});

test('[R174-10] missing phase file, missing report file, and a short command are refused', () => {
  withRepo({ phase: false }, (repo, report) => {
    const file = report('r.txt', ['Checked: S01', 'Faults: none']);
    const res = run(repo, file, ['S01']);
    assert.equal(res.stdout, 'card-review: no phase file .workflow/plans/calc/phase-02.md\n');
    assert.equal(res.status, 3);
  });
  withRepo({}, (repo, _report, reports) => {
    const missing = join(reports, 'absent.txt');
    const res = run(repo, missing, ['S01']);
    assert.equal(res.stdout, `card-review: no report file ${missing}\n`);
    assert.equal(res.status, 3);
    const short = repo.run(SCRIPT, ['report', 'calc']);
    assert.equal(short.status, 2);
    assert.equal(short.stdout, '');
    assert.ok(short.stderr.includes(USAGE), `stderr was: ${JSON.stringify(short.stderr)}`);
  });
});

test('[R175-01] a contradiction prints the corrected line numbers', () => {
  const line = (n) =>
    `Contradiction: S02 - spec: line ${n} "An empty cart totals 0." - spec: line 88 "An empty cart is rejected as empty-cart." - an empty cart cannot do both`;
  withRepo(
    { spec: { 30: 'An empty cart totals 0.', 88: 'An empty cart is rejected as empty-cart.' } },
    (repo, report) => {
      const res = run(repo, report('r.txt', ['Checked: S02', line(29)]), ['S02']);
      assert.ok(res.stdout.includes('spec: line 30'), `stdout was: ${JSON.stringify(res.stdout)}`);
      assert.ok(res.stdout.includes('spec: line 88'), `stdout was: ${JSON.stringify(res.stdout)}`);
      assert.ok(res.stdout.split('\n').includes(line(30)), `stdout was: ${JSON.stringify(res.stdout)}`);
      assert.equal(res.status, 0);
    },
  );
});

test('[R176-01] --recheck prefixes the result for one Card and refuses two', () => {
  const fault =
    'Fault: S04 Decisions - card: "Round each line first." - spec: R3 line 40 "Round the total once." - the order differs';
  withRepo({ spec: { 40: 'Round the total once.' } }, (repo, report) => {
    const withFault = run(repo, report('a.txt', ['Checked: S04', fault]), ['S04'], ['--recheck']);
    assert.ok(
      withFault.stdout.split('\n').includes(`Recheck: S04 - ${fault}`),
      `stdout was: ${JSON.stringify(withFault.stdout)}`,
    );
    assert.equal(withFault.status, 0);
    const none = run(repo, report('b.txt', ['Checked: S04', 'Faults: none']), ['S04'], ['--recheck']);
    assert.ok(none.stdout.split('\n').includes('Recheck: S04 - no fault'), `stdout was: ${JSON.stringify(none.stdout)}`);
    assert.equal(none.status, 0);
    const two = run(repo, report('c.txt', ['Checked: S03, S04', 'Faults: none']), ['S03', 'S04'], ['--recheck']);
    assert.equal(two.status, 2);
    assert.equal(two.stdout, '');
    assert.ok(two.stderr.includes(USAGE), `stderr was: ${JSON.stringify(two.stderr)}`);
  });
});
