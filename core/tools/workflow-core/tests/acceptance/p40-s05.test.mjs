import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const BLAST = 'core/skills/retire-product/scripts/blast-radius.mjs';
const CORE_MARKER = 'core/skills/pull-work/SKILL.md';
const ADDON_MARKER = 'language-addons/README.md';
const SUITE = 'tests/old/p01.test.mjs';
const WORD = 'Stry' + 'ker';

const spec = (slug, session, rows) =>
  [
    `# Behavior Spec - ${slug}`,
    '',
    '## Sources',
    `- ${session}`,
    '',
    '## Requirements',
    ...rows.flatMap(([id, path]) => [
      `### ${id} - Rule ${id}`,
      '- Rules:',
      path ? `  - Keep \`${path}\` current.` : '  - Plain rule.',
      '',
    ]),
  ].join('\n');

const plan = (slug, oracle, sha) =>
  [
    `# ${slug} plan`,
    '',
    `- Spec: [${slug}-spec.md](../../specs/${slug}-spec.md)`,
    '- Next: done',
    `- Oracle: \`${oracle}\``,
    `- Tests locked: \`${sha}\``,
    `- Reconciled: \`${sha}\``,
    '',
    '## Phases',
    '| # | Phase | Status | Covers | Detail |',
    '|---|-------|--------|--------|--------|',
    '| P01 | Init | completed | R1 | |',
    '',
  ].join('\n');

// Folds Product `old` (R50 and up, one path each) into `target`, whose Oracle `oracle` has an acceptance/ folder.
// The one outgoing suite names R50 and holds a mutation tool word on line 40.
function foldLines({ markers, oracle, paths, target = 'workflow-core' }) {
  const repo = tempRepo();
  try {
    for (const marker of markers) repo.write(marker, '# Marker\n');
    repo.write('.workflow/language.md', '# Language\n\n## Terms\n- `Product` - unit\n');
    repo.write('.workflow/sessions/context-2026-11-20-1000.md', '# Context\n\nOld session.\n');
    repo.write('.workflow/sessions/context-2026-10-01-0900.md', '# Context\n\nTarget session.\n');
    const rows = paths.map((path, i) => [`R${50 + i}`, path]);
    repo.write('.workflow/specs/old-spec.md', spec('old', 'context-2026-11-20-1000.md', rows));
    repo.write(`.workflow/specs/${target}-spec.md`, spec(target, 'context-2026-10-01-0900.md', [['R1', null]]));
    const suite = Array.from({ length: 40 }, (_, i) => `// line ${i + 1}`);
    suite[0] = '// [R50-01]';
    suite[39] = `// uses ${WORD} here`;
    repo.write(SUITE, `${suite.join('\n')}\n`);
    repo.write(
      `${oracle}/acceptance/p01.test.mjs`,
      "import { test } from 'node:test';\ntest('[R1-01] ok', () => {});\n",
    );
    const sha = repo.commit('specs');
    repo.write('.workflow/plans/old/plan.md', plan('old', 'tests/old', sha));
    repo.write(`.workflow/plans/${target}/plan.md`, plan(target, oracle, sha));
    repo.commit('plans');
    const res = repo.run(BLAST, ['plan', 'old', 'into', target]);
    assert.equal(res.status, 0, `${res.stdout}${res.stderr}`);
    return res.stdout.split(/\r?\n/);
  } finally {
    repo.cleanup();
  }
}

// The first row of a section that starts with `- <item> `, or undefined.
function rowIn(lines, header, item) {
  const from = lines.indexOf(header);
  assert.ok(from >= 0, `no ${header} in:\n${lines.join('\n')}`);
  const rest = lines.slice(from + 1);
  const end = rest.findIndex((line) => /^[A-Z][^:]*:$/.test(line));
  return (end === -1 ? rest : rest.slice(0, end)).find((line) => line.startsWith(`- ${item} `));
}

const SOURCE = [CORE_MARKER, ADDON_MARKER];
const CORE_ORACLE = 'core/tools/workflow-core/tests';
const CORE_PATH = 'core/skills/pull-work/README.md';

test('[R183-06] in a Workflow source an R# that names only a core/skills/ README moves, as for .github/skills/', () => {
  const paths = [CORE_PATH, '.github/skills/pull-work/README.md'];
  const lines = foldLines({ markers: SOURCE, oracle: CORE_ORACLE, paths });
  for (const id of ['R50', 'R51']) {
    assert.ok(rowIn(lines, 'Move:', id), `${id} has no Move row in:\n${lines.join('\n')}`);
    assert.equal(rowIn(lines, 'Drop:', id), undefined);
  }
});

test('[R183-07] in a Project Repo an R# that names only its own core/skills/ README drops', () => {
  const paths = ['core/skills/cart/README.md'];
  const lines = foldLines({ markers: [], oracle: 'tests/shop', target: 'shop', paths });
  assert.ok(rowIn(lines, 'Drop:', 'R50'), lines.join('\n'));
  assert.equal(rowIn(lines, 'Move:', 'R50'), undefined);
});

test('[R183-08] in a Workflow source a mutation tool word under core/ breaks R126', () => {
  const lines = foldLines({ markers: SOURCE, oracle: CORE_ORACLE, paths: ['.github/skills/a/SKILL.md'] });
  assert.equal(
    rowIn(lines, 'Move:', SUITE),
    `- ${SUITE} -> workflow-core ${CORE_ORACLE}/acceptance/old-p01.test.mjs - breaks: R126 ${WORD} line 40`,
  );
});

test('[R183-09] in a Project Repo a new path under its own core/ has no R126 finding', () => {
  const lines = foldLines({ markers: [], oracle: 'core/tests', target: 'shop', paths: ['src/cart.mjs'] });
  assert.equal(rowIn(lines, 'Move:', SUITE), `- ${SUITE} -> shop core/tests/acceptance/old-p01.test.mjs`);
});

test('[R183-10] one marker file alone keeps core/ ordinary project content, with no message (failure)', () => {
  const lines = foldLines({ markers: [CORE_MARKER], oracle: CORE_ORACLE, paths: ['src/cart.mjs', CORE_PATH] });
  assert.ok(rowIn(lines, 'Drop:', 'R51'), lines.join('\n'));
  assert.equal(
    rowIn(lines, 'Move:', SUITE),
    `- ${SUITE} -> workflow-core ${CORE_ORACLE}/acceptance/old-p01.test.mjs`,
  );
  assert.ok(!lines.some((line) => line.includes('language-addons')), lines.join('\n'));
});
