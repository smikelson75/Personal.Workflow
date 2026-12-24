import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MARKER_SIZE,
  codePhase,
  excluded,
  formatCase,
  hunksOf,
  objectsOf,
  oldLine,
  oraclePaths,
  rawChanges,
  sameContent,
  settleOverlap,
  touches,
  treeEntries,
  trustsMerge,
} from '../../core/skills/pull-work/scripts/review-scope-core.mjs';

const ORACLE = ['spec/locked'];

const card = (id, kind, files) => `## ${id} - card\n\n- **Kind:** ${kind}\n- **Files:** ${files}\n`;
const phase = (...cards) => `# P1 - phase\n\n- **Outcome:** works\n\n${cards.join('\n')}`;

test('oraclePaths reads every backticked path on the Oracle line only', () => {
  const plan = '# plan\r\n\r\n- Lane: `standard`\r\n- Oracle: `spec/locked`, `other/dir/`\r\n';
  assert.deepEqual(oraclePaths(plan), ['spec/locked', 'other/dir/']);
  assert.deepEqual(oraclePaths('# plan\n- Lane: standard\n'), []);
});

test('excluded covers .workflow and whole Oracle path segments', () => {
  assert.equal(excluded('.workflow/plans/x/plan.md', []), true);
  assert.equal(excluded('spec/locked', ORACLE), true);
  assert.equal(excluded('spec/locked/a.test.mjs', ORACLE), true);
  assert.equal(excluded('spec/locked/a.test.mjs', ['spec/locked/']), true);
  assert.equal(excluded('spec/locked-other/a.mjs', ORACLE), false);
  assert.equal(excluded('.workflow.config.json', ORACLE), false);
});

test('a build, fix, or setup Card writing a product path makes a code Phase', () => {
  for (const kind of ['build', 'fix', 'setup']) {
    assert.equal(codePhase(phase(card('S01', kind, 'edit `lib/x.mjs`')), ORACLE), true, kind);
  }
  assert.equal(codePhase(phase(card('S01', 'build', 'create lib/x.mjs')), ORACLE), true);
});

test('other Card kinds do not make a code Phase', () => {
  for (const kind of ['verify', 'test-fix']) {
    assert.equal(codePhase(phase(card('S01', kind, 'edit `lib/x.mjs`')), ORACLE), false, kind);
  }
});

test('a code Card with no writable product path does not make a code Phase', () => {
  assert.equal(codePhase(phase(card('S01', 'build', 'none')), ORACLE), false);
  assert.equal(codePhase(phase(card('S01', 'build', 'delete `lib/x.mjs`')), ORACLE), false);
  const lockedOnly = 'create `spec/locked/a.mjs`; edit `.workflow/plans/x/plan.md`';
  assert.equal(codePhase(phase(card('S01', 'build', lockedOnly)), ORACLE), false);
});

test('one product path among excluded ones is enough', () => {
  const files = 'create `spec/locked/a.mjs`; edit `.workflow/a.md`, `lib/x.mjs`';
  assert.equal(codePhase(phase(card('S01', 'build', files)), ORACLE), true);
});

test('Kind and Files are read per Card, with CRLF line ends', () => {
  const text = phase(card('S01', 'verify', 'edit `lib/x.mjs`'), card('S02', 'build', 'none')).replace(/\n/g, '\r\n');
  assert.equal(codePhase(text, ORACLE), false);
});

test('a section that is not a Card is ignored', () => {
  const notes = '## Notes\n\n- **Kind:** build\n- **Files:** edit `lib/x.mjs`\n';
  assert.equal(codePhase(phase(card('S01', 'verify', 'none'), notes), ORACLE), false);
});

test('oraclePaths reads an LF plan, and only a line that starts with the Oracle label', () => {
  assert.deepEqual(oraclePaths('# plan\n- Oracle: `a/b`, `c`\n- Lane: `x`\n'), ['a/b', 'c']);
  assert.deepEqual(oraclePaths('# plan\n  - Oracle: `a/b`\n- Note: - Oracle: `c`\n'), []);
});

