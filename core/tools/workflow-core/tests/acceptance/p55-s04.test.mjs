import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { posix } from 'node:path';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const RETIRE_APPLY = 'core/skills/retire-product/scripts/retire-apply.mjs';
const SLOW_TESTS = 'core/skills/work-planner/scripts/slow-tests.mjs';
const LIST = '.workflow/slow-tests.json';
const MAP = '.workflow/product-map.json';
const RETIRE_BRANCH = 'workflow/retire-ledger';
const OUTGOING_UNIT = 'tests/ledger/unit/c.test.mjs';
const FOLDED_UNIT = 'tests/calc/unit/ledger-c.test.mjs';

const PRODUCTS = [
  { slug: 'calc', req: 1, title: 'Totals are printed', source: 'src/total.mjs' },
  { slug: 'ledger', req: 2, title: 'Entries are stored', source: 'src/ledger/run.mjs', quality: 'Q-ledger-fast' },
];

const waiting = (path, seconds) => ({ path, state: 'waiting', seconds });
const CALC_A = waiting('tests/calc/a.test.mjs', 4.5);
const LEDGER_A = waiting('tests/ledger/a.test.mjs', 7.2);
const LEDGER_B = waiting('tests/ledger/b.test.mjs', 3.1);
const MOVED = { path: 'tests/ledger/c.test.mjs', state: 'moved', seconds: 6.4, to: [OUTGOING_UNIT] };

// The only ID of the outgoing unit suite is a quality scenario ID. This is fixture text, not the title of a case.
const Q_ONLY_TITLE = '[Q-ledger-fast] ok';
const suiteText = (title) => `import { test } from 'node:test';\n\ntest('${title}', () => {});\n`;

function git(repo, ...args) {
  const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
  if (res.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout.trim();
}

function specText({ slug, req, title, source, quality }) {
  const thresholds = quality ? ['## Quality Thresholds', `- ${quality}: R${req} answers within 1 second.`, ''] : [];
  return [
    `# Behavior Spec - ${slug}`,
    '',
    '## Requirements',
    `### R${req} - ${title}`,
    '- Rules:',
    `  - \`${source}\` holds the behavior.`,
    '',
    ...thresholds,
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

// A clean `main` as in the fold of a moved locked unit suite: `files` adds to or replaces the tracked suites.
function setupRepo(files) {
  const repo = tempRepo();
  git(repo, 'config', 'user.name', 't');
  git(repo, 'config', 'user.email', 't@t');

  repo.write('.workflow/language.md', '# Language\n\n## Terms\n- `Product` - unit\n');
  for (const product of PRODUCTS) {
    const { slug, req, source } = product;
    repo.write(`.workflow/specs/${slug}-spec.md`, specText(product));
    repo.write(source, 'export const value = 1;\n');
    repo.write(`tests/${slug}/a.test.mjs`, suiteText(`[R${req}-01] ok`));
  }
  const suites = {
    'tests/ledger/b.test.mjs': suiteText('[R2-02] ok'),
    'tests/ledger/c.test.mjs': suiteText('[R2-03] ok'),
    ...files,
  };
  for (const [path, text] of Object.entries(suites)) repo.write(path, text);
  const map = { products: { calc: ['src/'], ledger: ['src/ledger/'] } };
  repo.write(MAP, `${JSON.stringify(map, null, 2)}\n`);
  const sha = repo.commit('chore: init products');

  for (const { slug, req } of PRODUCTS) repo.write(`.workflow/plans/${slug}/plan.md`, planText(slug, req, sha));
  repo.write(LIST, `${JSON.stringify({ tests: [CALC_A, LEDGER_A, LEDGER_B, MOVED] }, null, 2)}\n`);
  repo.commit('chore: init plans');
  return repo;
}

function withRepo(files, run) {
  const repo = setupRepo(files);
  try {
    run(repo);
  } finally {
    repo.cleanup();
  }
}

const transcript = (res) => `status: ${res.status}\nstdout: ${res.stdout}\nstderr: ${res.stderr}`;

function applyFold(repo, ...args) {
  const res = repo.run(RETIRE_APPLY, ['apply', 'ledger', 'into', 'calc', ...args]);
  assert.equal(res.status, 0, transcript(res));
}

// The unit suite stands in `unit/` of the target, the committed `to` names it, and the list is valid.
// `dir` is the folder of the target that takes the moved acceptance suites.
function assertUnitSuiteKept(repo, dir) {
  const files = git(repo, 'ls-tree', '-r', '--name-only', RETIRE_BRANCH, '--', 'tests').split(/\r?\n/);
  assert.ok(files.includes(FOLDED_UNIT), files.join('\n'));

  assert.deepEqual(JSON.parse(git(repo, 'show', `${RETIRE_BRANCH}:${LIST}`)), {
    tests: [
      CALC_A,
      { ...LEDGER_A, path: `${dir}/ledger-a.test.mjs` },
      { ...LEDGER_B, path: `${dir}/ledger-b.test.mjs` },
      { ...MOVED, path: `${dir}/ledger-c.test.mjs`, to: [FOLDED_UNIT] },
    ],
  });

  const res = repo.run(SLOW_TESTS, ['list']);
  assert.equal(res.status, 0, transcript(res));
}

test('[R142-35] a folder override keeps a unit suite without a requirement scenario ID in unit/', () => {
  withRepo({ [OUTGOING_UNIT]: suiteText(Q_ONLY_TITLE) }, (repo) => {
    applyFold(repo, '--override', 'tests/ledger -> move calc');

    assertUnitSuiteKept(repo, 'tests/calc');
  });
});

test('[R142-36] an imported unit suite without a requirement scenario ID moves to unit/ of the target', () => {
  const files = {
    [OUTGOING_UNIT]: suiteText(Q_ONLY_TITLE),
    'tests/ledger/c.test.mjs': `import './unit/c.test.mjs';\n${suiteText('[R2-03] ok')}`,
    'tests/calc/acceptance/d.test.mjs': suiteText('[R1-02] ok'),
  };
  withRepo(files, (repo) => {
    applyFold(repo);

    assertUnitSuiteKept(repo, 'tests/calc/acceptance');
    const moved = 'tests/calc/acceptance/ledger-c.test.mjs';
    const text = git(repo, 'show', `${RETIRE_BRANCH}:${moved}`);
    const imported = /^import '(\.[^']+)';/m.exec(text)?.[1] ?? '';
    assert.equal(posix.join(posix.dirname(moved), imported), FOLDED_UNIT, text);
  });
});

test('[R142-37] a file override keeps a unit suite without any scenario ID in unit/', () => {
  withRepo({ [OUTGOING_UNIT]: suiteText('adds') }, (repo) => {
    applyFold(repo, '--override', `${OUTGOING_UNIT} -> move calc`);

    assertUnitSuiteKept(repo, 'tests/calc');
  });
});
