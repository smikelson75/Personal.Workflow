import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../support/harness.mjs';

const FORMAT = 'core/skills/work-planner/references/PHASE-FORMAT.md';
const JUNIOR = 'core/agents/junior-engineer.agent.md';
const SENIOR = 'core/agents/senior-engineer.agent.md';
const PULL = 'core/skills/pull-work/SKILL.md';
const PLANNER = 'core/skills/work-planner/SKILL.md';
const SENIOR_OPTION = '--engineer senior';

function section(path, heading) {
  const all = lines(path);
  const start = all.findIndex((line) => line === heading || line.startsWith(`${heading} `));
  assert.notEqual(start, -1, `${path} lacks the "${heading}" section`);
  const level = heading.match(/^#+/)[0].length;
  let end = all.findIndex(
    (line, i) => i > start && /^#{1,6} /.test(line) && line.match(/^#+/)[0].length <= level,
  );
  if (end === -1) end = all.length;
  return all.slice(start + 1, end);
}

function only(where, sectionLines, matches, what) {
  const found = sectionLines.filter(matches);
  assert.equal(found.length, 1, `${where}: expected exactly one ${what}, found ${found.length}`);
  return found[0];
}

function holds(where, line, markers) {
  for (const marker of markers) {
    assert.ok(line.includes(marker), `${where} must hold: ${marker}`);
  }
}

test('[R197-18] PHASE-FORMAT Card Schema has the Lint exceptions field and Materializing Done When names --engineer senior', () => {
  const field = only(
    `${FORMAT} ## Card Schema`,
    section(FORMAT, '## Card Schema'),
    // The qualifier may go on after "optional", as in "(optional, only with a Lint Config):".
    (line) => /^- \*\*Lint exceptions\*\* \(optional(, [^)]*)?\):/.test(line),
    'line starting "- **Lint exceptions** (optional...):"',
  );
  holds('the Lint exceptions field line', field, ['add <path>', 'remove <path>', 'file until <YYYY-MM-DD>']);
  assert.ok(
    section(FORMAT, '## Materializing Done When').some((line) => line.includes(SENIOR_OPTION)),
    `## Materializing Done When must have a line holding ${SENIOR_OPTION}`,
  );
});

test('[R197-19] each engineer agent has one Lint exceptions line with its limit, and keeps its Lint fixes line', () => {
  for (const [path, markers] of [
    [JUNIOR, ['`add`']],
    [SENIOR, ['`add`', '`line`', '`function`']],
  ]) {
    const all = lines(path);
    const exceptions = only(
      path,
      all,
      (line) => line.startsWith('- **Lint exceptions:**'),
      'line starting "- **Lint exceptions:**"',
    );
    holds(`${path} Lint exceptions line`, exceptions, markers);

    const fixes = only(
      path,
      all,
      (line) => line.startsWith('- **Lint fixes:**'),
      'line starting "- **Lint fixes:**"',
    );
    holds(`${path} Lint fixes line`, fixes, ['`Done when`', '`focused-lint.mjs check`', '`fix`', '`check`', '`Files`']);
  }
});

test('[R99-33] pull-work orders the lint settings check for retry and Review fix Cards, and every senior-engineer dispatch takes --engineer senior', () => {
  const settingsMarkers = ['focused-lint.mjs settings pull-work <slug>', 'Lint settings path:'];

  const retry = only(
    `${PULL} ## Escalation`,
    section(PULL, '## Escalation'),
    (line) => line.startsWith('- Retry:'),
    '"- Retry:" line',
  );
  holds('the - Retry: line', retry, settingsMarkers);

  const reviewFix = only(
    PULL,
    lines(PULL),
    (line) => line.includes('Review round <r> fix:'),
    '"Review round <r> fix:" line',
  );
  holds('the Review round <r> fix: line', reviewFix, settingsMarkers);

  const materialize = only(
    `${PULL} ## Dispatch`,
    section(PULL, '## Dispatch'),
    (line) => line.includes('Materialize the `Done when`'),
    '"Materialize the `Done when`" line',
  );
  holds('the Dispatch Materialize line', materialize, [SENIOR_OPTION]);

  const exit3 = only(
    `${PULL} ## Mutation Fix Rounds`,
    section(PULL, '## Mutation Fix Rounds'),
    (line) => line.startsWith('- Exit 3:'),
    '"- Exit 3:" line',
  );
  holds('the Mutation Fix Rounds - Exit 3: line', exit3, [SENIOR_OPTION]);

  assert.ok(
    section(PULL, '## Escalation').some((line) => line.includes(SENIOR_OPTION)),
    `## Escalation must hold ${SENIOR_OPTION}`,
  );

  const setupDispatch = only(
    `${PLANNER} ### Setup Build`,
    section(PLANNER, '### Setup Build'),
    (line) => line.startsWith('- Dispatch:'),
    '"- Dispatch:" line',
  );
  holds('the Setup Build - Dispatch: line', setupDispatch, [SENIOR_OPTION]);
});
