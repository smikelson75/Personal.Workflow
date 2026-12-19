import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { gateRepo, id, SUITE } from '../../support/gate-repo.mjs';

const LEDGER_TOTAL = 'tests/ledger/total.test.mjs';
const AUDIT_TOTAL = 'tests/audit/total.test.mjs';
const LEDGER_TITLE = `[${id('R2', '01')}] ledger total`;
const TWO_SIBLINGS_SUITE = `${SUITE} "tests/audit/*.test.mjs"`;

// A fix commit changes a file outside `.workflow/`.
function fixCommit(g, subject, file) {
  g.write(`src/${file}.txt`, `${subject}\n`);
  return g.commit(subject);
}

function breakLedger(g, subject, file) {
  g.tests(LEDGER_TOTAL, [{ title: LEDGER_TITLE, fail: true }]);
  g.write(`src/${file}.txt`, `${subject}\n`);
  return g.commit(subject);
}

// A full pass, then one fix commit and a reduced pass. Clears the list of files run.
function fullThenReduced(g, subject = 'fix(calc): quote parser path', file = 'one') {
  g.run('run', 'calc', 'P04');
  const sha = fixCommit(g, subject, file);
  g.run('run', 'calc', 'P04');
  g.ran();
  return sha;
}

test('[R170-15] deferred runs only the sibling suites once after a reduced pass', () => {
  const g = gateRepo();
  try {
    fullThenReduced(g);
    const res = g.run('deferred', 'calc', 'P04');
    assert.equal(res.status, 0);
    assert.deepEqual(g.ran(), [LEDGER_TOTAL]);
    assert.ok(res.lines.includes('Deferred suites: pass - ledger'), res.stdout);
  } finally {
    g.cleanup();
  }
});

test('[R170-16] deferred runs nothing when the last pass was full or no sibling suite exists', () => {
  const full = gateRepo();
  try {
    full.run('run', 'calc', 'P04');
    full.ran();
    const res = full.run('deferred', 'calc', 'P04');
    assert.equal(res.status, 0);
    assert.deepEqual(full.ran(), []);
    assert.ok(res.lines.includes('No deferred suite run is due.'), res.stdout);
  } finally {
    full.cleanup();
  }

  const alone = gateRepo({ products: {}, suite: 'node --test "tests/calc/*.test.mjs" "tests/unit/*.test.mjs"' });
  try {
    alone.run('run', 'calc', 'P04');
    fixCommit(alone, 'fix(calc): quote parser path', 'one');
    alone.run('run', 'calc', 'P04');
    alone.ran();
    const res = alone.run('deferred', 'calc', 'P04');
    assert.equal(res.status, 0);
    assert.deepEqual(alone.ran(), []);
    assert.ok(res.lines.includes('No deferred suite run is due.'), res.stdout);
  } finally {
    alone.cleanup();
  }
});

test('[R170-17] a broken sibling suite fails the deferred run and names only that Product', () => {
  const g = gateRepo({ products: { audit: 'tests/audit', ledger: 'tests/ledger' }, suite: TWO_SIBLINGS_SUITE });
  try {
    g.run('run', 'calc', 'P04');
    breakLedger(g, 'fix(calc): tighten total', 'one');
    g.run('run', 'calc', 'P04');
    g.ran();
    const res = g.run('deferred', 'calc', 'P04');
    assert.equal(res.status, 1);
    assert.deepEqual(g.ran(), [AUDIT_TOTAL, LEDGER_TOTAL]);
    const fail = res.lines.indexOf('Deferred suites: fail - ledger');
    assert.notEqual(fail, -1, res.stdout);
    assert.ok(res.lines.indexOf(`- ${LEDGER_TITLE}`) > fail, res.stdout);
    assert.ok(!res.lines.some((line) => /^Deferred suites: fail - .*audit/.test(line)), res.stdout);
  } finally {
    g.cleanup();
  }
});

test('[R170-18] a failed deferred run is not repeated on unchanged code', () => {
  const g = gateRepo();
  try {
    g.run('run', 'calc', 'P04');
    breakLedger(g, 'fix(calc): tighten total', 'one');
    g.run('run', 'calc', 'P04');
    const first = g.run('deferred', 'calc', 'P04');
    assert.equal(first.status, 1);
    g.ran();
    g.write('.workflow/notes.md', 'only docs changed\n');
    g.commit('docs(calc): note the failure');
    const again = g.run('deferred', 'calc', 'P04');
    assert.deepEqual(g.ran(), []);
    assert.equal(again.status, 1);
    assert.ok(first.lines.length > 0);
    assert.deepEqual(again.lines, first.lines);
  } finally {
    g.cleanup();
  }
});

