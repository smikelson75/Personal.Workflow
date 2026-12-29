// Which files are unit suites, and which repo files a suite's source names by a
// static import, an `export ... from`, or a dynamic import of one plain string.
// Only code is read: comments, strings, template text, and regex literals are not.
import { posix } from 'node:path';

export function isUnitSuite(path) {
  if (!path.endsWith('.test.mjs')) return false;
  const folders = path.split('/').slice(0, -1);
  const tests = folders.indexOf('tests');
  return tests !== -1 && folders.includes('unit', tests + 1);
}

// Alternatives are ordered: space and comments, quoted string, word, multi-character punctuator, any other character.
const TOKEN_RE =
  /(\s+|\/\/[^\n\r\u2028\u2029]*|\/\*[\s\S]*?(?:\*\/|$))|('(?:\\[\s\S]|[^'\\\r\n])*'|"(?:\\[\s\S]|[^"\\\r\n])*")|([\p{ID_Continue}$#\u200C\u200D]+)|(\.\.\.|\+\+|--|[\s\S])/uy;
const REGEX_RE = /\/(?:\\.|\[(?:\\.|[^\]\\\r\n])*\]|[^/\\[\r\n])+\/[a-z]*/y;
const TEMPLATE_RE = /(?:\\[\s\S]|\$(?!\{)|[^`\\$])*(`|\$\{)?/y;
const KEYWORDS_BEFORE_REGEX = new Set(
  'await case default delete do else extends in instanceof new of return throw typeof void yield'.split(' '),
);
const KEYWORDS_BEFORE_HEAD = new Set(['await', 'for', 'if', 'while', 'with']);

function regexMayFollow(prev, beforePrev) {
  if (!prev) return true;
  // A `)` ends a value, unless it closes the head of a statement such as `if (...)`.
  if (prev.value === ')') return prev.closesHead;
  if (prev.type === 'punct') return ![']', '++', '--'].includes(prev.value);
  if (prev.type === 'template') return prev.value.endsWith('${');
  return prev.type === 'word' && KEYWORDS_BEFORE_REGEX.has(prev.value) && beforePrev?.value !== '.';
}

function tokenize(text) {
  const tokens = [];
  const braces = []; // one entry per open brace; true when it opened a template substitution
  const parens = []; // one entry per open parenthesis; true when it opened a statement head
  let pos = text.startsWith('#!') ? text.split('\n', 1)[0].length : 0;

  const matchAt = (re) => {
    re.lastIndex = pos;
    return re.exec(text);
  };
  const push = (type, value, extra) => {
    tokens.push({ type, value, ...extra });
    pos += value.length;
  };
  const readTemplate = () => {
    const m = matchAt(TEMPLATE_RE);
    if (m[1] === '${') braces.push(true);
    push('template', m[0]);
  };
  const readRegex = () => {
    if (text[pos] !== '/' || text[pos + 1] === '/' || text[pos + 1] === '*') return null;
    return regexMayFollow(tokens.at(-1), tokens.at(-2)) ? matchAt(REGEX_RE) : null;
  };
  const readPunct = (value) => {
    if (value === '(') parens.push(KEYWORDS_BEFORE_HEAD.has(tokens.at(-1)?.value));
    const closesHead = value === ')' && parens.pop() === true;
    const endsSubstitution = value === '}' && braces.pop() === true;
    if (value === '{') braces.push(false);
    push('punct', value, { closesHead });
    if (value === '`' || endsSubstitution) readTemplate();
  };

  while (pos < text.length) {
    const regex = readRegex();
    if (regex) {
      push('regex', regex[0]);
      continue;
    }
    const [value, trivia, string, word] = matchAt(TOKEN_RE);
    if (trivia) pos += value.length;
    else if (string) push('string', value);
    else if (word) push('word', value);
    else readPunct(value);
  }
  return tokens;
}

// The string token that names a module at token i, or null.
function specifierAt(tokens, i) {
  const { value } = tokens[i];
  if ((value !== 'import' && value !== 'from') || tokens[i - 1]?.value === '.') return null;
  const next = tokens[i + 1];
  if (next?.type === 'string') return next;
  const argument = tokens[i + 2];
  const isCall = value === 'import' && next?.value === '(' && argument?.type === 'string';
  return isCall && [')', ','].includes(tokens[i + 3]?.value) ? argument : null;
}

// The repo-relative path a specifier names from the suite, or null.
function resolveSpecifier(suite, specifier) {
  if (!/^\.\.?\//.test(specifier) || specifier.includes('\\')) return null;
  const encoded = specifier.split(/[?#]/, 1)[0];
  // Node refuses a percent-encoded path separator.
  if (/%(?:2f|5c)/i.test(encoded)) return null;
  let decoded;
  try {
    decoded = decodeURIComponent(encoded);
  } catch {
    return null;
  }
  const path = posix.join(posix.dirname(suite), decoded);
  return path === '..' || path.startsWith('../') ? null : path;
}

export function directImports(suite, source) {
  const tokens = tokenize(source);
  const paths = tokens.map((_token, i) => {
    const found = specifierAt(tokens, i);
    return found === null ? null : resolveSpecifier(suite, found.value.slice(1, -1));
  });
  return [...new Set(paths.filter((path) => path !== null))].sort();
}
