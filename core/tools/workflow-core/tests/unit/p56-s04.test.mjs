import assert from 'node:assert/strict';
import { test } from 'node:test';

const moves = await import('../../../../skills/work-planner/scripts/move-cards-core.mjs').catch(() => ({}));

const OLD = 'tests/calc/p01-s01.test.mjs';
const SUITE = 'tests/calc/unit/p05-s02.test.mjs';
const PLAIN_SUITE = 'tests/calc/p05-s02.test.mjs';
const LINE = `${OLD} -> ${SUITE}: moves R1-02, R1-03; stays R1-01`;

const testFile = (ids) => ids.map((id) => `test('[${id}] a total', () => {\n  assert.ok(true);\n});\n`).join('\n');

const BUILD = [
  '## S01 - Totals of an empty list',
  '',
  '- **Kind:** build',
  '- **Goal:** An empty list totals 0.',
  '- **Depends on:** none',
  '- **Tier:** junior - pinned',
  '- **Scenarios:**',
  '  - R1-05 (unit): Given no item, when total runs, then it returns 0.',
  '- **Acceptance tests:** `tests/calc/unit/p05-s01.test.mjs`',
  '- **Files:** edit `src/total.mjs`',
  '- **Do not:** add dependencies',
].join('\n');

// The move Card. `lines` are the sub-bullets of `Moves`; null leaves the field out.
function moveCard(changes) {
  const {
    lines = [LINE],
    depends = 'S01',
    restores = 'R1-01, R1-02, R1-03',
    tests = `\`${OLD}\`, \`${SUITE}\``,
  } = changes;
  const field = lines === null ? [] : ['- **Moves:**', ...lines.map((line) => `  - ${line}`)];
  return [
    '## S02 - Move slow tests of src/total.mjs',
    '',
    '- **Kind:** test-fix',
    '- **Scope:** move',
    '- **Goal:** The logic cases are locked unit cases.',
    `- **Depends on:** ${depends}`,
    '- **Tier:** senior - edits locked tests',
    ...field,
    `- **Restores:** ${restores}`,
    `- **Acceptance tests:** ${tests}`,
    '- **Files:** none',
    '- **Public functions:**',
    '  - src/total.mjs: total(items) -> number - used by bin/calc.mjs',
    '- **Do not:** add dependencies',
  ].join('\n');
}

const phaseText = (changes = {}) =>
  `# P05 - Totals\n\n- **Outcome:** The calculator prints totals.\n- **Covers:** R1\n\n${BUILD}\n\n${moveCard(changes)}\n`;

// The inputs of `moveCardProblems`. Files are looked up without regard to letter case, as on a disk that ignores it.
function inputs({ lane = 'standard', ignoreCase = false, old = ['R1-01', 'R1-02', 'R1-03'] } = {}) {
  const files = {
    [OLD]: testFile(old),
    [SUITE]: testFile(['R1-02', 'R1-03']),
    [PLAIN_SUITE]: testFile(['R1-02', 'R1-03']),
  };
  return {
    presented: ['S01', 'S02'],
    lane,
    waiting: [OLD],
    textOf: (path) => files[ignoreCase ? path.toLowerCase() : path] ?? null,
    isSuite: (path) => (ignoreCase ? path.toLowerCase() : path).startsWith('tests/calc/unit/'),
    ignoreCase,
  };
}

