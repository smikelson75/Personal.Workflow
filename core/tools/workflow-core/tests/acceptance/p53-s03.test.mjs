import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';
import { lines, repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = 'core/skills/pull-work/scripts/public-functions.mjs';
const SKILL = 'core/skills/work-planner/SKILL.md';
const INTERACTION = 'core/user-interaction.md';

const SUITE = 'tests/calc/unit/p04-s02.test.mjs';
const ACCEPTANCE = 'tests/calc/p04-s02.test.mjs';

const UNLISTED_ROUND = `Unlisted function: ${SUITE}:3 roundHalf - S02`;
const UNLISTED_TOTAL = `Unlisted function: ${SUITE}:3 total - S02`;
const WHOLE = `Not checked: ${SUITE} - uses src/total.mjs as a whole`;

const TOTAL_ENTRY = 'src/total.mjs: total(items) -> number - used by bin/calc.mjs';
const ROUND_ENTRY = 'src/total.mjs: roundHalf(value) -> number - used by bin/report.mjs';

const source = (...rows) => `${rows.join('\n')}\n`;

// A suite with a static import on line 3 that uses every name it imports.
const staticSuite = (names, id = 'R3-02') =>
  source(
    "import assert from 'node:assert/strict';",
    "import { test } from 'node:test';",
    `import { ${names.join(', ')} } from '../../../src/total.mjs';`,
    '',
    `test('[${id}] an empty list totals 0', () => {`,
    `  const results = [${names.map((name) => `${name}([])`).join(', ')}];`,
    `  assert.equal(results.length, ${names.length});`,
    '});',
  );

// A suite with a namespace import; line 9 holds `lineNine`, and `after` follows it.
const dynamicSuite = (lineNine, ...after) =>
  source(
    "import assert from 'node:assert/strict';",
    "import { test } from 'node:test';",
    '',
    "const sums = await import('../../../src/total.mjs').catch(() => ({}));",
    '',
    "test('[R3-02] an empty list totals 0', () => {",
    '  const total = sums.total([]);',
    '  assert.equal(total, 0);',
    lineNine,
    ...after,
    '});',
  );

const PASS_ON = '  assert.ok(Object.keys(sums).length > 0);';
const CALL_ROUND = '  const rounded = sums.roundHalf(total);';

const ACCEPTANCE_TEXT = source(
  "import assert from 'node:assert/strict';",
  "import { execFileSync } from 'node:child_process';",
  "import { test } from 'node:test';",
  '',
  "test('[R3-01] the total is printed', () => {",
  "  const out = execFileSync(process.execPath, ['bin/calc.mjs', '2', '3'], { encoding: 'utf8' });",
  "  assert.equal(out, '5\\n');",
  '});',
);

const planText = (sha, rows) =>
  source(
    '# Plan calc',
    '',
    '- Lane: standard',
    '- Next: phase review P04',
    `- Tests locked: \`${sha}\``,
    '- Oracle: `tests/calc`',
    '',
    '## P04 slices',
    '',
    '| # | Slice | Status |',
    '|---|---|---|',
    ...rows.map(([id, status]) => `| ${id} | Totals ${id} | ${status} |`),
  );

const HEADER = source(
  '# P04 - calc phase',
  '',
  '- **Outcome:** calc works',
  '- **Harness:**',
  '  - run: `node --test`',
  '  - tag: test title starts with `[R3-01]`',
  '  - assert: `^\\s*assert|\\btest\\(`',
);

// `entries` are the sub-bullets of `Public functions`, the text `none`, or null for a Card without the field.
function publicLines(entries) {
  if (entries === null) return [];
  if (entries === 'none') return ['- **Public functions:** none'];
  return ['- **Public functions:**', ...entries.map((entry) => `  - ${entry}`)];
}

const cardText = ({ id, ids, files, entries }) =>
  source(
    `## ${id} - Totals ${id}`,
    '',
    '- **Kind:** build',
    '- **Goal:** sum the items',
    '- **Depends on:** none',
    '- **Tier:** junior - follows a pattern',
    '- **Scenarios:**',
    `  - ${ids[0]} (acceptance): Given 2 and 3, when \`bin/calc.mjs\` runs, then it prints 5.`,
    `  - ${ids[1]} (unit): Given an empty list, when it is totalled, then the result is 0.`,
    `- **Acceptance tests:** \`tests/calc/p04-${id.toLowerCase()}.test.mjs\`, \`tests/calc/unit/p04-${id.toLowerCase()}.test.mjs\``,
    `- **Files:** ${files}`,
    ...publicLines(entries),
    '- **Done when:** PENDING',
  );

const s02 = (entries) => ({ id: 'S02', ids: ['R3-01', 'R3-02'], files: 'create `src/total.mjs`', entries });
const S03 = {
  id: 'S03',
  ids: ['R3-03', 'R3-04'],
  files: 'create `bin/report.mjs`; edit `src/total.mjs`',
  entries: [ROUND_ENTRY],
};

// `calc` with P04. `src/total.mjs` does not exist. The Phase files and the tests are new, as at Phase Review.
function withRepo({ suite, status = 'planned', cards = [s02([TOTAL_ENTRY])], files = {} }, fn) {
  const repo = tempRepo();
  try {
    repo.write('bin/calc.mjs', source("import { total } from '../src/total.mjs';", '', 'console.log(total([]));'));
    repo.write(
      'tests/unit/total.test.mjs',
      source("import { parseRow, total } from '../../src/total.mjs';", '', 'export const used = [parseRow, total];'),
    );
    const sha = repo.commit('base');
    const rows = cards.map((card) => [card.id, status]);
    repo.write('.workflow/plans/calc/plan.md', planText(sha, rows));
    repo.write('.workflow/plans/calc/phase-04.md', [HEADER, ...cards.map(cardText)].join('\n'));
    repo.write(ACCEPTANCE, ACCEPTANCE_TEXT);
    repo.write(SUITE, suite);
    for (const [path, text] of Object.entries(files)) repo.write(path, text);
    fn(repo);
  } finally {
    repo.cleanup();
  }
}

// Runs `tests calc P04` and checks the exit code and the printed lines, in any order.
function assertRun(repo, status, expected) {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const res = spawnSync(process.execPath, [join(repoRoot, SCRIPT), 'tests', 'calc', 'P04'], {
    cwd: repo.dir,
    env,
    encoding: 'utf8',
    timeout: 30_000,
  });
  const all = `status=${res.status}\n${res.stdout}\n${res.stderr}`;
  const printed = res.stdout.split(/\r?\n/).filter((line) => line !== '');
  assert.deepEqual(
    printed.toSorted((a, b) => a.localeCompare(b)),
    expected,
    all,
  );
  assert.equal(res.status, status, all);
}

test('[R214-07] a function the locked unit suite imports and the Card does not list is named', () => {
  withRepo({ suite: staticSuite(['roundHalf', 'total']) }, (repo) => {
    assertRun(repo, 1, [UNLISTED_ROUND]);
  });
});

test('[R214-08] a suite that uses only listed functions passes, and the list of another Card does not count', () => {
  withRepo({ suite: staticSuite(['total']) }, (repo) => {
    assertRun(repo, 0, []);
  });
  const files = {
    'tests/calc/p04-s03.test.mjs': ACCEPTANCE_TEXT.replace('[R3-01]', '[R3-03]'),
    'tests/calc/unit/p04-s03.test.mjs': staticSuite(['roundHalf'], 'R3-04'),
  };
  withRepo({ suite: staticSuite(['roundHalf', 'total']), cards: [s02([TOTAL_ENTRY]), S03], files }, (repo) => {
    assertRun(repo, 1, [UNLISTED_ROUND]);
  });
});

test('[R214-09] the members of a namespace import are judged, and a use as a whole is not checked', () => {
  withRepo({ suite: dynamicSuite(CALL_ROUND, '  assert.equal(rounded, 0);') }, (repo) => {
    assertRun(repo, 1, [`Unlisted function: ${SUITE}:9 roundHalf - S02`]);
  });
  withRepo({ suite: dynamicSuite(PASS_ON) }, (repo) => {
    assertRun(repo, 0, [WHOLE]);
  });
  withRepo({ suite: dynamicSuite(CALL_ROUND, '  assert.equal(rounded, 0);', PASS_ON) }, (repo) => {
    assertRun(repo, 1, [WHOLE, `Unlisted function: ${SUITE}:9 roundHalf - S02`]);
  });
});

test('[R214-10] none or no field lists nothing, only locked unit suites are read, and only planned Cards', () => {
  for (const entries of ['none', null]) {
    withRepo({ suite: staticSuite(['total']), cards: [s02(entries)] }, (repo) => {
      assertRun(repo, 1, [UNLISTED_TOTAL]);
    });
  }

  // The suite imports a helper, the helper imports a module, and so does the acceptance file.
  const suite = staticSuite(['total']).replace(
    "from '../../../src/total.mjs';",
    "from '../../../src/total.mjs';\nimport { items } from '../helpers.mjs';\nexport const sample = items;",
  );
  const files = {
    'tests/calc/helpers.mjs': source(
      "import { roundHalf } from '../../src/total.mjs';",
      '',
      'export const items = [roundHalf];',
    ),
    [ACCEPTANCE]: `import { parseRow } from '../../src/total.mjs';\n${ACCEPTANCE_TEXT}export const row = parseRow;\n`,
  };
  withRepo({ suite, files }, (repo) => {
    assertRun(repo, 0, []);
  });

  withRepo({ suite: staticSuite(['roundHalf', 'total']), status: 'ready' }, (repo) => {
    assertRun(repo, 0, []);
  });
});

// Markers are compared without backticks, on the line and on the marker.
const bare = (text) => text.replaceAll('`', '');

// The lines of the section under `heading`, up to the next heading of its level or above.
function section(path, heading) {
  const all = lines(path);
  const start =
    all.indexOf(heading) === -1 ? all.findIndex((line) => line.startsWith(`${heading} `)) : all.indexOf(heading);
  assert.notEqual(start, -1, `expected the heading \`${heading}\` in ${path}`);
  const level = heading.indexOf(' ');
  const next = new RegExp(`^#{1,${level}} `);
  const end = all.findIndex((line, i) => i > start && next.test(line));
  return all.slice(start, end === -1 ? all.length : end);
}

// The one line of `part` that starts with `prefix`, without backticks, holding every marker.
function assertLine(part, prefix, markers) {
  const hits = part.map(bare).filter((line) => line.startsWith(bare(prefix)));
  assert.equal(hits.length, 1, `expected exactly one line starting \`${prefix}\``);
  for (const marker of markers) {
    assert.ok(hits[0].includes(bare(marker)), `expected the \`${prefix}\` line to contain \`${marker}\``);
  }
  return hits[0];
}

test('[R214-11] work-planner runs both verbs at their steps and the Checkpoint names a hit that is left', () => {
  const modules = 'public-functions.mjs modules <slug> <PNN>';
  const review = section(SKILL, '### Phase Review');
  assertLine(review, '0b. Public functions:', [modules]);

  const plan = assertLine(section(SKILL, '### Plan'), '5. If the harness', [modules, '## Card Check']);
  assert.ok(
    plan.indexOf(modules) < plan.indexOf('## Card Check'),
    `expected \`${modules}\` before \`## Card Check\` in step 5 of \`### Plan\``,
  );

  assertLine(review, '1d. Unlisted functions:', [
    'public-functions.mjs tests <slug> <PNN>',
    'written or changed',
    'corrects',
    'once',
    'approve all',
    'planned',
  ]);
  assertLine(section(INTERACTION, '## Checkpoint'), '- **Unlisted functions:**', ['approve all', 'planned']);
});
