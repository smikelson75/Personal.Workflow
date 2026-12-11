// Rewrites the relative references in a test suite that /retire-product moves to another folder.
// Only code is matched: text inside comments, strings, template text, and regex literals is left alone.
import { posix } from 'node:path';

export class SuitePathError extends Error {
  constructor({ literal, target, line }) {
    super(`cannot rewrite ${literal} on line ${line}: ${target}`);
    this.literal = literal;
    this.target = target;
    this.line = line;
  }
}

// Alternatives are ordered: trivia, quoted string, word, multi-character punctuator, any other character.
const TOKEN_RE =
  /(\s+|\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$))|('(?:\\[\s\S]|[^'\\\r\n])*'|"(?:\\[\s\S]|[^"\\\r\n])*")|([\p{ID_Continue}$#‌‍]+)|(\.\.\.|\+\+|--|[\s\S])/uy;
const REGEX_RE = /\/(?:\\.|\[(?:\\.|[^\]\\\r\n])*\]|[^/\\[\r\n])+\/[a-z]*/y;
const TEMPLATE_RE = /(?:\\[\s\S]|\$(?!\{)|[^`\\$])*(`|\$\{)?/y;
const KEYWORDS_BEFORE_REGEX = new Set(
  'await case delete do else in instanceof new of return throw typeof void yield'.split(' '),
);

function regexMayFollow(prev, beforePrev) {
  if (!prev) return true;
  if (prev.type === 'punct') return ![')', ']', '++', '--'].includes(prev.value);
  return prev.type === 'word' && KEYWORDS_BEFORE_REGEX.has(prev.value) && beforePrev?.value !== '.';
}

function tokenize(text) {
  const tokens = [];
  const braces = []; // one entry per open brace; true when it opened a template substitution
  let pos = text.startsWith('#!') ? text.split('\n', 1)[0].length : 0;

  const matchAt = (re) => {
    re.lastIndex = pos;
    return re.exec(text);
  };
  const push = (type, value) => {
    tokens.push({ type, value, start: pos, end: pos + value.length });
    pos += value.length;
  };
  const readTemplate = () => {
    const m = matchAt(TEMPLATE_RE);
    if (m[1] === '${') braces.push(true);
    push('template', m[0]);
  };

  while (pos < text.length) {
    if (text[pos] === '/' && text[pos + 1] !== '/' && text[pos + 1] !== '*') {
      const regex = regexMayFollow(tokens.at(-1), tokens.at(-2)) ? matchAt(REGEX_RE) : null;
      if (regex) {
        push('regex', regex[0]);
        continue;
      }
    }
    const [value, trivia, string, word] = matchAt(TOKEN_RE);
    if (trivia) {
      pos += value.length;
    } else if (string) {
      push('string', value);
    } else if (word) {
      push('word', value);
    } else if (value === '`') {
      push('punct', value);
      readTemplate();
    } else if (value === '}' && braces.pop()) {
      push('punct', value);
      readTemplate();
    } else {
      if (value === '{') braces.push(false);
      push('punct', value);
    }
  }
  return tokens;
}

const IMPORT_META_DIRNAME = ['import', '.', 'meta', '.', 'dirname'];
const DIRNAME_BASES = [
  IMPORT_META_DIRNAME,
  ['__dirname'],
  ['dirname', '(', 'fileURLToPath', '(', 'import', '.', 'meta', '.', 'url', ')', ')'],
];

// Returns the string tokens of every reference, as { form, literals, cjs }.
// form is 'specifier', 'join', or 'resolve'. cjs marks require and require.resolve specifiers,
// which may name a file without its extension.
function findReferences(tokens) {
  const is = (i, ...values) => values.every((v, k) => tokens[i + k]?.value === v);
  const isString = (i) => tokens[i]?.type === 'string';
  const isArgument = (i) => isString(i) && (is(i + 1, ',') || is(i + 1, ')'));
  const refs = [];
  const specifier = (token, cjs = false) => {
    const value = token.value.slice(1, -1);
    if (value === '.' || value === '..' || /^\.\.?\//.test(value)) {
      refs.push({ form: 'specifier', literals: [token], cjs });
    }
  };

  for (let i = 0; i < tokens.length; i++) {
    const { value } = tokens[i];
    const member = tokens[i - 1]?.value === '.';
    if ((value === 'from' || value === 'import') && !member && isString(i + 1)) {
      specifier(tokens[i + 1]);
    } else if (value === 'import' && !member && is(i + 1, '(') && isArgument(i + 2)) {
      specifier(tokens[i + 2]);
    } else if (value === 'require' && !member && is(i + 1, '(') && isArgument(i + 2)) {
      specifier(tokens[i + 2], true);
    } else if (
      value === 'resolve' &&
      is(i - 2, 'require', '.') &&
      tokens[i - 3]?.value !== '.' &&
      is(i + 1, '(') &&
      isArgument(i + 2)
    ) {
      specifier(tokens[i + 2], true);
    } else if (
      is(i, 'new', 'URL', '(') &&
      isString(i + 3) &&
      is(i + 4, ',', 'import', '.', 'meta', '.', 'url') &&
      (is(i + 10, ')') || is(i + 10, ',', ')'))
    ) {
      specifier(tokens[i + 3]);
    } else if ((value === 'resolve' || value === 'join') && is(i + 1, '(')) {
      const base = DIRNAME_BASES.find((parts) => is(i + 2, ...parts));
      if (!base) continue;
      const literals = [];
      for (let j = i + 2 + base.length; is(j, ',') && isArgument(j + 1); j += 2) {
        literals.push(tokens[j + 1]);
      }
      if (literals.length > 0) refs.push({ form: value, literals });
    }
  }
  return refs;
}

const coversPath = (parent, child) => child === parent || child.startsWith(`${parent}/`);
const trimSlash = (path) => path.replace(/\/+$/, '');

function trackedFolders(tracked) {
  const folders = new Set(['.']);
  for (const file of tracked) {
    for (let dir = posix.dirname(file); !folders.has(dir); dir = posix.dirname(dir)) folders.add(dir);
  }
  return folders;
}

// The extensions a require or require.resolve literal may leave off, in lookup order.
const CJS_EXTENSIONS = ['.js', '.json', '.node'];

// A tracked file wins over a folder of the same name, so a literal with no extension resolves to its file.
function resolveCjsFile(target, tracked) {
  if (tracked.has(target)) return target;
  return CJS_EXTENSIONS.map((ext) => `${target}${ext}`).find((file) => tracked.has(file)) ?? target;
}

// The path a reference names, from the file that holds it. `file` is `target` unless a CommonJS extension was left off.
function resolveReference({ literals, cjs }, fromPath, tracked) {
  const values = literals.map((t) => t.value.slice(1, -1));
  const target = trimSlash(posix.normalize(posix.join(posix.dirname(fromPath), ...values)));
  const file = cjs ? resolveCjsFile(target, tracked) : target;
  return { values, target, file };
}

const lineOf = (text, index) => text.slice(0, index).split('\n').length;

export function listReferences(text, { fromPath, tracked }) {
  const refs = [];
  for (const ref of findReferences(tokenize(text))) {
    const { file } = resolveReference(ref, fromPath, tracked);
    if (tracked.has(file)) refs.push({ target: file, line: lineOf(text, ref.literals[0].start) });
  }
  return refs;
}

export function rewriteSuitePaths(text, { fromPath, toPath, moves, dropped, tracked, oracles }) {
  const folders = trackedFolders(tracked);
  const edits = [];

  for (const ref of findReferences(tokenize(text))) {
    const { form, literals } = ref;
    const { values, target, file } = resolveReference(ref, fromPath, tracked);
    const literal = values.join('/');
    const isFile = tracked.has(file);
    if (!isFile && !folders.has(target)) continue;

    const movedFolder = !isFile && oracles.some((o) => coversPath(trimSlash(o), target));
    if (dropped.has(file) || movedFolder) {
      throw new SuitePathError({ literal, target: file, line: lineOf(text, literals[0].start) });
    }

    // A moved file keeps its extension. An unmoved file leaves the literal at the extensionless target.
    const destination = moves.get(file) ?? target;
    const rel = posix.relative(posix.dirname(toPath), destination);
    const quote = literals[0].value[0];
    const quoted = (value) => `${quote}${value.replaceAll(quote, `\\${quote}`)}${quote}`;
    let replacement;
    if (form === 'specifier') {
      let path = rel.startsWith('../') ? rel : `./${rel}`;
      const keepsSlash = literal === '.' || literal === '..' || literal.endsWith('/');
      if (keepsSlash && !path.endsWith('/')) path += '/';
      replacement = quoted(path);
    } else {
      const segments = rel === '' ? ['.'] : rel.split('/');
      if (form === 'join' && values.at(-1).endsWith('/')) segments[segments.length - 1] += '/';
      replacement = segments.map(quoted).join(', ');
    }
    edits.push({ start: literals[0].start, end: literals.at(-1).end, replacement });
  }

  let out = text;
  for (const { start, end, replacement } of edits.reverse()) {
    out = out.slice(0, start) + replacement + out.slice(end);
  }
  return out;
}