test('[R170-19] a second failed deferred run stalls with exit 5', () => {
  const g = gateRepo();
  try {
    g.run('run', 'calc', 'P04');
    breakLedger(g, 'fix(calc): tighten total', 'one');
    g.run('run', 'calc', 'P04');
    const first = g.run('deferred', 'calc', 'P04');
    assert.equal(first.status, 1);
    fixCommit(g, 'fix(calc): second attempt', 'two');
    g.run('run', 'calc', 'P04');
    g.ran();
    const res = g.run('deferred', 'calc', 'P04', '--second');
    assert.equal(res.status, 5);
    assert.equal(res.lines.at(-1), 'Stall: deferred suites failed twice - ledger');
  } finally {
    g.cleanup();
  }
});

test('[R170-20] deferred runs the sibling suites once when the state file is gone', () => {
  const g = gateRepo();
  try {
    fullThenReduced(g);
    rmSync(join(g.results(), 'state.json'), { force: true });
    const res = g.run('deferred', 'calc', 'P04');
    assert.deepEqual(g.ran(), [LEDGER_TOTAL]);
    assert.equal(res.status, 0);
    assert.ok(res.lines.includes('Deferred suites: pass - ledger'), res.stdout);
  } finally {
    g.cleanup();
  }
});

test('[R170-21] deferred excludes a Known Failure owned by a later Phase', () => {
  const g = gateRepo({ known: [['legacy import keeps BOM', 'P06']] });
  try {
    g.tests('tests/ledger/legacy.test.mjs', [{ title: 'legacy import keeps BOM', fail: true }]);
    g.commit('docs(calc): add legacy test');
    fullThenReduced(g);
    const res = g.run('deferred', 'calc', 'P04');
    assert.equal(res.status, 0, res.stdout);
    assert.ok(res.lines.includes('Deferred suites: pass - ledger'), res.stdout);
    assert.ok(!res.stdout.includes('legacy import keeps BOM'), res.stdout);
  } finally {
    g.cleanup();
  }
});

test('[R151-07] a failed deferred run names every fix commit of the Phase, oldest first', () => {
  const g = gateRepo();
  try {
    g.run('run', 'calc', 'P04');
    const first = fixCommit(g, 'fix(calc): quote parser path', 'one');
    g.run('run', 'calc', 'P04');
    g.write('.workflow/plans/calc/review.md', 'round 2\n');
    g.commit('docs(calc): plan P04 review round 2');
    const second = breakLedger(g, 'fix(calc): guard empty total', 'two');
    g.run('run', 'calc', 'P04');
    const res = g.run('deferred', 'calc', 'P04');
    assert.equal(res.status, 1);
    const wanted = [
      `Fix commit: ${first.slice(0, 7)} fix(calc): quote parser path`,
      `Fix commit: ${second.slice(0, 7)} fix(calc): guard empty total`,
    ];
    assert.deepEqual(
      res.lines.filter((line) => line.startsWith('Fix commit:')),
      wanted,
    );
    const fail = res.lines.indexOf('Deferred suites: fail - ledger');
    assert.notEqual(fail, -1, res.stdout);
    assert.ok(res.lines.indexOf(wanted[0]) > fail, res.stdout);
    assert.ok(res.lines.findIndex((line) => line.startsWith('Suite results: ')) > res.lines.indexOf(wanted[1]), res.stdout);
  } finally {
    g.cleanup();
  }
});

test('[R151-08] the next failed deferred run names only the fix commits since the last one', () => {
  const g = gateRepo();
  try {
    g.run('run', 'calc', 'P04');
    breakLedger(g, 'fix(calc): quote parser path', 'one');
    g.run('run', 'calc', 'P04');
    const failed = g.run('deferred', 'calc', 'P04');
    assert.equal(failed.status, 1);
    const later = fixCommit(g, 'fix(calc): round totals', 'two');
    g.run('run', 'calc', 'P04');
    const res = g.run('deferred', 'calc', 'P04');
    assert.equal(res.status, 1);
    assert.deepEqual(
      res.lines.filter((line) => line.startsWith('Fix commit:')),
      [`Fix commit: ${later.slice(0, 7)} fix(calc): round totals`],
    );
  } finally {
    g.cleanup();
  }
});
