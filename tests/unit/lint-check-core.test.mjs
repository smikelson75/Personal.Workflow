import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  decodeBytes,
  encodeText,
  errorEntry,
  exitCode,
  firstLine,
  PACKAGES,
  parseArgs,
  resultOf,
  unusable,
  writeCause,
} from '../../language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs';

const EMPTY = { files: [], errors: [], unformatted: [], exceptions: [], settings: [] };

test('the packages are listed in the order they are reported', () => {
  assert.deepEqual(PACKAGES, [
    'eslint',
    '@eslint/js',
    'eslint-plugin-sonarjs',
    'globals',
    'prettier',
    'eslint-config-prettier',
  ]);
});

test('parseArgs reads the operation, the ref, and the paths', () => {
  assert.deepEqual(parseArgs(['check', '--']), { operation: 'check', at: null, paths: [] });
  assert.deepEqual(parseArgs(['fix', '--', 'a', 'b']), { operation: 'fix', at: null, paths: ['a', 'b'] });
  assert.deepEqual(parseArgs(['format', '--', '--at']), { operation: 'format', at: null, paths: ['--at'] });
  assert.deepEqual(parseArgs(['check', '--at', 'HEAD', '--', '--']), { operation: 'check', at: 'HEAD', paths: ['--'] });
});

test('parseArgs returns null for a usage error', () => {
  const lists = [
    [],
    ['--', 'a'],
    ['check'],
    ['check', 'a'],
    ['check', '--at'],
    ['check', '--at', '--'],
    ['check', '--at', '', '--'],
    ['check', '--at', 'HEAD', 'a'],
    ['format', '--at', 'HEAD', '--'],
    ['check', '--quiet', '--'],
  ];
  for (const argv of lists) assert.equal(parseArgs(argv), null, argv.join(' '));
});

test('errorEntry keeps a whole line of 0 or more and names an error without a rule', () => {
  const entry = (message) => errorEntry('a.mjs', { message: 'm', ...message });
  assert.deepEqual(entry({ line: 3, ruleId: 'no-var', severity: 1 }), {
    file: 'a.mjs',
    line: 3,
    rule: 'no-var',
    message: 'm',
  });
  for (const line of [undefined, -1, 1.5, '2']) assert.equal(entry({ line }).line, 0);
  assert.equal(entry({ line: 0 }).line, 0);
  assert.equal(entry({ ruleId: null, fatal: true }).rule, 'parse-error');
  assert.equal(entry({ ruleId: null }).rule, 'unused-directive');
});

test('firstLine is the first non-empty line without color codes', () => {
  assert.equal(firstLine(new Error('\n  \n \u001b[31mboom\u001b[39m \nmore')), 'boom');
  assert.equal(firstLine('plain'), 'plain');
  assert.equal(firstLine(new Error('')), '');
});

test('resultOf has no cause and unusable has only a cause', () => {
  const parts = { ...EMPTY, files: ['a'] };
  assert.deepEqual(resultOf(parts), { ...parts, cause: null });
  assert.deepEqual(unusable('why'), { ...EMPTY, cause: 'why' });
});

// Each character of `bytes` is one byte.
const BYTE_CASES = [
  ['plain ASCII', 'const a = 1;\n', 'const a = 1;\n'],
  ['valid multi-byte text', '\xc3\xa0 \xe2\x82\xac \xf0\x9f\x98\x80', '\u00e0 \u20ac \u{1f600}'],
  ['a BOM', '\xef\xbb\xbfa', '\ufeffa'],
  ['a lone invalid byte', 'a\xe9b', 'a\udc00b'],
  ['two invalid bytes in a row', '\xe9\xff', '\udc00\udc01'],
  ['a cut-off multi-byte sequence', '\xe2\x82 \xf0\x9f\x98', '\udc00 \udc01'],
  ['valid next to invalid bytes', '\xc3\xa0\xa0\xf0\x9f\x98\x80\x80', '\u00e0\udc00\u{1f600}\udc01'],
  ['an encoded surrogate, which is not valid', '\xed\xb3\xa9', '\udc00\udc01\udc02'],
  ['a valid three-byte character next to an invalid byte', '\xe2\x82\xac\xff', '\u20ac\udc00'],
  ['the lowest three-byte lead next to an invalid byte', '\xe0\xa0\x80\xff', '\u0800\udc00'],
  ['a U+FFFD that the file holds next to an invalid byte', '\xef\xbf\xbd\xff', '\ufffd\udc00'],
];

