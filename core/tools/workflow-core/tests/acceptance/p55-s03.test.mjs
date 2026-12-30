import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const BLAST_RADIUS = 'core/skills/retire-product/scripts/blast-radius.mjs';
const RETIRE_APPLY = 'core/skills/retire-product/scripts/retire-apply.mjs';
const SLOW_TESTS = 'core/skills/work-planner/scripts/slow-tests.mjs';
const LIST = '.workflow/slow-tests.json';
const MAP = '.workflow/product-map.json';
const RETIRE_BRANCH = 'workflow/retire-ledger';
const SUBJECT = 'refactor: fold ledger into calc';
const MAP_ROW = `- ${MAP}: ledger -> calc`;
const LIST_ROW = `- ${LIST}: 2 entries`;

const PRODUCTS = [
  { slug: 'calc', req: 1, title: 'Totals are printed', source: 'src/total.mjs' },
  { slug: 'ledger', req: 2, title: 'Entries are stored', source: 'src/ledger/run.mjs' },
];

const waiting = (path, seconds) => ({ path, state: 'waiting', seconds });
const CALC_A = waiting('tests/calc/a.test.mjs', 4.5);
const LEDGER_A = waiting('tests/ledger/a.test.mjs', 7.2);
const LEDGER_B = waiting('tests/ledger/b.test.mjs', 3.1);
const BASE_LIST = [CALC_A, LEDGER_A, LEDGER_B];

const listText = (tests) => `${JSON.stringify({ tests }, null, 2)}\n`;

