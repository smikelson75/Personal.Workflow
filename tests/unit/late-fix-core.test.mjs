import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  isLateFixCommit,
  lateFixCards,
  phaseCards,
  changedShared,
  lateEntry,
  roundsUsed,
  sharedList,
  standing,
} from '../../core/skills/pull-work/scripts/late-fix-core.mjs';

const phaseText = [
  '# P04 - work',
  '## S01 - total',
  '- **Kind:** build',
  '- **Files:** edit `src/total.mjs`',
  '## S14 - guard',
  '- **Kind:** fix',
  '- **Late Fix:** round 2',
  '- **Pre-fix:** `abc123`',
  '- **Files:** edit `src/total.mjs`; create `tests/unit/total.test.mjs`',
].join('\r\n');

// Read inside each test, so that a broken lateFixCards fails a test and not the load of this file.
const markedCards = () => lateFixCards(phaseText);
const commit = (sha, paths, extra = {}) => ({
  sha,
  parents: ['p'],
  subject: 'fix(calc): guard',
  trailers: [''],
  paths,
  ...extra,
});
const late = (sha, paths) => commit(sha, paths, { trailers: ['P04 S14'] });
const check = (commits, options = {}) =>
  standing(commits, { cards: markedCards(), shared: ['tests/support/harness.mjs'], docs: ['README.md'], ...options });

test('phaseCards reads each Card, and lateFixCards only the marked ones', () => {
  assert.deepEqual(
    phaseCards(phaseText).map(({ id, round }) => [id, round]),
    [
      ['S01', null],
      ['S14', 2],
    ],
  );
  assert.deepEqual(markedCards(), [
    {
      id: 'S14',
      title: 'guard',
      phase: 'P04',
      kind: 'fix',
      files: ['src/total.mjs', 'tests/unit/total.test.mjs'],
      round: 2,
      preFix: 'abc123',
    },
  ]);
});

test('isLateFixCommit takes the trailer or the formatting subject of a marked Card only', () => {
  const cards = markedCards();
  assert.equal(isLateFixCommit(late('a', []), cards), true);
  assert.equal(isLateFixCommit(commit('a', [], { trailers: ['P04 S01'] }), cards), false);
  assert.equal(isLateFixCommit(commit('a', [], { trailers: ['P03 S14'] }), cards), false);
  assert.equal(isLateFixCommit(commit('a', [], { subject: 'style(calc): format files for S14' }), cards), true);
  assert.equal(isLateFixCommit(commit('a', [], { subject: 'style(calc): format files for S01' }), cards), false);
  const owned = [{ ...cards[0], slug: 'calc' }];
  assert.equal(isLateFixCommit(commit('a', [], { subject: 'style(ledger): format files for S14' }), owned), false);
});

test('standing keeps .workflow commits, Late Fix commits, and a refresh of matched docs', () => {
  assert.equal(check([]), null);
  assert.equal(
    check([
      commit('a', ['.workflow/sessions/x.md']),
      late('b', ['src/total.mjs']),
      commit('c', ['README.md'], { subject: 'docs: usage' }),
    ]),
    null,
  );
});

test('standing cancels for a merge, unmatched or non-docs document changes, and code', () => {
  const other = { sha: 'a', reason: 'other' };
  assert.deepEqual(check([commit('a', [], { parents: ['p', 'q'] })]), other);
  assert.deepEqual(check([commit('a', ['docs/notes.md'], { subject: 'docs: notes' })]), other);
  assert.deepEqual(check([commit('a', ['README.md'], { subject: 'chore: readme' })]), other);
  assert.deepEqual(check([commit('a', ['README.md', 'src/total.mjs'], { subject: 'docs: both' })]), other);
});

test('standing names a shared file of a Late Fix, unless a later commit cancels for another reason', () => {
  const shared = late('a', ['tests/support/Harness.mjs']);
  assert.equal(check([shared]), null);
  assert.deepEqual(check([shared], { ignoreCase: true }), { sha: 'a', reason: 'shared' });
  assert.deepEqual(check([shared, commit('b', ['src/x.mjs'])], { ignoreCase: true }), { sha: 'b', reason: 'other' });
});

const round = (id, number, extra = []) => [
  `## ${id} - Late Fix round ${number}: x`,
  `- **Late Fix:** round ${number}`,
  ...extra,
];
const phaseOf = (...blocks) => ['# P04 - work', ...blocks.flat()].join('\n');

test('roundsUsed counts distinct rounds after the last stop Card and the newest merge', () => {
  const three = [round('S02', 1), round('S03', 1), round('S04', 2)];
  assert.equal(roundsUsed(phaseOf(...three)), 2);
  assert.equal(roundsUsed(phaseOf(...three), phaseOf(round('S02', 1), round('S03', 1))), 1);
  assert.equal(roundsUsed(phaseOf(...three, ['## S05 - Late Fix stopped: spec-gap'])), 0);
  assert.equal(roundsUsed(phaseOf(...three, ['## S05 - Late Fix stalled after 3 rounds'], round('S06', 1))), 1);
  assert.equal(roundsUsed(phaseOf(...three, round('S05', 3, ['- **Diagnosis:** open']))), 0);
  assert.equal(roundsUsed(phaseOf(...three, ['## S05 - other', '- **Diagnosis:** open'])), 2);
});

