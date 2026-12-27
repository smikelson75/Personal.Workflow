// Acceptance tests for P37 S03: every run is the full suite, and each sibling Product's paths run as a part of their own.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { gateRepo, id, planText } from '../../support/gate-repo.mjs';

const CALC = 'tests/calc/sum.test.mjs';
const UNIT = 'tests/unit/parser.test.mjs';
const LEDGER = 'tests/ledger/total.test.mjs';

const CALC_TITLE = `[${id('R3', '01')}] sum adds`;
const UNIT_TITLE = 'parser reads a row';
const LEDGER_TITLE = `[${id('R2', '01')}] ledger total`;

// The titles with a result line in each `.tap` file of the results folder, by file name.
function partTitles(gate) {
  const folder = gate.results();
  const names = readdirSync(folder).filter((name) => name.endsWith('.tap')).sort();
  return Object.fromEntries(
    names.map((name) => {
      const text = readFileSync(join(folder, name), 'utf8').replaceAll('\\', '');
      return [name, [...text.matchAll(/^\s*(?:not )?ok \d+ - (.*?)\r?$/gm)].map((match) => match[1]).sort()];
    }),
  );
}

// Two runs with a fix commit between them: each is a full run that runs every file once, split into `parts`.
function twoFullRuns(gate, files, parts) {
  const wanted = Object.fromEntries(Object.entries(parts).map(([name, titles]) => [name, [...titles].sort()]));
  for (const pass of ['first', 'second']) {
    const res = gate.run('run', 'calc', 'P04');
    assert.equal(res.lines[0], 'Gate suites: full', `${pass}: ${res.stdout}`);
    assert.equal(res.status, 0, `${pass}: ${res.stdout}`);
    assert.deepEqual(gate.ran(), files, pass);
    assert.deepEqual(partTitles(gate), wanted, pass);
    gate.write('fix.txt', `${pass}\n`);
    gate.commit('fix(calc): quote parser path');
  }
}

test('[R170-07] two sibling Plans each run as a part of their own on every run', () => {
  const suite = 'node --test "tests/calc/*.test.mjs" "tests/unit/*.test.mjs" "tests/ledger/*.test.mjs" "tests/audit/*.test.mjs"';
  const gate = gateRepo({ products: { ledger: 'tests/ledger', audit: 'tests/audit' }, suite });
  try {
    twoFullRuns(gate, ['tests/audit/total.test.mjs', CALC, LEDGER, UNIT], {
      'audit-1.tap': [`[${id('R2', '01')}] audit total`],
      'ledger-1.tap': [LEDGER_TITLE],
      'own-1.tap': [CALC_TITLE, UNIT_TITLE],
    });
  } finally {
    gate.cleanup();
  }
});

test('[R170-13] a path no Plan names and a path both Plans name run in the active part', () => {
  const suite =
    'node --test "tests/calc/*.test.mjs" "tests/unit/*.test.mjs" "tests/ledger/*.test.mjs" "tests/shared/*.test.mjs" "tests/both/*.test.mjs"';
  const gate = gateRepo({ suite });
  try {
    gate.write('.workflow/plans/calc/plan.md', planText({ oracle: 'tests/calc`, `tests/both' }));
    gate.write('.workflow/plans/ledger/plan.md', planText({ oracle: 'tests/ledger`, `tests/both', phases: [['P01', 'completed']], next: 'done' }));
    gate.tests('tests/shared/a.test.mjs', [{ title: 'shared a' }]);
    gate.tests('tests/both/b.test.mjs', [{ title: 'both b' }]);
    gate.commit('docs(calc): add shared and both');
    twoFullRuns(gate, ['tests/both/b.test.mjs', CALC, LEDGER, 'tests/shared/a.test.mjs', UNIT], {
      'ledger-1.tap': [LEDGER_TITLE],
      'own-1.tap': [CALC_TITLE, UNIT_TITLE, 'shared a', 'both b'],
    });
  } finally {
    gate.cleanup();
  }
});

test('[R170-14] a recursive glob is split and runs every file once on every run', () => {
  const gate = gateRepo({ suite: 'node --test "tests/**/*.test.mjs"' });
  try {
    twoFullRuns(gate, [CALC, LEDGER, UNIT], {
      'ledger-1.tap': [LEDGER_TITLE],
      'own-1.tap': [CALC_TITLE, UNIT_TITLE],
    });
  } finally {
    gate.cleanup();
  }
});