test('excluded matches any of several Oracle roots, and roots with several trailing slashes', () => {
  const oracle = ['spec/a', 'spec/b///'];
  assert.equal(excluded('spec/a/x.mjs', oracle), true);
  assert.equal(excluded('spec/b/x.mjs', oracle), true);
  assert.equal(excluded('spec/b', oracle), true);
  assert.equal(excluded('spec/c/x.mjs', oracle), false);
  assert.equal(excluded('spec/ax/y.mjs', oracle), false);
  assert.equal(excluded('lib/spec/a/x.mjs', oracle), false);
  assert.equal(excluded('x/.workflow/a.md', []), false);
});

test('the Kind line accepts backticks and any spacing, and needs the whole kind word', () => {
  const files = 'edit `lib/x.mjs`';
  const withKind = (kindLine) => `# P1\n\n## S01 - c\n\n${kindLine}\n- **Files:** ${files}\n`;
  assert.equal(codePhase(withKind('- **Kind:** `build`'), ORACLE), true);
  assert.equal(codePhase(withKind('- **Kind:**build'), ORACLE), true);
  assert.equal(codePhase(withKind('- **Kind:**   setup'), ORACLE), true);
  assert.equal(codePhase(withKind('- **Kind:** builder'), ORACLE), false);
  assert.equal(codePhase(withKind('- **Kind:** fixture'), ORACLE), false);
  assert.equal(codePhase(withKind('- **Kind:** rebuild'), ORACLE), false);
  assert.equal(codePhase(withKind(' - **Kind:** build'), ORACLE), false);
  assert.equal(codePhase(withKind('x- **Kind:** build'), ORACLE), false);
});

test('any one Card may make the Phase a code Phase', () => {
  assert.equal(codePhase(phase(card('S01', 'verify', 'none'), card('S02', 'build', 'edit `lib/x.mjs`')), ORACLE), true);
  assert.equal(codePhase(phase(card('S01', 'build', 'edit `lib/x.mjs`'), card('S02', 'verify', 'none')), ORACLE), true);
  assert.equal(codePhase(phase(card('S01', 'build', 'none'), card('S12', 'fix', 'create `lib/y.mjs`')), ORACLE), true);
});

test('only a heading that begins a line and names a Card number starts a Card', () => {
  const body = '- **Kind:** build\n- **Files:** edit `lib/x.mjs`\n';
  assert.equal(codePhase(`# P1 mentions ## S01 here\n${body}`, ORACLE), false);
  assert.equal(codePhase(`# P1\n\n## S01a - c\n\n${body}`, ORACLE), false);
  assert.equal(codePhase(`# P1\n\n## S - c\n\n${body}`, ORACLE), false);
  assert.equal(codePhase(`# P1\n\n## S123 - c\n\n${body}`, ORACLE), true);
  assert.equal(codePhase('# P1\n\n## S01 - c\n\n- **Kind:** build\n\n### Detail\n\n- **Files:** edit `lib/x.mjs`\n', ORACLE), true);
});

test('only the Files line counts, not other lines that say create or edit', () => {
  const text = '# P1\n\n## S01 - c\n\n- **Kind:** build\n- **Outcome:** create lib/x.mjs\n- **Files:** none\n';
  assert.equal(codePhase(text, ORACLE), false);
});

test('bare paths in a Files line are split on commas and read up to the first space', () => {
  const build = (files) => codePhase(phase(card('S01', 'build', files)), ORACLE);
  assert.equal(build('edit .workflow/a.md, lib/y.mjs'), true);
  assert.equal(build('edit .workflow/a.md,'), false);
  assert.equal(build('edit .workflow/a.md'), false);
  assert.equal(build('edit .workflow/a.md,, .workflow/b.md'), false);
  assert.equal(build('create lib/x.mjs (new)'), true);
  assert.equal(build('edit spec/locked (tests)'), false);
  assert.equal(build('edit  spec/locked/a.mjs'), false);
  assert.equal(build('edit .workflow/a.md; create lib/y.mjs'), true);
});

test('a Files part is a create or edit verb at its start, followed by space and paths', () => {
  const build = (files) => codePhase(phase(card('S01', 'build', files)), ORACLE);
  assert.equal(build('read only; no edit lib/x.mjs'), false);
  assert.equal(build('editing lib/x.mjs'), false);
  assert.equal(build('created lib/x.mjs'), false);
  assert.equal(build('edit'), false);
  assert.equal(build('create'), false);
  assert.equal(build('delete lib/x.mjs; edit lib/y.mjs'), true);
});

