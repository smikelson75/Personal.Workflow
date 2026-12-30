// What the source of an ES module makes public and what it takes from other modules. Only code is read: comments,
// strings, template text, and regex literals are not. The tokenizer is a copy of the one in the `node-esm` mutation
// add-on, with a line per token, because `core/` must work without a Language Add-on.

// Alternatives are ordered: space and comments, quoted string, word, multi-character punctuator, any other character.
const TOKEN_RE =
  /(\s+|\/\/[^\n\r\u2028\u2029]*|\/\*[\s\S]*?(?:\*\/|$))|('(?:\\[\s\S]|[^'\\\r\n])*'|"(?:\\[\s\S]|[^"\\\r\n])*")|([\p{ID_Continue}$#\u200C\u200D]+)|(\.\.\.|\+\+|--|[\s\S])/uy;
const REGEX_RE = /\/(?:\\.|\[(?:\\.|[^\]\\\r\n])*\]|[^/\\[\r\n])+\/[a-z]*/y;
const TEMPLATE_RE = /(?:\\[\s\S]|\$(?!\{)|[^`\\$])*(`|\$\{)?/y;
const KEYWORDS_BEFORE_REGEX = new Set(
  'await case default delete do else extends in instanceof new of return throw typeof void yield'.split(' '),
);
const KEYWORDS_BEFORE_HEAD = new Set(['await', 'for', 'if', 'while', 'with']);
// Words that need an operand, so a line that ends in one goes on, and words that carry the line before them on.
const KEYWORDS_BEFORE_OPERAND = new Set('await delete in instanceof new of typeof void yield'.split(' '));
const KEYWORDS_AFTER_OPERAND = new Set(['in', 'instanceof', 'of']);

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
  let line = 1;

  const matchAt = (re) => {
    re.lastIndex = pos;
    return re.exec(text);
  };
  const advance = (value) => {
    pos += value.length;
    line += value.split('\n').length - 1;
  };
  const push = (type, value, extra) => {
    tokens.push({ type, value, line, ...extra });
    advance(value);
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
    if (trivia) advance(value);
    else if (string) push('string', value);
    else if (word) push('word', value);
    else readPunct(value);
  }
  return tokens;
}

const unquoted = (token) => (token.type === 'string' ? token.value.slice(1, -1) : token.value);

// A template substitution opens with the template text before it and closes with a `}`.
const opens = (token) =>
  (token.type === 'punct' && ['(', '[', '{'].includes(token.value)) ||
  (token.type === 'template' && token.value.endsWith('${'));
const closes = (token) => token.type === 'punct' && [')', ']', '}'].includes(token.value);

function endsOperand(token) {
  if (token.type === 'punct') return [')', ']', '}', '++', '--'].includes(token.value);
  if (token.type === 'word') return !KEYWORDS_BEFORE_OPERAND.has(token.value);
  return !token.value.endsWith('${');
}

// True when a new line ends the statement before token i without a `;`.
function lineEnds(tokens, i) {
  const token = tokens[i];
  const prev = tokens[i - 1];
  return (
    token.line > prev.line && token.type === 'word' && !KEYWORDS_AFTER_OPERAND.has(token.value) && endsOperand(prev)
  );
}

// The index of the `,`, `;`, closing bracket, or line end that ends the expression that starts at token i.
function skipExpression(tokens, start) {
  let depth = 0;
  for (let i = start; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (depth === 0 && (closes(token) || [',', ';'].includes(token.value) || (i > start && lineEnds(tokens, i)))) {
      return i;
    }
    if (opens(token)) depth += 1;
    else if (closes(token)) depth -= 1;
  }
  return tokens.length;
}

// One entry of an object or array pattern that starts at token i: `{ key, names, open, end }`. `key` is the property
// an object pattern reads, and `open` is true when the entry reads properties that are not named.
function readEntry(tokens, i, inObject) {
  const token = tokens[i];
  if (token.value === '...') {
    const rest = readPattern(tokens, i + 1);
    return { key: null, names: rest.names, open: true, end: rest.end };
  }
  if (!inObject) return { ...readPattern(tokens, i), key: null, open: false };
  const computed = token.value === '[';
  const afterKey = computed ? skipExpression(tokens, i + 1) + 1 : i + 1;
  const key = computed ? null : { name: unquoted(token), line: token.line };
  if (tokens[afterKey]?.value !== ':') {
    return { key, names: computed ? [] : [token.value], open: computed, end: afterKey };
  }
  const value = readPattern(tokens, afterKey + 1);
  return { key, names: value.names, open: computed, end: value.end };
}

// The binding pattern that starts at token i: the names it binds, the keys an object pattern reads, whether it reads
// more than those, and the index after it.
function readPattern(tokens, i) {
  const first = tokens[i]?.value;
  if (first !== '{' && first !== '[') {
    return { names: first === undefined ? [] : [first], keys: [], open: false, end: i + 1 };
  }
  const found = { names: [], keys: [], open: false };
  const closer = first === '{' ? '}' : ']';
  let at = i + 1;
  while (at < tokens.length && tokens[at].value !== closer) {
    if (tokens[at].value === ',') {
      at += 1;
      continue;
    }
    const entry = readEntry(tokens, at, first === '{');
    found.names.push(...entry.names);
    if (entry.key) found.keys.push(entry.key);
    found.open ||= entry.open;
    at = tokens[entry.end]?.value === '=' ? skipExpression(tokens, entry.end + 1) : entry.end;
  }
  return { ...found, end: at + 1 };
}

// The `a, b as c` list of the braces at token i: `{ items: [{ name, alias, line }], end }`.
function readList(tokens, i) {
  const items = [];
  let at = i + 1;
  while (at < tokens.length && tokens[at].value !== '}') {
    if (tokens[at].value === ',') {
      at += 1;
      continue;
    }
    const { line } = tokens[at];
    const name = unquoted(tokens[at]);
    const renamed = tokens[at + 1]?.value === 'as';
    items.push({ name, alias: renamed ? unquoted(tokens[at + 2]) : name, line });
    at += renamed ? 3 : 1;
  }
  return { items, end: at + 1 };
}

const addUse = (found, token, { name = null, line = token.line, dynamic = false } = {}) =>
  found.uses.push({ specifier: unquoted(token), name, line, dynamic });

// The names of the declarators that start at token i, after `const`, `let`, or `var`.
function declaredNames(tokens, i) {
  const pattern = readPattern(tokens, i);
  const end = tokens[pattern.end]?.value === '=' ? skipExpression(tokens, pattern.end + 1) : pattern.end;
  if (tokens[end]?.value !== ',') return pattern.names;
  return [...pattern.names, ...declaredNames(tokens, end + 1)];
}

function readExportList(tokens, i, found) {
  const { items, end } = readList(tokens, i);
  const from = tokens[end]?.value === 'from' ? tokens[end + 1] : null;
  for (const { name, alias, line } of items) {
    found.exports.add(alias);
    if (from) addUse(found, from, { name, line });
  }
}

function readExportStar(tokens, i, found) {
  const named = tokens[i + 1]?.value === 'as';
  const specifier = tokens[named ? i + 4 : i + 2];
  if (specifier?.type !== 'string') return;
  if (named) found.exports.add(unquoted(tokens[i + 2]));
  else found.stars.push(unquoted(specifier));
  addUse(found, specifier);
}

// The name of the function or class declared at token i.
function declarationName(tokens, i) {
  const keyword = tokens[i].value === 'async' ? i + 1 : i;
  return tokens[keyword + 1]?.value === '*' ? tokens[keyword + 2] : tokens[keyword + 1];
}

// Reads the `export` at token i. An object key of that name has none of these forms.
function readExport(tokens, i, found) {
  const next = tokens[i + 1]?.value;
  if (next === '{') readExportList(tokens, i + 1, found);
  else if (next === '*') readExportStar(tokens, i + 1, found);
  else if (next === 'default') found.exports.add('default');
  else if (['const', 'let', 'var'].includes(next)) {
    for (const name of declaredNames(tokens, i + 2)) found.exports.add(name);
  } else if (['function', 'class', 'async'].includes(next)) {
    found.exports.add(declarationName(tokens, i + 1).value);
  }
}

// Reads the static `import` at token i. A side-effect import takes no name, so it is no use.
function readImport(tokens, i, found) {
  let at = i + 1;
  const names = [];
  let namespace = null;
  if (tokens[at]?.type === 'word') {
    names.push({ name: 'default', line: tokens[at].line });
    at += tokens[at + 1]?.value === ',' ? 2 : 1;
  }
  if (tokens[at]?.value === '*') {
    namespace = at + 2;
    at += 3;
  } else if (tokens[at]?.value === '{') {
    const list = readList(tokens, at);
    names.push(...list.items);
    at = list.end;
  }
  const specifier = tokens[at + 1];
  if (tokens[at]?.value !== 'from' || specifier?.type !== 'string') return;
  for (const { name, line } of names) addUse(found, specifier, { name, line });
  if (namespace === null) return;
  addUse(found, specifier);
  found.bindings.push({ specifier: unquoted(specifier), at: namespace });
}

// The index after the call `import('...')` at token i, or null when it has not one plain string argument.
function dynamicEnd(tokens, i) {
  if (tokens[i + 1]?.value !== '(' || tokens[i + 2]?.type !== 'string') return null;
  if (tokens[i + 3]?.value === ')') return i + 4;
  return tokens[i + 3]?.value === ',' && tokens[i + 4]?.value === ')' ? i + 5 : null;
}

// The index after the bracket that closes the one opened at token i.
function afterGroup(tokens, i) {
  let depth = 0;
  for (let at = i; at < tokens.length; at += 1) {
    if (opens(tokens[at])) depth += 1;
    else if (closes(tokens[at])) depth -= 1;
    if (depth === 0) return at + 1;
  }
  return tokens.length;
}

// True when the value of an expression is complete before token i.
function valueEnds(tokens, i) {
  const token = tokens[i];
  if (token === undefined || [';', ',', ')', '}'].includes(token.value)) return true;
  return token.line > tokens[i - 1].line && !['.', '(', '[', '?'].includes(token.value);
}

function openingBrace(tokens, close) {
  let depth = 0;
  for (let i = close; i >= 0; i -= 1) {
    if (closes(tokens[i])) depth += 1;
    else if (opens(tokens[i])) depth -= 1;
    if (depth === 0) return i;
  }
  return -1;
}

// What `const ... = await import(...)` before token i binds: `{ namespace: index }`, `{ keys }`, or null when the
// module is used whole.
function boundBy(tokens, i, end) {
  if (tokens[i - 1]?.value !== 'await' || tokens[i - 2]?.value !== '=') return null;
  const target = tokens[i - 3];
  if (target?.value === '}') {
    const start = openingBrace(tokens, i - 3);
    if (tokens[start - 1]?.value !== 'const' || !valueEnds(tokens, end)) return null;
    const { keys, open } = readPattern(tokens, start);
    return open ? null : { keys };
  }
  if (target?.type !== 'word' || tokens[i - 4]?.value !== 'const') return null;
  const caught = tokens[end]?.value === '.' && tokens[end + 1]?.value === 'catch';
  const after = caught ? afterGroup(tokens, end + 2) : end;
  return valueEnds(tokens, after) ? { namespace: i - 3 } : null;
}

function readDynamic(tokens, i, found) {
  const end = dynamicEnd(tokens, i);
  if (end === null) return;
  const specifier = tokens[i + 2];
  const bound = boundBy(tokens, i, end);
  if (bound?.keys) {
    for (const { name, line } of bound.keys) addUse(found, specifier, { name, line, dynamic: true });
    return;
  }
  addUse(found, specifier, { dynamic: true });
  if (bound) found.bindings.push({ specifier: unquoted(specifier), at: bound.namespace });
}

// The token of the member that token i of a namespace name reads, null when it is used in another way, and undefined
// when the token is not the namespace.
function memberAt(tokens, i) {
  const prev = tokens[i - 1]?.value;
  const next = tokens[i + 1]?.value;
  // A property of another object, or an object key.
  if (prev === '.' || (next === ':' && ['{', ','].includes(prev))) return undefined;
  const dot = next === '?' ? i + 2 : i + 1;
  const isRead = tokens[dot]?.value === '.' && tokens[dot + 1]?.type === 'word';
  return isRead ? tokens[dot + 1] : null;
}

// How the namespace bound at token `at` is used. `bound` holds the tokens that bind a namespace, which use none.
function namespaceUse(tokens, { specifier, at }, bound) {
  const name = tokens[at].value;
  const members = [];
  let escapes = false;
  tokens.forEach((token, i) => {
    if (token.type !== 'word' || token.value !== name || bound.has(i)) return;
    const member = memberAt(tokens, i);
    if (member === null) escapes = true;
    else if (member) members.push({ name: member.value, line: member.line });
  });
  return { specifier, members, escapes };
}

// `{ line, end }` for each word that a `(` follows: the line of the word and the line of the matching `)`.
export function callSpans(source) {
  const tokens = tokenize(source);
  return tokens.flatMap((token, i) =>
    token.type === 'word' && tokens[i + 1]?.value === '('
      ? [{ line: token.line, end: tokens[afterGroup(tokens, i + 1) - 1].line }]
      : [],
  );
}

// `{ exports, stars, uses, namespaces }` of a module's source. `exports` holds each public name once, in file order,
// `stars` the specifiers of `export * from`, and `uses` `{ specifier, name, line, dynamic }`, where `name` is null for
// a whole module. `namespaces` holds `{ specifier, members, escapes }` for each name bound to a whole module.
export function readModule(source) {
  const tokens = tokenize(source);
  const found = { exports: new Set(), stars: [], uses: [], bindings: [] };
  tokens.forEach((token, i) => {
    if (token.type !== 'word' || tokens[i - 1]?.value === '.') return;
    if (token.value === 'export') readExport(tokens, i, found);
    else if (token.value !== 'import') return;
    else if (tokens[i + 1]?.value === '(') readDynamic(tokens, i, found);
    else readImport(tokens, i, found);
  });
  const bound = new Set(found.bindings.map(({ at }) => at));
  return {
    exports: [...found.exports],
    stars: found.stars,
    uses: found.uses,
    namespaces: found.bindings.map((binding) => namespaceUse(tokens, binding, bound)),
  };
}