function git(repo, ...args) {
  const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
  if (res.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout.trim();
}

function specText({ slug, req, title, source }) {
  return [
    `# Behavior Spec - ${slug}`,
    '',
    '## Requirements',
    `### R${req} - ${title}`,
    '- Rules:',
    `  - \`${source}\` holds the behavior.`,
    '',
  ].join('\n');
}

function planText(slug, req, sha) {
  return [
    `# ${slug} plan`,
    '',
    `- Spec: [${slug}-spec.md](../../specs/${slug}-spec.md)`,
    '- Next: done',
    `- Oracle: \`tests/${slug}\``,
    `- Reconciled: \`${sha}\``,
    '',
    '## Phases',
    '| # | Phase | Status | Covers | Detail |',
    '|---|-------|--------|--------|--------|',
    `| P01 | Init | completed | R${req} | |`,
    '',
  ].join('\n');
}

const suiteText = (id) => `import { test } from 'node:test';\n\ntest('[${id}] ok', () => {});\n`;

// A clean `main` with one spec, reconciled Plan, suite, and source file per Product, the map, and the list.
function setupRepo({ list = listText(BASE_LIST), suites = {} } = {}) {
  const repo = tempRepo();
  git(repo, 'config', 'user.name', 't');
  git(repo, 'config', 'user.email', 't@t');

  repo.write('.workflow/language.md', '# Language\n\n## Terms\n- `Product` - unit\n');
  for (const product of PRODUCTS) {
    const { slug, req, source } = product;
    repo.write(`.workflow/specs/${slug}-spec.md`, specText(product));
    repo.write(source, 'export const value = 1;\n');
    repo.write(`tests/${slug}/a.test.mjs`, suiteText(`R${req}-01`));
  }
  repo.write('tests/ledger/b.test.mjs', suiteText('R2-02'));
  for (const [path, id] of Object.entries(suites)) repo.write(path, suiteText(id));
  const map = { products: { calc: ['src/'], ledger: ['src/ledger/'] } };
  repo.write(MAP, `${JSON.stringify(map, null, 2)}\n`);
  const sha = repo.commit('chore: init products');

  for (const { slug, req } of PRODUCTS) repo.write(`.workflow/plans/${slug}/plan.md`, planText(slug, req, sha));
  repo.write(LIST, list);
  repo.commit('chore: init plans');
  return repo;
}

function withRepo(options, run) {
  const repo = setupRepo(options);
  try {
    run(repo);
  } finally {
    repo.cleanup();
  }
}

const transcript = (res) => `status: ${res.status}\nstdout: ${res.stdout}\nstderr: ${res.stderr}`;

// The rows of one plan group, from its heading to the next blank line.
function rowsUnder(out, heading) {
  const all = out.split(/\r?\n/);
  const start = all.indexOf(heading);
  assert.notEqual(start, -1, `expected ${heading} in:\n${out}`);
  const rest = all.slice(start + 1);
  const end = rest.indexOf('');
  return end === -1 ? rest : rest.slice(0, end);
}

const rowsNamingList = (rows) => rows.filter((row) => row.includes('slow-tests.json'));

function foldPlan(repo) {
  const res = repo.run(BLAST_RADIUS, ['plan', 'ledger', 'into', 'calc']);
  assert.equal(res.status, 0, transcript(res));
  return res;
}

// The one list row stands under Keep, directly after the Product Map row, and no leftover row names the list.
function assertListRow(res) {
  const keep = rowsUnder(res.stdout, 'Keep:');
  assert.deepEqual(rowsNamingList(keep), [LIST_ROW], res.stdout);
  assert.notEqual(keep.indexOf(MAP_ROW), -1, res.stdout);
  assert.equal(keep[keep.indexOf(MAP_ROW) + 1], LIST_ROW, res.stdout);
  assert.deepEqual(rowsNamingList(res.stdout.split(/\r?\n/)), [LIST_ROW], res.stdout);
}

function applyFold(repo, ...args) {
  const res = repo.run(RETIRE_APPLY, ['apply', 'ledger', 'into', 'calc', ...args]);
  assert.equal(res.status, 0, transcript(res));
  assert.equal(git(repo, 'log', '--format=%s', `main..${RETIRE_BRANCH}`), SUBJECT);
  assert.equal(git(repo, 'status', '--porcelain'), '');
}

// The list of the retire commit as data; the raw text when it is no JSON, so a broken list fails the comparison.
function committedList(repo) {
  const text = git(repo, 'show', `${RETIRE_BRANCH}:${LIST}`);
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function assertCounts(repo, counts) {
  const res = repo.run(SLOW_TESTS, ['list']);
  assert.equal(res.status, 0, transcript(res));
  assert.equal(res.stdout.trim(), counts, transcript(res));
}

test('[R141-46] a fold shows one Keep row for a list that names an outgoing file and no leftover row', () => {
  withRepo({}, (repo) => {
    assertListRow(foldPlan(repo));
  });

  withRepo({ list: listText([CALC_A]) }, (repo) => {
    const res = foldPlan(repo);

    assert.deepEqual(rowsNamingList(res.stdout.split(/\r?\n/)), [], res.stdout);
  });

  // In code unit order the capital path stands first.
  const spelled = [waiting('Tests/Ledger/b.test.mjs', 3.1), CALC_A, LEDGER_A];
  withRepo({ list: listText(spelled) }, (repo) => {
    git(repo, 'config', 'core.ignorecase', 'true');

    assertListRow(foldPlan(repo));
  });
});

test('[R141-47] a list that is no JSON stops the plan before any branch', () => {
  const broken = '{ "tests": [\n';
  withRepo({ list: broken }, (repo) => {
    const res = repo.run(BLAST_RADIUS, ['plan', 'ledger']);

    assert.equal(res.status, 3, transcript(res));
    assert.equal(res.stdout.trim(), 'Slow Test List not valid - not valid JSON', transcript(res));
    assert.equal(git(repo, 'branch', '--list', RETIRE_BRANCH), '');
    assert.equal(readFileSync(join(repo.dir, LIST), 'utf8'), broken);
  });
});

test('[R142-31] an approved fold rewrites the path of a moved suite and removes the entry of a dropped one', () => {
  withRepo({}, (repo) => {
    applyFold(repo, '--override', 'tests/ledger/b.test.mjs -> drop');

    assert.deepEqual(committedList(repo), {
      tests: [CALC_A, { ...LEDGER_A, path: 'tests/calc/ledger-a.test.mjs' }],
    });
    assert.equal(existsSync(join(repo.dir, 'tests/calc/ledger-a.test.mjs')), true);
    assertCounts(repo, 'Slow tests: 2 waiting, 0 moved, 0 stays');
  });
});

test('[R142-34] a fold keeps a moved locked unit suite in unit/ and the moved entry names both new paths', () => {
  const moved = {
    path: 'tests/ledger/c.test.mjs',
    state: 'moved',
    seconds: 6.4,
    to: ['tests/ledger/unit/c.test.mjs'],
  };
  const suites = { 'tests/ledger/c.test.mjs': 'R2-03', 'tests/ledger/unit/c.test.mjs': 'R2-04' };
  withRepo({ list: listText([...BASE_LIST, moved]), suites }, (repo) => {
    applyFold(repo);

    const files = git(repo, 'ls-tree', '-r', '--name-only', RETIRE_BRANCH, '--', 'tests').split(/\r?\n/);
    assert.ok(files.includes('tests/calc/unit/ledger-c.test.mjs'), files.join('\n'));
    assert.ok(files.includes('tests/calc/ledger-c.test.mjs'), files.join('\n'));
    assert.deepEqual(committedList(repo), {
      tests: [
        CALC_A,
        { ...LEDGER_A, path: 'tests/calc/ledger-a.test.mjs' },
        { ...LEDGER_B, path: 'tests/calc/ledger-b.test.mjs' },
        { ...moved, path: 'tests/calc/ledger-c.test.mjs', to: ['tests/calc/unit/ledger-c.test.mjs'] },
      ],
    });
    assertCounts(repo, 'Slow tests: 3 waiting, 1 moved, 0 stays');
  });
});
