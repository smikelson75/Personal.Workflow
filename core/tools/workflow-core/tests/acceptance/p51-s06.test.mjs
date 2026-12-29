import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const BLAST_RADIUS = 'core/skills/retire-product/scripts/blast-radius.mjs';
const MAP = '.workflow/product-map.json';
const FOLD_ROW = `- ${MAP}: ledger -> calc`;

const KEYED_MAP = { calc: ['src/'], ledger: ['src/ledger/'] };

const PRODUCTS = [
  { slug: 'calc', req: 1, title: 'Totals are printed', source: 'src/total.mjs' },
  { slug: 'ledger', req: 2, title: 'Entries are stored', source: 'src/ledger/run.mjs' },
];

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

// A clean `main` with one spec, reconciled Plan, suite, and source file per Product, and the map.
function setupRepo(map) {
  const repo = tempRepo();
  git(repo, 'config', 'user.name', 't');
  git(repo, 'config', 'user.email', 't@t');

  repo.write('.workflow/language.md', '# Language\n\n## Terms\n- `Product` - unit\n');
  repo.write('src/shared/a.mjs', 'export const shared = 1;\n');
  for (const product of PRODUCTS) {
    const { slug, req, source } = product;
    repo.write(`.workflow/specs/${slug}-spec.md`, specText(product));
    repo.write(source, 'export const value = 1;\n');
    repo.write(`tests/${slug}/a.test.mjs`, `import { test } from 'node:test';\n\ntest('[R${req}-01] ok', () => {});\n`);
  }
  repo.write(MAP, `${JSON.stringify({ products: map }, null, 2)}\n`);
  const sha = repo.commit('chore: init products');

  for (const { slug, req } of PRODUCTS) repo.write(`.workflow/plans/${slug}/plan.md`, planText(slug, req, sha));
  repo.commit('chore: init plans');
  return repo;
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

// Folds ledger into calc and checks the one Keep row that names the map.
function assertFoldRow(map, ...extraArgs) {
  const repo = setupRepo(map);
  try {
    const res = repo.run(BLAST_RADIUS, ['plan', 'ledger', 'into', 'calc', ...extraArgs]);
    assert.equal(res.status, 0, `status: ${res.status}\nstdout: ${res.stdout}\nstderr: ${res.stderr}`);

    const rows = rowsUnder(res.stdout, 'Keep:').filter((row) => row.includes('product-map.json'));
    assert.deepEqual(rows, [FOLD_ROW], res.stdout);
  } finally {
    repo.cleanup();
  }
}

test('[R141-43] a fold that deletes the map names the target in its Keep row', () => {
  assertFoldRow(KEYED_MAP);
});

test('[R141-44] a fold that deletes a map without the outgoing key names the target in its Keep row', () => {
  assertFoldRow({ calc: ['src/'] });
});

test('[R141-45] a reprint with a keep override on the map still names the target in its Keep row', () => {
  assertFoldRow(KEYED_MAP, '--override', `${MAP} -> keep`);
});