test('decodeBytes keeps each invalid sequence and encodeText writes it back', () => {
  for (const [name, raw, text] of BYTE_CASES) {
    const bytes = Buffer.from(raw, 'latin1');
    const decoded = decodeBytes(bytes);
    assert.equal(decoded.text, text, name);
    assert.deepEqual(encodeText(decoded.text, decoded.sequences), bytes, name);
  }
});

test('the text is as long as the UTF-8 read of cut-off, overlong, and encoded-surrogate bytes', () => {
  const lists = [
    '\xe2\x82',
    '\xf0\x9f',
    '\xf0\x9f\x98',
    '\xf0\x9f\x98a\xe2\x82\xe2\x82',
    '\xc0\x80',
    '\xe0\x80\x80',
    '\xf0\x80\x80\x80',
    '\xf4\x90\x80\x80',
    '\xed\xa0\x80',
    '\xed\xb3\xa9',
    '\xf5\x80\xc2',
  ];
  for (const raw of lists) {
    const bytes = Buffer.from(raw, 'latin1');
    const decoded = decodeBytes(bytes);
    assert.equal(decoded.text.length, bytes.toString('utf8').length, raw);
    assert.deepEqual(encodeText(decoded.text, decoded.sequences), bytes, raw);
  }
});

test('valid UTF-8 has no invalid sequences to hold', () => {
  assert.deepEqual(decodeBytes(Buffer.from('a \u00e0', 'utf8')), { text: 'a \u00e0', sequences: [] });
});

test('one sequence has one surrogate and two sequences have two', () => {
  const same = decodeBytes(Buffer.from('\xe2\x82 \xe2\x82', 'latin1'));
  assert.equal(same.text, '\udc00 \udc00');
  assert.equal(same.sequences.length, 1);
  const different = decodeBytes(Buffer.from('\xe2\x82 \xe2\x83', 'latin1'));
  assert.equal(different.text, '\udc00 \udc01');
  assert.equal(different.sequences.length, 2);
});

// `count` different cut-off four-byte sequences.
const cutOff = (count) =>
  Buffer.from(Array.from({ length: count }, (_, i) => [0xf1, 0x80 + Math.floor(i / 64), 0x80 + (i % 64)]).flat());

test('1024 distinct sequences are held and 1025 are not', () => {
  const bytes = cutOff(1024);
  const decoded = decodeBytes(bytes);
  assert.equal(decoded.sequences.length, 1024);
  assert.equal(decoded.text.at(-1), '\udfff');
  assert.deepEqual(encodeText(decoded.text, decoded.sequences), bytes);
  assert.equal(decodeBytes(cutOff(1025)), null);
});

test('writeCause names the first line of a write error', () => {
  assert.equal(writeCause(new Error('EPERM: denied\nsecond line')), 'prettier did not finish: EPERM: denied');
  assert.equal(writeCause(new Error('\u001b[31mlocked\u001b[39m')), 'prettier did not finish: locked');
});

test('exitCode is 1 with a cause, 2 with a miss, else 0', () => {
  assert.equal(exitCode(unusable('why')), 1);
  assert.equal(exitCode(resultOf({ ...EMPTY, errors: [{}] })), 2);
  assert.equal(exitCode(resultOf({ ...EMPTY, unformatted: ['a'] })), 2);
  assert.equal(exitCode(resultOf({ ...EMPTY, files: ['a'] })), 0);
});

test('parseArgs rejects an unknown operation and a ref that reads as an option', () => {
  assert.equal(parseArgs(['lint', '--', 'a']), null);
  assert.equal(parseArgs(['check', '--at', '--quiet', '--']), null);
});

test('firstLine names a thrown value that is not an error object', () => {
  assert.equal(firstLine(null), 'null');
  assert.equal(firstLine(undefined), 'undefined');
});