test('Files parts may follow each other with any spacing, or none', () => {
  const build = (files) => codePhase(phase(card('S01', 'build', files)), ORACLE);
  assert.equal(build('edit .workflow/a.md;create lib/y.mjs'), true);
  assert.equal(build('edit .workflow/a.md;\tcreate lib/y.mjs'), true);
  assert.equal(build('edit .workflow/a.md;   edit lib/y.mjs'), true);
  assert.equal(build('  create lib/y.mjs'), true);
});

test('a create or edit on a line that is not the Files line adds no path', () => {
  const text = '# P1\n\n## S01 - c\n\n- **Kind:** build\n- **Notes:** edit lib/x.mjs\n- **Files:** none\n';
  assert.equal(codePhase(text, ORACLE), false);
  assert.equal(codePhase(text.replace('Notes', 'Files'), ORACLE), true);
});

test('any whitespace, including a line separator, may stand between the verb and its paths', () => {
  const build = (files) => codePhase(phase(card('S01', 'build', files)), ORACLE);
  for (const gap of [' \u2028', ' \r', '\t ']) assert.equal(build(`edit${gap}lib/x.mjs`), true, JSON.stringify(gap));
});

test('a path followed by a note holding U+2028, U+2029, or a lone CR still counts', () => {
  const build = (files) => codePhase(phase(card('S01', 'build', files)), ORACLE);
  for (const mark of ['\u2028', '\u2029', '\r']) {
    for (const path of ['`lib/x.mjs`', 'lib/x.mjs']) {
      assert.equal(build(`edit ${path} (a${mark}note)`), true, JSON.stringify([path, mark]));
    }
  }
});

test('an excluded path holding a line separator is not cut short into a product path', () => {
  const build = (files) => codePhase(phase(card('S01', 'build', files)), ORACLE);
  for (const path of ['spec/locked/a\u2028b.mjs', '.workflow/a\u2028b.md']) {
    assert.equal(build(`edit \`${path}\``), false, JSON.stringify(path));
  }
});

const buf = (text) => Buffer.from(text);

test('sameContent compares bytes, and absent only equals absent', () => {
  assert.equal(sameContent(null, null), true);
  assert.equal(sameContent(null, buf('')), false);
  assert.equal(sameContent(buf(''), null), false);
  assert.equal(sameContent(buf('a'), buf('a')), true);
  assert.equal(sameContent(buf('a'), buf('a ')), false);
});

test('formatCase takes after for before, keeps after, and merges anything else', () => {
  assert.equal(formatCase(buf('b'), buf('b'), buf('a')), 'take');
  assert.equal(formatCase(buf('a'), buf('b'), buf('a')), 'keep');
  assert.equal(formatCase(buf('c'), buf('b'), buf('a')), 'merge');
  assert.equal(formatCase(null, buf('b'), buf('a')), 'merge');
});

test('trustsMerge takes a clean merge only when the branch made no change before the formatting commit', () => {
  assert.equal(trustsMerge(0, buf('b'), buf('b')), true);
  assert.equal(trustsMerge(0, null, null), true);
  assert.equal(trustsMerge(0, buf('s'), buf('b')), false);
  assert.equal(trustsMerge(0, null, buf('b')), false);
  assert.equal(trustsMerge(1, buf('b'), buf('b')), false);
  assert.equal(trustsMerge(255, buf('b'), buf('b')), false);
});

// The output of `git merge-file -p --diff3` for one conflict region between two common lines.
const conflict = (current, start, after, { head = 'top\n', tail = 'end\n' } = {}) => {
  const mark = (char, label) => `${char.repeat(MARKER_SIZE)}${label}\n`;
  return buf(
    [head, mark('<', ' current'), ...current, mark('|', ' base'), ...start, mark('=', ''), ...after, mark('>', ' other'), tail].join(''),
  );
};

const settle = (merged, current = 'x\n', after = 'x\n') => settleOverlap(merged, buf(current), buf(after)).toString();

