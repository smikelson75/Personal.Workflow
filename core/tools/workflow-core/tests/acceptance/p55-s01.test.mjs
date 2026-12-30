import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const SCRIPT = 'core/skills/work-planner/scripts/slow-tests.mjs';
const LIST = '.workflow/slow-tests.json';

const BASE = [
  { path: 'tests/calc/a.test.mjs', state: 'waiting', seconds: 4.5 },
  { path: 'tests/calc/b.test.mjs', state: 'waiting', seconds: 12 },
  { path: 'tests/calc/c.test.mjs', state: 'stays', seconds: 3.2, reason: 'connection between two commands' },
  { path: 'tests/calc/d.test.mjs', state: 'moved', seconds: 7.1, to: ['tests/calc/unit/d.test.mjs'] },
  { path: 'tests/ledger/a.test.mjs', state: 'waiting', seconds: 5 },
];

const specText = (slug) => `# Behavior Spec - ${slug}

## Requirements

### R1 - ${slug} totals
- Rules:
  - It prints the total.
`;

const planText = (slug) => `# Plan - ${slug}

- Spec: [${slug}-spec.md](../../specs/${slug}-spec.md)
- Lane: standard
- Next: plan P01
- Oracle: \`tests/${slug}\`

## Phases

| # | Phase | Status | Covers | Detail |
|---|-------|--------|--------|--------|
`;

const listText = (tests) => `${JSON.stringify({ tests }, null, 2)}\n`;

const testText = (name, source) => `import { test } from 'node:test';

const SOURCE = '${source}';

test('${name}', () => SOURCE);
`;

// The base repository: Plans `calc` and `ledger`, the listed test files, and the list; `list` is null for no list file.
function withRepo({ list = listText(BASE) }, body) {
  const repo = tempRepo();
  try {
    for (const slug of ['calc', 'ledger']) {
      repo.write(`.workflow/specs/${slug}-spec.md`, specText(slug));
      repo.write(`.workflow/plans/${slug}/plan.md`, planText(slug));
    }
    repo.write('src/total.mjs', 'export const total = 1;\n');
    repo.write('src/other.mjs', 'export const other = 1;\n');
    repo.write('tests/calc/a.test.mjs', testText('a', 'src/total.mjs'));
    repo.write('tests/calc/b.test.mjs', testText('b', 'src/other.mjs'));
    repo.write('tests/calc/c.test.mjs', testText('c', 'src/total.mjs'));
    repo.write('tests/calc/d.test.mjs', testText('d', 'src/other.mjs'));
    repo.write('tests/calc/unit/d.test.mjs', testText('d logic', 'src/other.mjs'));
    repo.write('tests/ledger/a.test.mjs', testText('ledger a', 'src/other.mjs'));
    if (list !== null) repo.write(LIST, list);
    repo.commit('fixture');
    body(repo);
  } finally {
    repo.cleanup();
  }
}

const run = (repo, ...args) => repo.run(SCRIPT, args);
const printed = (lines) => lines.map((line) => `${line}\n`).join('');

function expectRun(repo, args, status, lines) {
  const r = run(repo, ...args);
  assert.equal(r.stdout, printed(lines), `${args.join(' ')}: ${r.stderr}`);
  assert.equal(r.status, status, args.join(' '));
}

test('[R217-01] list without an option prints only the counts', () => {
  withRepo({}, (repo) => {
    expectRun(repo, ['list'], 0, ['Slow tests: 3 waiting, 1 moved, 1 stays']);
  });
});

test('[R217-02] list prints only the entries that its options select', () => {
  withRepo({}, (repo) => {
    expectRun(repo, ['list', '--product', 'calc', '--state', 'waiting', '--top', '1'], 0, [
      'tests/calc/b.test.mjs - waiting - 12.0s',
    ]);
    expectRun(repo, ['list', '--for', 'src/total.mjs'], 0, [
      'tests/calc/a.test.mjs - waiting - 4.5s',
      'tests/calc/c.test.mjs - stays - 3.2s - connection between two commands',
    ]);
    expectRun(repo, ['list', '--for', 'src/none.mjs'], 0, []);
  });
});

test('[R217-03] list without a list file says so and exits 3', () => {
  withRepo({ list: null }, (repo) => {
    expectRun(repo, ['list'], 3, ['No Slow Test List']);
    expectRun(repo, ['list', '--state', 'waiting'], 3, ['No Slow Test List']);
    assert.equal(existsSync(join(repo.dir, LIST)), false);
  });
});

test('[R217-04] list names the fault of a list that is not valid, exits 2, and keeps the file', () => {
  const [first, ...rest] = BASE;
  const list = listText([{ ...first, state: 'later' }, ...rest]);
  withRepo({ list }, (repo) => {
    expectRun(repo, ['list'], 2, ['Slow Test List not valid - "tests/calc/a.test.mjs" has the state "later"']);
    assert.equal(readFileSync(join(repo.dir, LIST), 'utf8'), list);
  });
});

test('[R217-05] a wrong option or verb gets the usage text, and an unknown Product gets its line', () => {
  withRepo({}, (repo) => {
    const wrong = [
      ['list', '--top', '0'],
      ['list', '--state', 'later'],
      ['list', '--state'],
      ['list', '--product', 'calc', '--product', 'ledger'],
      ['acme-verb'],
    ];
    for (const args of wrong) {
      const r = run(repo, ...args);
      assert.equal(r.stdout, '', args.join(' '));
      assert.ok(r.stderr.startsWith('usage: node slow-tests.mjs'), `${args.join(' ')}: ${r.stderr}`);
      assert.equal(r.status, 2, args.join(' '));
    }
    const r = run(repo, 'list', '--product', 'tax');
    assert.equal(r.stderr.replaceAll('\r\n', '\n'), 'slow-tests: no Plan tax\n');
    assert.equal(r.status, 2);
  });
});