test('[R220-11] moveCardProblems returns the text of each fault of a move Card', () => {
  const whole = phaseText();
  const options = inputs();
  const none = moves.moveCardProblems(whole, options);
  assert.deepEqual(none, []);

  const smallLane = inputs({ lane: 'small' });
  const small = moves.moveCardProblems(whole, smallLane);
  assert.deepEqual(small, ['Move Cards: the small lane has none']);

  const noLine = phaseText({ lines: null });
  const missing = moves.moveCardProblems(noLine, options);
  assert.deepEqual(missing, ['Moves: S02: line is missing']);

  const badLine = phaseText({ lines: [LINE, 'tests/calc/p01-s02.test.mjs: stays - slow'] });
  const unusable = moves.moveCardProblems(badLine, options);
  assert.deepEqual(unusable, ['Moves: S02: cannot read tests/calc/p01-s02.test.mjs: stays - slow']);

  const doubled = phaseText({ lines: [LINE, LINE] });
  const twice = moves.moveCardProblems(doubled, options);
  assert.deepEqual(twice, [`Moves: S02: ${OLD} is named twice`]);

  const twoOld = inputs({ old: ['R1-01', 'R1-02', 'R1-02', 'R1-03'] });
  const fewer = moves.moveCardProblems(whole, twoOld);
  assert.deepEqual(fewer, [`Moves: S02: R1-02 has 2 cases in ${OLD} and 1 in the unit suites`]);

  const notHeld = phaseText({
    lines: [`${OLD} -> ${SUITE}: moves R1-02, R1-03; stays R1-01, R1-09`],
    restores: 'R1-01, R1-02, R1-03, R1-09',
  });
  const unheld = moves.moveCardProblems(notHeld, options);
  assert.deepEqual(unheld, [`Moves: S02: ${OLD} has no case of R1-09`]);

  const noOld = phaseText({ tests: `\`${SUITE}\`` });
  const unnamedOld = moves.moveCardProblems(noOld, options);
  assert.deepEqual(unnamedOld, [`Moves: S02: Acceptance tests does not name ${OLD}`]);

  const noSuite = phaseText({ tests: `\`${OLD}\`` });
  const unnamedSuite = moves.moveCardProblems(noSuite, options);
  assert.deepEqual(unnamedSuite, [`Moves: S02: Acceptance tests does not name ${SUITE}`]);

  const shortRestores = phaseText({ restores: 'R1-01, R1-02' });
  const unrestored = moves.moveCardProblems(shortRestores, options);
  assert.deepEqual(unrestored, ['Moves: S02: Restores does not name R1-03']);

  const plainSuite = phaseText({
    lines: [`${OLD} -> ${PLAIN_SUITE}: moves R1-02, R1-03; stays R1-01`],
    tests: `\`${OLD}\`, \`${PLAIN_SUITE}\``,
  });
  const unlocked = moves.moveCardProblems(plainSuite, options);
  assert.deepEqual(unlocked, [`Moves: S02: ${PLAIN_SUITE} is no locked unit suite`]);

  const free = phaseText({ depends: 'none' });
  const independent = moves.moveCardProblems(free, options);
  assert.deepEqual(independent, ['Moves: S02: must depend on S01, which edits src/total.mjs']);

  const otherCase = phaseText({
    lines: ['tests/calc/P01-S01.test.mjs -> tests/calc/unit/P05-S02.test.mjs: moves R1-02, R1-03; stays R1-01'],
  });
  const ignoring = inputs({ ignoreCase: true });
  const folded = moves.moveCardProblems(otherCase, ignoring);
  assert.deepEqual(folded, []);
});

test('[R220-19] one new case for two old cases of an ID in two files is a problem', () => {
  const first = 'tests/calc/a.test.mjs';
  const second = 'tests/calc/b.test.mjs';
  const unit = 'tests/calc/unit/u.test.mjs';
  const whole = phaseText({
    lines: [first, second].map((path) => `${path} -> ${unit}: moves R1-02; stays none`),
    restores: 'R1-02',
    tests: `\`${first}\`, \`${second}\`, \`${unit}\``,
  });
  const files = { [first]: testFile(['R1-02']), [second]: testFile(['R1-02']), [unit]: testFile(['R1-02']) };
  const options = { ...inputs(), waiting: [first, second], textOf: (path) => files[path] ?? null };
  const problems = moves.moveCardProblems(whole, options);
  assert.equal(problems.length, 1, problems.join('\n'));
  const start = 'Moves: S02: R1-02 has 2 cases in ';
  assert.ok(problems[0].startsWith(start), problems[0]);
});

// The base inputs, with `textOf` also reading each changed spelling of a path as its plain file.
function spelledInputs(spellings) {
  const base = inputs();
  return { ...base, textOf: (path) => base.textOf(spellings[path] ?? path) };
}

test('[R220-23] a moved path that is not in plain form is not waiting in the list', () => {
  const spelled = `./${OLD}`;
  const whole = phaseText({ lines: [`${spelled} -> ${SUITE}: moves R1-02, R1-03; stays R1-01`] });
  const options = spelledInputs({ [spelled]: OLD });
  const problems = moves.moveCardProblems(whole, options);
  assert.ok(problems.includes(`Moves: S02: ${spelled} is not waiting in the Slow Test List`), problems.join('\n'));
});

test('[R220-24] a kept path that is not in plain form is not waiting in the list', () => {
  const spelled = `./${OLD}`;
  const whole = phaseText({ lines: [`${spelled}: stays R1-01, R1-02, R1-03 - command`] });
  const options = spelledInputs({ [spelled]: OLD });
  const problems = moves.moveCardProblems(whole, options);
  assert.ok(problems.includes(`Moves: S02: ${spelled} is not waiting in the Slow Test List`), problems.join('\n'));
});

test('[R220-25] an old path that Acceptance tests names in another form is not named', () => {
  const spelled = `./${OLD}`;
  const whole = phaseText({ tests: `\`${spelled}\`, \`${SUITE}\`` });
  const options = spelledInputs({ [spelled]: OLD });
  const problems = moves.moveCardProblems(whole, options);
  assert.ok(problems.includes(`Moves: S02: Acceptance tests does not name ${OLD}`), problems.join('\n'));
});

test('[R220-26] a suite path that is not in plain form is no locked unit suite', () => {
  const spelled = 'tests/calc/unit//p05-s02.test.mjs';
  const whole = phaseText({
    lines: [`${OLD} -> ${spelled}: moves R1-02, R1-03; stays R1-01`],
    tests: `\`${OLD}\`, \`${spelled}\``,
  });
  const options = spelledInputs({ [spelled]: SUITE });
  const problems = moves.moveCardProblems(whole, options);
  assert.ok(problems.includes(`Moves: S02: ${spelled} is no locked unit suite`), problems.join('\n'));
});