test('settleOverlap settles each line of an even region alone', () => {
  const merged = conflict(['a  \n', 'main  \n'], ['a  \n', 'b  \n'], ['a\n', 'b\n']);
  assert.equal(settle(merged), 'top\na\nmain  \nend\n');
});

test('settleOverlap keeps current in a region whose sides differ in line count', () => {
  assert.equal(settle(conflict(['a  \n', 'new\n'], ['a  \n'], ['a\n'])), 'top\na  \nnew\nend\n');
  assert.equal(settle(conflict(['a  \n'], ['a  \n'], ['a\n', 'a2\n'])), 'top\na  \nend\n');
  assert.equal(settle(conflict([], ['a  \n'], ['a\n'])), 'top\nend\n');
});

test('settleOverlap reads CRLF markers and keeps lines that only look like short markers', () => {
  const crlf = buf(conflict(['a  \n'], ['a  \n'], ['a\n']).toString().replace(/\n/g, '\r\n'));
  assert.equal(settle(crlf), 'top\r\na\r\nend\r\n');
  assert.equal(settle(buf('<<<<<<< x\n=======\n')), '<<<<<<< x\n=======\n');
});

test('settleOverlap adds no line end to a last line that had none', () => {
  const merged = conflict(['a  \n'], ['a  \n'], ['a\n'], { tail: '' });
  assert.equal(settle(merged, 'top\na  ', 'top\na'), 'top\na');
  assert.equal(settle(merged, 'top\na  \n', 'top\na\n'), 'top\na\n');
});

test('settleOverlap keeps bytes that are not UTF-8', () => {
  const merged = Buffer.from([0xff, 0xfe, 0x0a]);
  assert.deepEqual(settleOverlap(merged, merged, merged), merged);
});

test('settleOverlap reads a marker-like line that is out of turn as content of its side', () => {
  const like = (char) => `${char.repeat(MARKER_SIZE)}\n`;
  assert.equal(settle(conflict(['a\n'], ['a\n'], [like('|')])), `top\n${like('|')}end\n`);
  for (const char of ['=', '>']) {
    assert.equal(settle(conflict([like(char)], ['a\n'], ['b\n'])), `top\n${like(char)}end\n`, char);
  }
});

test('settleOverlap keeps current when only the start side has another line count', () => {
  assert.equal(settle(conflict(['a  \n'], ['a  \n', 'gone\n'], ['a\n'])), 'top\na  \nend\n');
});

test('hunksOf reads both sides of each hunk header, with a missing count as 1', () => {
  const diff = 'diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -3 +3 @@ fn\n-a\n+b\n@@ -8,0 +9,2 @@\n+c\n+d\n@@ -12,3 +14,0 @@\n-@@ -1 +1 @@\n';
  assert.deepEqual(hunksOf(diff), [
    { start: 3, count: 1, oldCount: 1 },
    { start: 9, count: 2, oldCount: 0 },
    { start: 14, count: 0, oldCount: 3 },
  ]);
  assert.deepEqual(hunksOf(''), []);
});

const added = (start, count = 1) => ({ start, count, oldCount: 0 });
const removed = (start) => ({ start, count: 0, oldCount: 1 });

test('touches holds a line exception to its line and the 4 below it', () => {
  const at = { line: 10, scope: 'line' };
  for (const [hunk, expected] of [
    [added(9), false],
    [added(8, 3), true],
    [added(10), true],
    [added(14), true],
    [added(15), false],
    [removed(9), false],
    [removed(10), true],
    [removed(13), true],
    [removed(14), false],
  ]) {
    assert.equal(touches([hunk], at), expected, JSON.stringify(hunk));
  }
});

test('touches reads a function exception to the end of the file and a file exception as a whole', () => {
  assert.equal(touches([added(900)], { line: 10, scope: 'function' }), true);
  assert.equal(touches([removed(900)], { line: 10, scope: 'function' }), true);
  assert.equal(touches([added(9)], { line: 10, scope: 'function' }), false);
  assert.equal(touches([removed(0)], { line: 10, scope: 'file' }), true);
  assert.equal(touches([], { line: 10, scope: 'file' }), false);
});

