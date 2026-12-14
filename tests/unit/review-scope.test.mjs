import { test } from 'node:test';
import assert from 'node:assert/strict';
import { codePhase, excluded, oraclePaths } from '../../.github/skills/pull-work/scripts/review-scope-core.mjs';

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
