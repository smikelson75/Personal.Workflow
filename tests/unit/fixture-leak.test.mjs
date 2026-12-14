import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  cardSection,
  isContractLiteral,
  isTestFile,
  scanPath,
} from '../../.github/skills/pull-work/scripts/fixture-leak.mjs';

test('a literal with a flag token, a path separator, a file name, an identifier or a labelled prefix is a contract string', () => {
  for (const lit of [
    'run --diff-filter=AMR now',
    '-x marker',
    'reports/mutation.log',
    'a\\b',
    'stryker.config.json',
    'MUTATION_CONFIG_KEY',
    'stop reason: missing card',
  ]) {
    assert.equal(isContractLiteral(lit), true, lit);
  }
});

test('a plain sentence of fixture data is not a contract string', () => {
  assert.equal(isContractLiteral('Alice Example total'), false);
  assert.equal(isContractLiteral('hello there, friend'), false);
  assert.equal(isContractLiteral('3 apples'), false);
});

test('isTestFile matches test and spec names and test directories only', () => {
  assert.equal(isTestFile('src/total.test.mjs'), true);
  assert.equal(isTestFile('src/total.spec.ts'), true);
  assert.equal(isTestFile('tests/x.mjs'), true);
  assert.equal(isTestFile('src/__tests__/y.mjs'), true);
  assert.equal(isTestFile('src\\test\\z.mjs'), true);
  assert.equal(isTestFile('src/total.mjs'), false);
  assert.equal(isTestFile('src/testing/total.mjs'), false);
});

test('cardSection returns the lines from the card heading up to the next level-two heading', () => {
  const phase = '# P1\n\n## S02 - first\n\n- Goal: one.\n\n## S03 - second\n\n- Goal: two.\n';
  assert.equal(cardSection(phase, 'S02'), '## S02 - first\n\n- Goal: one.\n');
  assert.equal(cardSection(phase, 'S03'), '## S03 - second\n\n- Goal: two.\n');
  assert.equal(cardSection(phase, 'S09'), '');
});

test('a literal with a flag token only counts when the token is one or two dashes then a letter', () => {
  assert.equal(isContractLiteral('call it with --force please'), true);
  assert.equal(isContractLiteral('call it with -f please'), true);
  assert.equal(isContractLiteral('call it with ---f please'), false);
  assert.equal(isContractLiteral('call it with -5 please'), false);
  assert.equal(isContractLiteral('call it with - please'), false);
  assert.equal(isContractLiteral('call it with a-b please'), false);
});

test('a file name is one unspaced word, a dot and an extension', () => {
  assert.equal(isContractLiteral('2024-report.csv'), true);
  assert.equal(isContractLiteral('3d-model.stl'), true);
  assert.equal(isContractLiteral('2024 report.csv'), false);
  assert.equal(isContractLiteral('2024-report.csv extra'), false);
  assert.equal(isContractLiteral('2024-report.csv!'), false);
  assert.equal(isContractLiteral('2024abcd'), false);
  assert.equal(isContractLiteral('2024-report.'), false);
  assert.equal(isContractLiteral('.env'), false);
});

test('an identifier starts with a letter or underscore and continues with word characters, dots and dashes', () => {
  assert.equal(isContractLiteral('Build-step_2'), true);
  assert.equal(isContractLiteral('_lead'), true);
  assert.equal(isContractLiteral('v1.2.3-rc'), true);
  assert.equal(isContractLiteral('trailing!'), false);
  assert.equal(isContractLiteral('1abc2'), false);
  assert.equal(isContractLiteral('two words'), false);
});

test('a labelled message is a letters-and-spaces label, a colon and a space', () => {
  assert.equal(isContractLiteral('Error: something broke here'), true);
  assert.equal(isContractLiteral('Re-run: nothing changed'), true);
  assert.equal(isContractLiteral('Note:no space after colon'), false);
  assert.equal(isContractLiteral('3 apples: and pears'), false);
  assert.equal(isContractLiteral(' lead space: and more'), false);
  assert.equal(isContractLiteral('1st place: winner'), false);
});

test('isTestFile reads only directory segments as test directories, and any matching one', () => {
  assert.equal(isTestFile('src/tests'), false);
  assert.equal(isTestFile('tests/src/x.mjs'), true);
  assert.equal(isTestFile('src/tests/deep/x.mjs'), true);
  assert.equal(isTestFile('src/mytests/x.mjs'), false);
});

test('cardSection finds a card on the first line and returns nothing when the phase has no card heading', () => {
  assert.equal(cardSection('## S02 - first\nbody', 'S02'), '## S02 - first\nbody');
  assert.equal(cardSection('# P1\nplain\nlast', 'S01'), '');
  assert.equal(cardSection('## S02 - first\r\nbody\r\n## S03 - next\r\nx', 'S02'), '## S02 - first\nbody');
});

test('cardSection matches a whole card id followed by a space', () => {
  assert.equal(cardSection('## S021 - other\nx', 'S02'), '');
  assert.equal(cardSection('### S02 - nested\nx', 'S02'), '');
});

test('scanPath gives the path relative to the working folder when the file is inside it, else the path as given', () => {
  const cwd = join(tmpdir(), 'scan-path-cwd');
  const inside = join(cwd, 'src', '..', 'src', 'x.mjs');
  assert.equal(scanPath(inside, cwd), join('src', 'x.mjs'));
  assert.equal(scanPath(join('src', '..', 'src', 'x.mjs'), cwd), join('src', 'x.mjs'));
  const outside = join(tmpdir(), 'scan-path-other', '..', 'scan-path-other', 'f.mjs');
  assert.equal(scanPath(outside, cwd), outside);
  assert.equal(scanPath(join('..', 'scan-path-other', 'f.mjs'), cwd), join('..', 'scan-path-other', 'f.mjs'));
});

test('scanPath returns the path as given when it is the working folder itself', () => {
  const cwd = join(tmpdir(), 'scan-path-cwd');
  const same = join(cwd, 'sub', '..');
  assert.equal(scanPath(same, cwd), same);
  assert.equal(scanPath(cwd, cwd), cwd);
});

test('scanPath returns the path as given for another drive', { skip: process.platform !== 'win32' }, () => {
  const other = 'D:/scan-path/../scan-path/f.mjs';
  assert.equal(scanPath(other, 'C:\\scan-path-cwd'), other);
});
