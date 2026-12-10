import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseGlossary, retiredBy } from '../../.github/tools/workflow-check/src/glossary-model.mjs';

const doc = (...lines) => ({ lines });
const terms = (...lines) => parseGlossary(doc('## Terms', ...lines)).terms;
const retired = (...lines) => parseGlossary(doc('## Retired', ...lines)).retired;
const CONTEXT = 'context-2026-01-02-0304.md';
const RETIRED_LINE = `- \`old\` -> \`new\` - Renamed. Retired by \`${CONTEXT}\`.`;

test('a term without Avoid: has a name, a line, no avoid entries, and its definition', () => {
  assert.deepEqual(terms('- `card` - A unit of work.'), [
    { name: 'card', line: 2, avoid: [], definition: 'A unit of work.' },
  ]);
});

test('Avoid: entries are split on commas, trimmed, and cut from the definition', () => {
  const [term] = terms('- `card` - A unit of work. Avoid: ticket,  task , story.');
  assert.deepEqual(term.avoid, ['ticket', 'task', 'story']);
  assert.equal(term.definition, 'A unit of work');
});

test('Avoid: stops at States: or Code:, and States: stays in the definition', () => {
  const [states, code] = terms(
    '- `a` - First. Avoid: x, y. States: open, closed',
    '- `b` - Second. Avoid: z. Code: Thing, Other',
  );
  assert.deepEqual(states.avoid, ['x', 'y']);
  assert.equal(states.definition, 'First. States: open, closed');
  assert.deepEqual(code.avoid, ['z']);
  assert.equal(code.definition, 'Second');
});

test('Avoid: drops empty entries and entries with parentheses, including commas inside them', () => {
  const [term] = terms('- `a` - Def. Avoid: one,, two (used for x, y), three');
  assert.deepEqual(term.avoid, ['one', 'three']);
});

test('only the trailing period is removed from the last Avoid: entry', () => {
  const [term] = terms('- `a` - Def. Avoid: a.b, c');
  assert.deepEqual(term.avoid, ['a.b', 'c']);
});

test('a definition with an empty first part keeps only the later part', () => {
  const [term] = terms('- `widget` - . States: on');
  assert.equal(term.definition, 'States: on');
});

test('lines that are not well-formed terms are skipped', () => {
  assert.deepEqual(
    terms(
      'prose - `a` - b',
      '  - `a` - indented',
      '- `a` -  two spaces',
      '- `` - no name',
      '- `a` - ',
      '- `a` - carriage return\r',
    ),
    [],
  );
});

test('each section ends at the next level-two heading and reports one-based lines', () => {
  const result = parseGlossary(
    doc('# Glossary', '## Terms', '- `a` - A.', '### Sub ## x', '- `b` - B.', '## Retired', RETIRED_LINE, '## Other', '- `c` - C.'),
  );
  assert.equal(result.termsLine, 2);
  assert.deepEqual(result.terms.map((t) => [t.name, t.line]), [['a', 3], ['b', 5]]);
  assert.deepEqual(result.retired, [{ old: 'old', line: 7, retiredBy: CONTEXT }]);
});

test('retired lines without a retiring file report null', () => {
  assert.deepEqual(retired('- `old` -> `new` - Renamed.'), [{ old: 'old', line: 2, retiredBy: null }]);
});

test('lines that are not well-formed retired entries are skipped', () => {
  assert.deepEqual(
    retired(
      'x - `a` -> `b` - c',
      '- `` -> `b` - c',
      '- `a` -> `` - c',
      '- `a` -> `b` -  c',
      '- `a` -> `b` - ',
      '- `a` -> `b` - c\r',
    ),
    [],
  );
});

test('a missing ## Terms section yields no terms and termsLine 1', () => {
  assert.deepEqual(parseGlossary(doc('# Glossary', '- `a` - A.')), { termsLine: 1, terms: [], retired: [] });
});

test('an absent or unreadable doc yields an empty result', () => {
  const empty = { termsLine: 1, terms: [], retired: [] };
  assert.deepEqual(parseGlossary(undefined), empty);
  assert.deepEqual(parseGlossary({ unreadable: true, lines: ['## Terms', '- `a` - A.'] }), empty);
});

test('retiredBy returns the retiring context file', () => {
  assert.equal(retiredBy(RETIRED_LINE), CONTEXT);
});

test('retiredBy returns null for lines that do not name one retiring file', () => {
  const rejected = [
    `x ${RETIRED_LINE}`,
    `${RETIRED_LINE} more`,
    RETIRED_LINE.slice(0, -1),
    RETIRED_LINE.replace('`old`', '``'),
    RETIRED_LINE.replace('`new`', '``'),
    RETIRED_LINE.replace('Renamed.', 'Renamed'),
    RETIRED_LINE.replace('Renamed.', ' Renamed.'),
    RETIRED_LINE.replace('Renamed.', 'Retired by someone.'),
    RETIRED_LINE.replace('2026', '26'),
    RETIRED_LINE.replace('-01-', '-1-'),
    RETIRED_LINE.replace('-02-', '-2-'),
    RETIRED_LINE.replace('0304', '34'),
    RETIRED_LINE.replace('.md', 'xmd'),
  ];
  for (const line of rejected) assert.equal(retiredBy(line), null, line);
});
