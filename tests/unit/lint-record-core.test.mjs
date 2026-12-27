import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  markPlanned,
  phaseRecords,
  readLintRecord,
  withLintCheck,
  withLintStop,
  withOldErrorsLeft,
} from '../../core/skills/pull-work/scripts/lint-record-core.mjs';

const phase = (...lines) => lines.join('\n');
const BASE = phase('# P', '', '## S01 - a', '- **Goal:** x', '', '## S02 - b', '- **Goal:** y', '');
const unplanned = (over) => ({ file: 'a.src', line: 1, rules: ['r'], scope: 'line', reason: 'why', ...over });
const checked = (files, ...list) => ({ files, unplanned: list });

test('a new field goes after the last line of the Card that is not blank', () => {
  assert.equal(
    withLintCheck(BASE, 'S01', checked(2)),
    BASE.replace('- **Goal:** x', '- **Goal:** x\n- **Lint checked:** 2 files'),
  );
  assert.equal(withLintCheck(BASE, 'S02', checked(2)), `${BASE}- **Lint checked:** 2 files\n`);
});

test('a field that is there is replaced in place with its sub-bullets', () => {
  const text = phase('## S01 - a', '- **Lint checked:** 9 files', '  - unplanned `old` - r - line - x', '- **Do:** y');
  assert.equal(
    withLintCheck(text, 'S01', checked(1, unplanned({ file: './a.src', rules: ['b', 'a'], reason: ' x \n\t - y ' }))),
    phase('## S01 - a', '- **Lint checked:** 1 files', '  - unplanned `a.src` - b, a - line - x - y', '- **Do:** y'),
  );
});

test('with no covered file the field is left out or removed', () => {
  assert.equal(withLintCheck(BASE, 'S01', checked(0)), BASE);
  assert.equal(withLintCheck(withLintCheck(BASE, 'S01', checked(3, unplanned())), 'S01', checked(0)), BASE);
});

test('line ends stay as they are, with and without a final one', () => {
  const crlf = '## S01 - a\r\n- **Goal:** x\r\n';
  assert.equal(withLintCheck(crlf, 'S01', checked(1)), `${crlf}- **Lint checked:** 1 files\r\n`);
  const open = '## S01 - a\r\n- **Goal:** x';
  const once = withLintCheck(open, 'S01', checked(1));
  assert.equal(once, `${open}\r\n- **Lint checked:** 1 files`);
  assert.equal(withLintCheck(once, 'S01', checked(1)), once);
  assert.equal(withLintCheck(once, 'S01', checked(2)), `${open}\r\n- **Lint checked:** 2 files`);
});

test('a stop raises the count of that Card only, from 0', () => {
  const first = withLintStop(BASE, 'S01');
  assert.equal(first.stops, 1);
  const second = withLintStop(first.text, 'S01');
  assert.equal(second.stops, 2);
  assert.equal(second.text, BASE.replace('- **Goal:** x', '- **Goal:** x\n- **Lint stops:** 2'));
  assert.equal(withLintStop(second.text, 'S02').stops, 1);
});

test('absent fields read as 0, 0, and no exception', () => {
  assert.deepEqual(readLintRecord('## S01 - a\n- **Goal:** x'), { files: 0, stops: 0, unplanned: [] });
});

test('what is written is read back, with sorted rules and a reason that may hold the separator', () => {
  const written = unplanned({ file: 'a - `b`.src', rules: ['z', 'a'], scope: 'function', reason: 'one - two' });
  const bare = unplanned({ rules: [], reason: null });
  const stopped = withLintStop(BASE, 'S02').text;
  const text = withLintCheck(stopped, 'S02', checked(4, written, bare));
  assert.deepEqual(readLintRecord(text.slice(text.indexOf('## S02'))), {
    files: 4,
    stops: 1,
    unplanned: [
      { path: 'a - `b`.src', rules: ['a', 'z'], scope: 'function', reason: 'one - two' },
      { path: 'a.src', rules: [], scope: 'line', reason: '' },
    ],
  });
});

