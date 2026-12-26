// Pure rules of the lint script: its arguments, its file texts, its error entries, its result, and its exit code.
import { isUtf8 } from 'node:buffer';
import { stripVTControlCharacters } from 'node:util';

export const PACKAGES = [
  'eslint',
  '@eslint/js',
  'eslint-plugin-sonarjs',
  'globals',
  'prettier',
  'eslint-config-prettier',
];

const OPERATIONS = ['check', 'fix', 'format'];

const isRef = (value) => typeof value === 'string' && value !== '' && !value.startsWith('-');

// `check|fix|format [--at <ref>] -- [<path>...]`, with `--at` for `check` only. Returns null for any other list.
export function parseArgs(argv) {
  const [operation, ...rest] = argv;
  if (!OPERATIONS.includes(operation)) return null;
  let at = null;
  if (rest[0] === '--at') {
    if (operation !== 'check' || !isRef(rest[1])) return null;
    at = rest[1];
    rest.splice(0, 2);
  }
  if (rest[0] !== '--') return null;
  return { operation, at, paths: rest.slice(1) };
}

// A text that gives back the bytes of a file and is as long as their UTF-8 read: where that read has one U+FFFD
// for invalid bytes, the text has one lone low surrogate that stands for those bytes. Each distinct invalid
// sequence of a file has its own surrogate. Valid UTF-8 never decodes to a lone surrogate.
const FIRST_SURROGATE = 0xdc00;
const SURROGATE_COUNT = 0x400;
// With the u flag, a surrogate that is half of a pair does not match.
const SURROGATE = /([\udc00-\udfff])/u;

// The length of the UTF-8 sequence that starts with a byte.
function sequenceLength(lead) {
  if (lead >= 0xf0) return 4;
  if (lead >= 0xe0) return 3;
  return lead >= 0xc0 ? 2 : 1;
}

// The number of invalid bytes from `at` that the UTF-8 read gives one U+FFFD: at most 3.
function invalidLength(bytes, at) {
  let length = 3;
  while (length > 1 && bytes.toString('utf8', at, at + length) !== '\ufffd') length -= 1;
  return length;
}

// Returns null for bytes with more distinct invalid sequences than there are surrogates.
export function decodeBytes(bytes) {
  if (isUtf8(bytes)) return { text: bytes.toString('utf8'), sequences: [] };
  const sequences = [];
  const surrogates = new Map();
  let text = '';
  let at = 0;
  while (at < bytes.length) {
    const length = sequenceLength(bytes[at]);
    const character = bytes.subarray(at, at + length);
    if (character.length === length && isUtf8(character)) {
      text += character.toString('utf8');
      at += length;
      continue;
    }
    const sequence = bytes.subarray(at, at + invalidLength(bytes, at));
    const key = sequence.toString('hex');
    if (!surrogates.has(key)) {
      if (sequences.length === SURROGATE_COUNT) return null;
      surrogates.set(key, String.fromCharCode(FIRST_SURROGATE + sequences.length));
      sequences.push(sequence);
    }
    text += surrogates.get(key);
    at += sequence.length;
  }
  return { text, sequences };
}

export function encodeText(text, sequences) {
  // The split puts each lone surrogate at an odd index.
  const parts = text.split(SURROGATE);
  return Buffer.concat(
    parts.map((part, index) =>
      index % 2 === 1 ? sequences[part.charCodeAt(0) - FIRST_SURROGATE] : Buffer.from(part, 'utf8')
    )
  );
}

// The result entry of one ESLint message.
export function errorEntry(file, message) {
  const { line, ruleId, fatal } = message;
  const unnamed = fatal === true ? 'parse-error' : 'unused-directive';
  return {
    file,
    line: Number.isInteger(line) && line >= 0 ? line : 0,
    rule: ruleId || unnamed,
    message: message.message,
  };
}

export function firstLine(error) {
  const text = stripVTControlCharacters(String(error?.message ?? error));
  const line = text.split(/\r?\n/).find((candidate) => candidate.trim() !== '');
  return line === undefined ? '' : line.trim();
}

// The cause of a run that could not write a covered file, from the write error.
export const writeCause = (error) => `prettier did not finish: ${firstLine(error)}`;

export const resultOf = ({ files, errors, unformatted, exceptions, settings }) => ({
  files,
  errors,
  unformatted,
  exceptions,
  settings,
  cause: null,
});

export const unusable = (cause) => ({
  files: [],
  errors: [],
  unformatted: [],
  exceptions: [],
  settings: [],
  cause,
});

export function exitCode({ errors, unformatted, cause }) {
  if (cause !== null) return 1;
  return errors.length + unformatted.length > 0 ? 2 : 0;
}
