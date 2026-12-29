import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const BLAST_RADIUS = 'core/skills/retire-product/scripts/blast-radius.mjs';
const RETIRE_APPLY = 'core/skills/retire-product/scripts/retire-apply.mjs';
const MAP = '.workflow/product-map.json';
const RETIRE_BRANCH = 'workflow/retire-ledger';
const NOT_VALID = 'Product Map not valid - ';
const REMOVED_ROW = `- ${MAP}: ledger removed`;

const BASE_MAP = {
  calc: ['src/', 'src/shared/a.mjs'],
  ledger: ['src/ledger/', 'src/shared/a.mjs'],
  tax: ['src/tax/'],
};

const PRODUCTS = [
  { slug: 'calc', req: 1, title: 'Totals are printed', source: 'src/total.mjs' },
  { slug: 'ledger', req: 2, title: 'Entries are stored', source: 'src/ledger/run.mjs' },
  { slug: 'tax', req: 3, title: 'Rates are applied', source: 'src/tax/rate.mjs' },
];

function git(repo, ...args) {
  const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
  if (res.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout.trim();
}

const mapText = (products) => `${JSON.stringify({ products }, null, 2)}\n`;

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

// A clean `main` with one spec, reconciled Plan, suite, and source file per Product, and `map` when given.
function setupRepo({ slugs = ['calc', 'ledger', 'tax'], map = BASE_MAP } = {}) {
  const repo = tempRepo();
  git(repo, 'config', 'user.name', 't');
  git(repo, 'config', 'user.email', 't@t');

  const products = PRODUCTS.filter((p) => slugs.includes(p.slug));
  repo.write('.workflow/language.md', '# Language\n\n## Terms\n- `Product` - unit\n');
  repo.write('src/shared/a.mjs', 'export const shared = 1;\n');
  for (const product of products) {
    const { slug, req, source } = product;
    repo.write(`.workflow/specs/${slug}-spec.md`, specText(product));
    repo.write(source, 'export const value = 1;\n');
    repo.write(`tests/${slug}/a.test.mjs`, `import { test } from 'node:test';\n\ntest('[R${req}-01] ok', () => {});\n`);
  }
  if (map) repo.write(MAP, mapText(map));
  const sha = repo.commit('chore: init products');

  for (const { slug, req } of products) repo.write(`.workflow/plans/${slug}/plan.md`, planText(slug, req, sha));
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

function runPlan(repo, ...args) {
  const res = repo.run(BLAST_RADIUS, ['plan', ...args]);
  assert.equal(res.status, 0, transcript(res));
  return res;
}

// The rows of one plan group, from its heading to the next blank line.
function rowsUnder(out, heading) {
  const all = out.split(/\r?\n/);
  const start = all.indexOf(heading);
  assert.notEqual(start, -1, `expected ${heading} in:\n${out}`);
  const rest = all.slice(start + 1);
  const end = rest.indexOf('');
  return end === -1 ? rest : rest.slice(0, end);
}

const rowsNamingMap = (rows) => rows.filter((row) => row.includes('product-map.json'));

// The map of a ref as data; the raw text when it is no JSON, so a broken map fails the comparison.
function mapAt(repo, ref) {
  const text = git(repo, 'show', `${ref}:${MAP}`);
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function applyLedger(repo, args, subject) {
  const res = repo.run(RETIRE_APPLY, ['apply', 'ledger', ...args]);
  assert.equal(res.status, 0, transcript(res));
  assert.equal(git(repo, 'log', '--format=%s', `main..${RETIRE_BRANCH}`), subject);
}

test('[R141-38] a fold shows the Product Map as one Keep row and no leftover row', () => {
  withRepo({}, (repo) => {
    const res = runPlan(repo, 'ledger', 'into', 'calc,', 'tax');

    const keep = rowsUnder(res.stdout, 'Keep:');
    assert.deepEqual(rowsNamingMap(keep), [`- ${MAP}: ledger -> calc, tax`], res.stdout);
    assert.deepEqual(rowsNamingMap(rowsUnder(res.stdout, 'Leftover references:')), [], res.stdout);
  });
});

test('[R141-39] a retirement shows the map as removed; keep changes nothing and drop is a usage error', () => {
  withRepo({}, (repo) => {
    const res = runPlan(repo, 'ledger');
    assert.deepEqual(rowsNamingMap(rowsUnder(res.stdout, 'Keep:')), [REMOVED_ROW], res.stdout);

    const kept = runPlan(repo, 'ledger', '--override', `${MAP} -> keep`);
    assert.equal(kept.stdout, res.stdout);

    const dropped = repo.run(BLAST_RADIUS, ['plan', 'ledger', '--override', `${MAP} -> drop`]);
    assert.equal(dropped.status, 2, transcript(dropped));
    assert.ok(dropped.stderr.startsWith('Usage: /retire-product'), transcript(dropped));
  });
});

test('[R141-40] a map that one Product remains for gets the removed row without an outgoing key', () => {
  withRepo({ slugs: ['calc', 'ledger'], map: { calc: ['src/'] } }, (repo) => {
    const res = runPlan(repo, 'ledger');

    assert.deepEqual(rowsNamingMap(rowsUnder(res.stdout, 'Keep:')), [REMOVED_ROW], res.stdout);
  });
});

test('[R141-41] no plan row names a map without the outgoing key, and no map leaves the plan as it was', () => {
  const map = { calc: ['src/', 'src/ledger/', 'src/shared/a.mjs'], tax: ['src/tax/'] };
  withRepo({ map }, (repo) => {
    const res = runPlan(repo, 'ledger');

    assert.deepEqual(rowsNamingMap(res.stdout.split(/\r?\n/)), [], res.stdout);
  });

  withRepo({ map: null }, (repo) => {
    const res = runPlan(repo, 'ledger');

    const expected = [
      'Retire ledger (no resting target)',
      `Working Branch: ${RETIRE_BRANCH}`,
      '',
      'Move:',
      '- none',
      '',
      'Keep:',
      '- none',
      '',
      'Drop:',
      '- .workflow/specs/ledger-spec.md',
      '- .workflow/plans/ledger/ (1 file)',
      '- R2 - Entries are stored',
      '- tests/ledger',
      '',
      'Untested after fold:',
      '- none',
      '',
      'Unfinished work:',
      '- none',
      '',
      'Leftover references:',
      '- none',
      '',
    ].join('\n');
    assert.equal(res.stdout, expected);
  });
});

test('[R141-42] a map that is not valid stops the plan and the apply before any branch', () => {
  const map = { ...BASE_MAP, calc: [...BASE_MAP.calc, '../other/'] };
  const commands = [
    [BLAST_RADIUS, 'plan'],
    [RETIRE_APPLY, 'apply'],
  ];
  for (const [script, verb] of commands) {
    withRepo({ map }, (repo) => {
      const res = repo.run(script, [verb, 'ledger', 'into', 'calc']);

      assert.equal(res.status, 3, `${verb}\n${transcript(res)}`);
      assert.ok(
        res.stdout.split(/\r?\n/).some((line) => line.startsWith(NOT_VALID)),
        `${verb}\n${transcript(res)}`,
      );
      assert.equal(git(repo, 'branch', '--list', RETIRE_BRANCH), '', verb);
      assert.equal(readFileSync(join(repo.dir, MAP), 'utf8'), mapText(map), verb);
    });
  }
});

test('[R142-28] a fold gives each outgoing path to every target once in the retire commit', () => {
  withRepo({}, (repo) => {
    applyLedger(repo, ['into', 'calc,', 'tax'], 'refactor: fold ledger into calc, tax');

    assert.deepEqual(mapAt(repo, RETIRE_BRANCH), {
      products: {
        calc: ['src/', 'src/ledger/', 'src/shared/a.mjs'],
        tax: ['src/ledger/', 'src/shared/a.mjs', 'src/tax/'],
      },
    });
  });
});

test('[R142-29] a retirement removes the outgoing key and leaves the other entries', () => {
  withRepo({}, (repo) => {
    applyLedger(repo, [], 'refactor: retire ledger');

    assert.deepEqual(mapAt(repo, RETIRE_BRANCH), {
      products: { calc: BASE_MAP.calc, tax: BASE_MAP.tax },
    });
  });
});

test('[R142-30] a retirement that leaves one Product deletes the map in the retire commit', () => {
  const map = { calc: ['src/'], ledger: ['src/ledger/'] };
  withRepo({ slugs: ['calc', 'ledger'], map }, (repo) => {
    applyLedger(repo, [], 'refactor: retire ledger');

    const changes = git(repo, 'diff', '--name-status', '--no-renames', 'main', RETIRE_BRANCH).split(/\r?\n/);
    assert.ok(changes.includes(`D\t${MAP}`), changes.join('\n'));
    assert.equal(existsSync(join(repo.dir, MAP)), false);
    assert.equal(git(repo, 'status', '--porcelain'), '');
  });
});