const entry = (line, over) => ({ file: 'src/a.src', line, rules: ['r'], scope: 'line', reason: 'why', ...over });
const named = (over) => ({ path: 'src/a.src', rules: ['r'], scope: 'line', reason: 'why', ...over });
const plannedLines = (options) =>
  markPlanned({ adds: [], records: [], ignoreCase: false, ...options })
    .filter((found) => found.planned)
    .map((found) => found.line);

test('without an add line for path, rules, and scope every entry of a group is unplanned', () => {
  const entries = [entry(1), entry(2, { scope: 'function' }), entry(3, { rules: ['r', 's'] })];
  assert.deepEqual(plannedLines({ entries }), []);
  assert.deepEqual(plannedLines({ entries, adds: [named({ reason: 'other text' })] }), [1]);
  assert.deepEqual(plannedLines({ entries, adds: [named({ rules: ['s', 'r'] })] }), [3]);
});

test('each record marks one entry with its reason, from the highest line down', () => {
  const entries = [entry(1), entry(5), entry(9, { reason: 'other' })];
  const adds = [named()];
  assert.deepEqual(plannedLines({ entries, adds, records: [named()] }), [1, 9]);
  assert.deepEqual(plannedLines({ entries, adds, records: [named(), named()] }), [9]);
  assert.deepEqual(plannedLines({ entries, adds, records: [named({ reason: 'removed' })] }), [1, 5, 9]);
});

test('reasons compare with white space runs as one space', () => {
  const entries = [entry(1, { reason: ' a \n\t b ' })];
  assert.deepEqual(plannedLines({ entries, adds: [named()], records: [named({ reason: 'a b' })] }), []);
});

test('paths compare without a leading ./, and in any case only with ignoreCase', () => {
  const entries = [entry(1), entry(2)];
  const adds = [named({ path: './src/a.src' })];
  assert.deepEqual(plannedLines({ entries, adds, records: [named({ path: '././src/a.src' })] }), [1]);
  const upper = [named({ path: 'SRC/A.src' })];
  assert.deepEqual(plannedLines({ entries, adds: upper }), []);
  assert.deepEqual(plannedLines({ entries, adds: upper, ignoreCase: true }), [1, 2]);
  assert.deepEqual(plannedLines({ entries, adds: upper, records: [named()], ignoreCase: true }), [1]);
});

test('the records of mutation rounds count as the highest number on one of them, other records add up', () => {
  const round = (...records) => ({ mutation: true, records });
  const other = { mutation: false, records: [named()] };
  assert.equal(phaseRecords([round(named(), named()), round(named({ path: './src/a.src' }))], false).length, 2);
  assert.equal(phaseRecords([round(named()), round(named({ reason: 'two' }))], false).length, 2);
  assert.equal(phaseRecords([other, other, round(named())], false).length, 3);
  const cased = [round(named()), round(named({ path: 'SRC/A.src' }))];
  assert.equal(phaseRecords(cased, true).length, 1);
  assert.equal(phaseRecords(cased, false).length, 2);
});

test('a sub-bullet indented by one space or a tab belongs to the field', () => {
  for (const indent of [' ', '\t']) {
    const text = phase('## S01 - a', '- **Lint checked:** 9 files', `${indent}- note`, '- **Do:** y');
    assert.equal(
      withLintCheck(text, 'S01', checked(1)),
      phase('## S01 - a', '- **Lint checked:** 1 files', '- **Do:** y'),
      JSON.stringify(indent),
    );
  }
});

test('a field of an earlier or a later Card is left alone', () => {
  const field = '- **Lint checked:** 9 files';
  const earlier = phase('## S01 - a', field, '## S02 - b', '- **Goal:** y');
  assert.equal(withLintCheck(earlier, 'S02', checked(1)), `${earlier}\n- **Lint checked:** 1 files`);
  const later = phase('## S01 - a', '- **Goal:** x', '## S02 - b', field);
  assert.equal(
    withLintCheck(later, 'S01', checked(1)),
    phase('## S01 - a', '- **Goal:** x', '- **Lint checked:** 1 files', '## S02 - b', field),
  );
});

test('a Card that is not there leaves the text as it is', () => {
  assert.equal(withLintCheck(BASE, 'S09', checked(2)), BASE);
});

test('a Card whose heading is the second line is written', () => {
  const text = phase('# P', '## S01 - a', '- **Goal:** x');
  assert.equal(withLintCheck(text, 'S01', checked(1)), `${text}\n- **Lint checked:** 1 files`);
});

