// Locked unit suite for the cases of P16 S01 that prove only how the retirement plan sorts requirements, suites, and
// docs, or stops for a target, over an in-memory repository. A run of `blast-radius.mjs` is
// `planRetirement(args, port)`.
import assert from 'node:assert/strict';
import test from 'node:test';

const retirement = await import('../../../../skills/retire-product/scripts/blast-radius-plan-core.mjs').catch(
  () => ({}),
);

// Moved from acceptance/p16-s01.test.mjs.
const SHA = '1a2b3c4';

const byText = (a, b) => {
  if (a < b) return -1;
  return a > b ? 1 : 0;
};

const linesOf = (text) => text.split('\n').map((line) => line.replace(/\r$/, ''));

// The port over a map of path -> text; each file of the map is tracked.
function portOf(files) {
  const paths = () => [...files.keys()].sort(byText);
  const foldersUnder = (pattern) => [...new Set(paths().flatMap((path) => pattern.exec(path)?.[1] ?? []))];
  const grep = (needles) =>
    paths().flatMap((path) =>
      linesOf(files.get(path)).flatMap((text, i) =>
        needles.some((needle) => text.includes(needle)) ? [{ path, line: i + 1, text }] : [],
      ),
    );
  const tagged = (slugs) =>
    paths()
      .filter((path) => path.endsWith('.md'))
      .flatMap((path) => {
        const tags = linesOf(files.get(path)).filter((line) => line.startsWith('<!-- tracked-doc:'));
        const match = tags.length === 1 ? /^<!-- tracked-doc: ([a-z0-9, -]+) -->$/.exec(tags[0]) : null;
        const named = match !== null && match[1].split(', ').some((slug) => slugs.includes(slug));
        return named ? [{ path, slugs: match[1] }] : [];
      });
  return {
    head: () => 'main',
    changed: () => [],
    specSlugs: () => foldersUnder(/^\.workflow\/specs\/([^/]+)-spec\.md$/),
    planSlugs: () => foldersUnder(/^\.workflow\/plans\/([^/]+)\//),
    read: (path) => files.get(path) ?? null,
    reconciled: () => true,
    trackedFiles: paths,
    branches: () => [],
    grep,
    tagged,
    productMap: () => ({ missing: true }),
    slowTests: () => ({ missing: true }),
    workflowSource: () => false,
    ignoresCase: () => false,
  };
}

function foldFiles() {
  const files = new Map();

  files.set('.workflow/language.md', '# Language\n\n## Terms\n- `Product` - unit\n');
  files.set(
    '.workflow/specs/glossary-alignment-spec.md',
    [
      '# Behavior Spec - glossary-alignment',
      '',
      '## Requirements',
      '### R32 - Skill files use canonical terms',
      '- Rules:',
      '  - Check `.github/skills/work-planner/SKILL.md` and `.github/skills/pull-work/scripts/route.mjs`.',
      '',
      '### R33 - Guide prose uses canonical terms',
      '- Rules:',
      '  - Check `docs/guide.md` prose.',
      '',
    ].join('\n'),
  );
  files.set(
    '.workflow/specs/workflow-core-spec.md',
    [
      '# Behavior Spec - workflow-core',
      '',
      '## Requirements',
      '### R1 - Core routing',
      '- Rules:',
      '  - `.github/skills/work-planner/SKILL.md` and `.github/skills/pull-work/scripts/route.mjs` coordinate.',
      '  - Companion spec: `glossary-alignment-spec.md`.',
      '',
    ].join('\n'),
  );
  files.set(
    '.workflow/specs/other-prod-spec.md',
    [
      '# Behavior Spec - other-prod',
      '',
      '## Requirements',
      '### R50 - Other feature',
      '- Rules:',
      '  - Touches `.github/skills/work-planner/SKILL.md`.',
      '',
    ].join('\n'),
  );
  files.set(
    '.workflow/specs/sibling-prod-spec.md',
    '# Behavior Spec - sibling-prod\n\n## Requirements\n### R60 - Sibling\n',
  );

  files.set('tests/ga/s01.test.mjs', "test('[R32-01] a', () => {});\ntest('[R33-01] b', () => {});\n");
  files.set('.github/tools/workflow-core/tests/acceptance/p01.test.mjs', "test('[R1-01] ok', () => {});\n");
  files.set('tests/other/p01.test.mjs', "test('[R50-01] ok', () => {});\n");
  files.set('tests/sibling/s01.test.mjs', "// mentions glossary-alignment\ntest('[R60-01] ok', () => {});\n");

  files.set('docs/guide.md', '# Guide\n\n<!-- tracked-doc: glossary-alignment, other-prod -->\n');
  files.set('.workflow/adr/0001.md', '# ADR 1\n\nRefers to glossary-alignment.\n');
  files.set('.workflow/incubations/idea.md', '# Idea\n\nRefers to glossary-alignment.\n');
  files.set('docs/research/note.md', '# Note\n\nRefers to glossary-alignment.\n');
  files.set('.workflow/sessions/s1.md', '# Session\n\nRefers to glossary-alignment.\n');

  files.set(
    '.workflow/plans/glossary-alignment/plan.md',
    [
      '# glossary-alignment plan',
      '',
      '- Spec: [glossary-alignment-spec.md](../../specs/glossary-alignment-spec.md)',
      '- Next: done',
      '- Oracle: `tests/ga`',
      `- Reconciled: \`${SHA}\``,
      '',
      '## Phases',
      '| # | Phase | Status | Covers | Detail |',
      '|---|-------|--------|--------|--------|',
      '| P01 | Init | completed | R32, R33 | |',
      '',
    ].join('\n'),
  );
  files.set(
    '.workflow/plans/workflow-core/plan.md',
    [
      '# workflow-core plan',
      '',
      '- Spec: [workflow-core-spec.md](../../specs/workflow-core-spec.md)',
      '- Next: plan P16',
      '- Oracle: `.github/tools/workflow-core/tests`',
      `- Reconciled: \`${SHA}\``,
      '',
      '## Phases',
      '| # | Phase | Status | Covers | Detail |',
      '|---|-------|--------|--------|--------|',
      '| P15 | Refresh | completed | R1 | |',
      '',
    ].join('\n'),
  );
  files.set(
    '.workflow/plans/other-prod/plan.md',
    [
      '# other-prod plan',
      '',
      '- Spec: [other-prod-spec.md](../../specs/other-prod-spec.md)',
      '- Next: done',
      '- Oracle: `tests/other`',
      `- Reconciled: \`${SHA}\``,
      '',
      '## Phases',
      '| # | Phase | Status | Covers | Detail |',
      '|---|-------|--------|--------|--------|',
      '| P01 | Init | completed | R50 | |',
      '',
    ].join('\n'),
  );
  files.set(
    '.workflow/plans/sibling-prod/plan.md',
    [
      '# sibling-prod plan',
      '',
      '- Spec: [sibling-prod-spec.md](../../specs/sibling-prod-spec.md)',
      '- Next: done',
      '- Oracle: `tests/sibling`',
      `- Reconciled: \`${SHA}\``,
      '',
    ].join('\n'),
  );
  return files;
}

function retireFiles() {
  const files = new Map();

  files.set('.workflow/language.md', '# Language\n');
  files.set(
    '.workflow/specs/calc-spec.md',
    '# Behavior Spec - calc\n\n## Requirements\n### R1 - Calc CLI\n- Rules:\n  - Runs `calc.mjs`.\n',
  );
  files.set(
    '.workflow/specs/workflow-core-spec.md',
    '# Behavior Spec - workflow-core\n\n## Requirements\n### R10 - Core\n',
  );
  files.set('tests/shared/a.test.mjs', "test('[R1-01] shared', () => {});\n");
  files.set('tests/calc/c.test.mjs', "test('[R1-02] calc', () => {});\n");
  files.set('docs/walkthrough.md', '# Walkthrough\n\n<!-- tracked-doc: calc, workflow-core -->\n');
  files.set('docs/only-calc.md', '# Only calc\n\n<!-- tracked-doc: calc -->\n');

  files.set(
    '.workflow/plans/calc/plan.md',
    [
      '# calc plan',
      '',
      '- Spec: [calc-spec.md](../../specs/calc-spec.md)',
      '- Next: done',
      '- Oracle: `tests/shared/a.test.mjs`, `tests/calc`',
      `- Reconciled: \`${SHA}\``,
      '',
      '## Phases',
      '| # | Phase | Status | Covers | Detail |',
      '|---|-------|--------|--------|--------|',
      '| P01 | Init | completed | R1 | |',
      '',
    ].join('\n'),
  );
  files.set(
    '.workflow/plans/workflow-core/plan.md',
    [
      '# workflow-core plan',
      '',
      '- Spec: [workflow-core-spec.md](../../specs/workflow-core-spec.md)',
      '- Next: plan P02',
      '- Oracle: `tests/shared`',
      `- Reconciled: \`${SHA}\``,
      '',
      '## Phases',
      '| # | Phase | Status | Covers | Detail |',
      '|---|-------|--------|--------|--------|',
      '| P01 | Init | completed | R10 | |',
      '',
    ].join('\n'),
  );
  return files;
}

test('[R141-02] retire plan with 0 targets drops all R#s, removes empty tag, and keeps shared Oracle locked', () => {
  const port = portOf(retireFiles());

  const res = retirement.planRetirement(['plan', 'calc'], port);
  assert.equal(res.code, 0, `expected exit 0, stdout: ${res.stdout}\nstderr: ${res.stderr}`);
  const out = res.stdout;

  assert.ok(out.includes('Retire calc (no resting target)'), out);
  assert.ok(out.includes('Working Branch: workflow/retire-calc'), out);
  assert.match(out, /Move:\r?\n- none/);
  assert.ok(out.includes('- docs/walkthrough.md: tag calc, workflow-core -> workflow-core'), out);
  assert.ok(out.includes('- docs/only-calc.md: tag removed'), out);
  assert.ok(out.includes('- tests/shared/a.test.mjs: locked by workflow-core'), out);
  assert.ok(out.includes('- .workflow/specs/calc-spec.md'), out);
  assert.match(out, /- \.workflow\/plans\/calc\/ \(1 files?\)/);
  assert.ok(out.includes('- R1 - Calc CLI'), out);
  assert.ok(out.includes('- tests/calc'), out);

  const dropSection = out.slice(out.indexOf('Drop:'), out.indexOf('Unfinished work:'));
  assert.ok(!dropSection.includes('tests/shared/a.test.mjs'), 'shared Oracle path must not be in Drop');
});

test('[R141-04] --override updates Move/Drop rows and rejects invalid overrides with exit 2', () => {
  const files = foldFiles();
  files.set('tests/ga/s01.test.mjs', "test('[R50-01] a', () => {});\n");
  const port = portOf(files);

  const res = retirement.planRetirement(
    [
      'plan',
      'glossary-alignment',
      'into',
      'workflow-core,',
      'other-prod',
      '--override',
      'R32 -> drop',
      '--override',
      'tests/ga/s01.test.mjs -> move other-prod',
    ],
    port,
  );
  assert.equal(res.code, 0, `expected exit 0, stdout: ${res.stdout}\nstderr: ${res.stderr}`);
  const out = res.stdout;
  const moveSection = out.slice(out.indexOf('Move:'), out.indexOf('Keep:'));
  const dropSection = out.slice(out.indexOf('Drop:'), out.indexOf('Unfinished work:'));
  assert.ok(!moveSection.includes('R32 -'), 'R32 should be moved out of Move');
  assert.ok(dropSection.includes('- R32 - Skill files use canonical terms'), 'R32 should be in Drop');
  assert.ok(moveSection.includes('- tests/ga/s01.test.mjs -> other-prod '), moveSection);

  const badSyntax = retirement.planRetirement(['plan', 'glossary-alignment', '--override', 'bad'], port);
  assert.equal(badSyntax.code, 2);
  assert.ok(badSyntax.stderr.length > 0);

  const badTarget = retirement.planRetirement(
    ['plan', 'glossary-alignment', 'into', 'workflow-core', '--override', 'R32 -> move nonexistent'],
    port,
  );
  assert.equal(badTarget.code, 2);
});

test('[R143-01] stops as target-mid-phase when a target has an in progress or gating Phase, while allowing active outgoing', () => {
  const files = retireFiles();
  const port = portOf(files);
  files.set(
    '.workflow/plans/workflow-core/plan.md',
    [
      '# workflow-core plan',
      '',
      '- Spec: [workflow-core-spec.md](../../specs/workflow-core-spec.md)',
      '- Next: P13 S01',
      '- Oracle: `tests/shared`',
      `- Reconciled: \`${SHA}\``,
      '',
      '## Phases',
      '| # | Phase | Status | Covers | Detail |',
      '|---|-------|--------|--------|--------|',
      '| P13 | Tracked Docs | in progress | R139 | |',
      '',
    ].join('\n'),
  );

  const res = retirement.planRetirement(['plan', 'calc', 'into', 'workflow-core'], port);
  assert.equal(res.code, 3);
  assert.ok(res.stdout.includes('target-mid-phase'), res.stdout);
  assert.ok(res.stdout.includes('workflow-core'), res.stdout);
  assert.ok(res.stdout.includes('P13'), res.stdout);
  assert.ok(res.stdout.includes('P13 S01'), res.stdout);
  assert.ok(!res.stdout.includes('Retire calc'), 'must not print plan on target-mid-phase');

  // Outgoing product mid-phase is allowed when retiring with 0 targets.
  files.set(
    '.workflow/plans/calc/plan.md',
    [
      '# calc plan',
      '',
      '- Spec: [calc-spec.md](../../specs/calc-spec.md)',
      '- Next: P02 S01',
      '- Oracle: `tests/calc`',
      `- Reconciled: \`${SHA}\``,
      '',
      '## Phases',
      '| # | Phase | Status | Covers | Detail |',
      '|---|-------|--------|--------|--------|',
      '| P02 | Active | gating | R1 | |',
      '',
    ].join('\n'),
  );

  const okRes = retirement.planRetirement(['plan', 'calc'], port);
  assert.equal(okRes.code, 0, `expected exit 0, stdout: ${okRes.stdout}`);
});