test('oldLine takes off what the hunks above a line added and removed', () => {
  assert.equal(oldLine([added(1, 2)], 32), 30);
  assert.equal(oldLine([removed(0)], 29), 30);
  assert.equal(oldLine([{ start: 4, count: 1, oldCount: 3 }, added(6, 4)], 32), 30);
  assert.equal(oldLine([added(40, 2), removed(32)], 32), 32);
});

test('hunksOf reads counts of several digits on both sides', () => {
  assert.deepEqual(hunksOf('@@ -3,12 +4,15 @@\n'), [{ start: 4, count: 15, oldCount: 12 }]);
});

test('touches needs only one of several hunks in the window', () => {
  assert.equal(touches([added(1), added(10), added(90)], { line: 10, scope: 'line' }), true);
});

test('oldLine counts a hunk that ends just above the line, and none below it', () => {
  assert.equal(oldLine([added(10, 2)], 12), 10);
  assert.equal(oldLine([added(10, 2)], 13), 11);
  assert.equal(oldLine([added(10, 3)], 8), 8);
  assert.equal(oldLine([removed(40)], 32), 32);
});

const ID = 'a'.repeat(40);
const OTHER = 'b'.repeat(40);
const ZERO = '0'.repeat(40);

test('rawChanges reads each commit with its changes, and a path that looks like a header', () => {
  const text = [
    ID,
    `:100644 100755 ${ID} ${OTHER} M`,
    ':odd name\n',
    `:000000 100644 ${ZERO} ${OTHER} A`,
    OTHER,
    OTHER,
    `:100644 000000 ${ID} ${ZERO} D`,
    'gone',
    '',
  ].join('\0');
  assert.deepEqual(rawChanges(text), [
    [
      ID,
      [
        { status: 'M', path: ':odd name\n', before: { mode: '100644', id: ID }, after: { mode: '100755', id: OTHER } },
        { status: 'A', path: OTHER, before: null, after: { mode: '100644', id: OTHER } },
      ],
    ],
    [OTHER, [{ status: 'D', path: 'gone', before: { mode: '100644', id: ID }, after: null }]],
  ]);
  assert.deepEqual(rawChanges(''), []);
});

test('rawChanges gives null for a submodule side', () => {
  const [[, changes]] = rawChanges([ID, `:160000 160000 ${ID} ${OTHER} M`, 'sub', `:160000 100644 ${ID} ${OTHER} T`, 'x', ''].join('\0'));
  assert.deepEqual(changes, [
    { status: 'M', path: 'sub', before: null, after: null },
    { status: 'T', path: 'x', before: null, after: { mode: '100644', id: OTHER } },
  ]);
});

test('objectsOf reads data by its size, an empty object, and a missing one', () => {
  const out = Buffer.concat([
    buf(`${ID} blob 4\n`),
    Buffer.from([0xff, 0x0a, 0x00, 0x0a]),
    buf(`\n${OTHER} missing\n${ZERO} blob 0\n\n`),
  ]);
  assert.deepEqual(objectsOf(out), [
    [ID, Buffer.from([0xff, 0x0a, 0x00, 0x0a])],
    [OTHER, null],
    [ZERO, buf('')],
  ]);
  assert.deepEqual(objectsOf(buf('')), []);
});

test('treeEntries reads modes, types, names as bytes, and IDs of either size', () => {
  for (const size of [20, 32]) {
    const row = (mode, name, byte) => Buffer.concat([buf(`${mode} `), Buffer.from(name), Buffer.from([0]), Buffer.alloc(size, byte)]);
    const data = Buffer.concat([row('100644', 'a b', 0x00), row('40000', '\u00e9', 0x20), row('160000', 'sub', 0xab)]);
    assert.deepEqual(
      [...treeEntries(data, size)],
      [
        ['a b', { mode: '100644', type: 'blob', id: '00'.repeat(size) }],
        [Buffer.from('\u00e9').toString('latin1'), { mode: '40000', type: 'tree', id: '20'.repeat(size) }],
        ['sub', { mode: '160000', type: 'commit', id: 'ab'.repeat(size) }],
      ],
    );
  }
  assert.equal(treeEntries(buf(''), 20).size, 0);
});