test('a field with no final line end gets line ends between its new lines', () => {
  const text = phase('## S01 - a', '- **Lint checked:** 9 files');
  assert.equal(
    withLintCheck(text, 'S01', checked(1, unplanned())),
    phase('## S01 - a', '- **Lint checked:** 1 files', '  - unplanned `a.src` - r - line - why'),
  );
});

test('with no covered file and no field, no final line end is added', () => {
  const text = phase('## S01 - a', '- **Goal:** x');
  assert.equal(withLintCheck(text, 'S01', checked(0)), text);
});

test('only whole leading current-folder segments are taken off a written path', () => {
  const written = (file) => withLintCheck('## S01 - a\n', 'S01', checked(1, unplanned({ file })));
  for (const [file, path] of [
    ['././a.src', 'a.src'],
    ['.//a.src', 'a.src'],
    ['d./a.src', 'd./a.src'],
  ]) {
    assert.ok(written(file).includes(`  - unplanned \`${path}\` - `), file);
  }
});

const readBullets = (...bullets) => readLintRecord(phase('## S01 - a', '- **Lint checked:** 1 files', ...bullets));

test('a path is read only from a code span at the start of the line', () => {
  assert.deepEqual(readBullets('  - unplanned a.src - r - line - uses `x`').unplanned, [
    { path: '', rules: ['r'], scope: 'line', reason: 'uses `x`' },
  ]);
});

test('an unplanned line with missing parts reads them as empty', () => {
  assert.deepEqual(readBullets('  - unplanned edit').unplanned, [{ path: '', rules: [], scope: '', reason: '' }]);
});

test('spaces around rules, scope, and reason are not part of them', () => {
  assert.deepEqual(readBullets('  - unplanned `a.src` -  s , r  -  line  -  why  ').unplanned, [
    { path: 'a.src', rules: ['r', 's'], scope: 'line', reason: 'why' },
  ]);
});

test('only the unplanned sub-bullets of the Lint checked field are read', () => {
  const stray = (path) => `  - unplanned \`${path}\` - r - line - why`;
  const text = phase(
    '## S01 - a',
    stray('before'),
    '- **Lint checked:** 1 files',
    '  - note - r - line - why',
    stray('a.src'),
    '- **Do:** y',
    stray('after'),
  );
  assert.deepEqual(
    readLintRecord(text).unplanned.map((found) => found.path),
    ['a.src'],
  );
});

test('a Lint checked field on the second line of a section is read', () => {
  assert.equal(readBullets('  - unplanned `a.src` - r - line - why').unplanned.length, 1);
});

test('a marked path matches without whole leading current-folder segments only', () => {
  const entries = [entry(1, { file: 'da.src' })];
  assert.deepEqual(plannedLines({ entries, adds: [named({ path: 'd./a.src' })] }), []);
  assert.deepEqual(plannedLines({ entries: [entry(1)], adds: [named({ path: './/src/a.src' })] }), [1]);
});

test('the records of a phase are the records themselves, those of a mutation Card counted once', () => {
  const own = named({ reason: 'own' });
  const round = named({ reason: 'round' });
  assert.deepEqual(phaseRecords([{ mutation: false, records: [own] }], false), [own]);
  const cards = [
    { mutation: false, records: [own] },
    { mutation: true, records: [round] },
  ];
  const byReason = (a, b) => a.reason.localeCompare(b.reason);
  assert.deepEqual(phaseRecords(cards, false).sort(byReason), [own, round]);
});

test('the old errors left are written once, replaced, and removed by null', () => {
  const once = withOldErrorsLeft(BASE, 'S01', 0);
  assert.equal(once, BASE.replace('- **Goal:** x', '- **Goal:** x\n- **Old lint errors left:** 0'));
  assert.equal(withOldErrorsLeft(once, 'S01', 0), once);
  assert.equal(withOldErrorsLeft(once, 'S01', 15), once.replace('left:** 0', 'left:** 15'));
  assert.equal(withOldErrorsLeft(once, 'S01', null), BASE);
  assert.equal(withOldErrorsLeft(BASE, 'S01', null), BASE);
});