test('sharedList returns the list or the first rule it breaks', () => {
  assert.deepEqual(sharedList('{"shared": ["a/b.mjs"]}'), { shared: ['a/b.mjs'] });
  const detail = (text) => sharedList(text).detail;
  assert.equal(detail('['), 'not one JSON object');
  assert.equal(detail('[]'), 'not one JSON object');
  assert.equal(detail('{"shared": [], "more": 1}'), 'unknown key "more"');
  assert.equal(detail('{}'), 'shared is not an array');
  assert.equal(detail('{"shared": ["tests/**"]}'), 'tests/** is a glob');
  for (const path of ['/a', 'C:/a', '../a', './a', 'a\\b', 'a/']) {
    assert.equal(detail(JSON.stringify({ shared: [path] })), `${path} is not a repo-relative path`);
  }
});

test('changedShared folds case only when asked, and lateEntry fills an empty record', () => {
  assert.deepEqual(changedShared(['a/h.mjs'], ['a/H.mjs'], true), ['a/h.mjs']);
  assert.deepEqual(changedShared(['a/h.mjs'], ['a/H.mjs'], false), []);
  assert.deepEqual(lateEntry({ late: null }), {
    measured: null,
    survivors: [],
    notMeasured: [],
    rerun: null,
    noList: false,
  });
  assert.equal(lateEntry({ late: { noList: true } }).noList, true);
});

test('a Card, a Phase, and the Late Fix field are read only from the start of their own line', () => {
  const cards = phaseCards(
    phaseOf(['## S01 - a', '> - **Late Fix:** round 2'], ['## Notes on ## S02 - quoted', 'text']).replace(
      '# P04 - work',
      'Follows # P03 - earlier\n# P04 - work',
    ),
  );
  assert.deepEqual(
    cards.map(({ id, phase, round: number }) => [id, phase, number]),
    [['S01', 'P04', null]],
  );
  assert.ok(phaseCards('## S01 - head\u2028tail').every(({ title }) => title.includes('tail')));
});

test('the Late Fix round takes any spacing and every digit', () => {
  const roundOf = (line) => phaseCards(`## S01 - a\n${line}`)[0].round;
  assert.equal(roundOf('- **Late Fix:**  round 2'), 2);
  assert.equal(roundOf('- **Late Fix:** round 12'), 12);
});

test('the Pre-fix is a whole line that holds one sha, with or without backticks', () => {
  const preFix = (line) => phaseCards(`## S01 - a\n${line}`)[0].preFix;
  for (const line of ['- **Pre-fix:** abc123', '- **Pre-fix:**  `abc123`', '- **Pre-fix:** `abc123` ']) {
    assert.equal(preFix(line), 'abc123', line);
  }
  for (const line of ['> - **Pre-fix:** `abc123`', '- **Pre-fix:** `abc123` or later', '- **Pre-fix:** `abc123`x']) {
    assert.equal(preFix(line), null, line);
  }
});

test('a Card without fields has empty values, a CR inside a line stays, and other headings are no Cards', () => {
  const cards = phaseCards('# P04 - work\n## S01 - a\n## Notes\n## S02 - b\n- **Kind:** fi\rx');
  assert.deepEqual(
    cards.map(({ id }) => id),
    ['S01', 'S02'],
  );
  assert.equal(cards[0].kind, '');
  assert.notEqual(cards[1].kind, 'fix');
});

test('one marked Card among several is enough, and a formatting commit is matched from the start of its subject', () => {
  const [card] = markedCards();
  assert.equal(isLateFixCommit(late('a', []), [card, { ...card, id: 'S15' }]), true);
  const format = commit('a', [], { subject: 'style(calc): format files for S14' });
  assert.equal(isLateFixCommit(format, [{ ...card, slug: 'calc' }]), true);
  assert.equal(isLateFixCommit({ sha: 'a', subject: 'fix(calc): guard' }, [card]), false);
});

test('standing takes a scoped docs subject only at its start, and judges every path of a commit', () => {
  assert.equal(check([commit('a', ['README.md'], { subject: 'docs(calc): usage' })]), null);
  assert.deepEqual(check([commit('a', ['README.md'], { subject: 'revert docs: usage' })]), {
    sha: 'a',
    reason: 'other',
  });
  assert.deepEqual(check([commit('a', ['.workflow/x.md', 'src/x.mjs'])]), { sha: 'a', reason: 'other' });
  assert.deepEqual(check([late('a', ['src/total.mjs', 'tests/support/harness.mjs'])]), { sha: 'a', reason: 'shared' });
});

test('sharedList refuses entries that are no text and takes a colon that is no drive', () => {
  const detail = (entryValue) => sharedList(JSON.stringify({ shared: [entryValue] })).detail;
  assert.equal(detail(5), '5 is not a repo-relative path');
  assert.match(detail({}), /is not a repo-relative path$/);
  assert.deepEqual(sharedList('{"shared": ["docs/a:b.md"]}'), { shared: ['docs/a:b.md'] });
  for (const text of ['null', '5', '"ab"']) assert.deepEqual(sharedList(text), { detail: 'not one JSON object' }, text);
});
