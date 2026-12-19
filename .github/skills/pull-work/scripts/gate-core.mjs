// Pure command text helpers for fix-Card `Done when` lines: tokenize, scope a suite to paths, force TAP.

const TAP_OPTION = '--test-reporter=tap';
const REPORTER_FLAGS = ['--test-reporter', '--test-reporter-destination'];
const BARE_PATH = /^[A-Za-z0-9._/@+-]+$/;
// Node options whose value may be the next token.
const NODE_VALUE_OPTIONS = [
  '--import',
  '--require',
  '-r',
  '--loader',
  '--experimental-loader',
  '--env-file',
  '--test-name-pattern',
  '--test-skip-pattern',
  '--test-shard',
  '--test-coverage-include',
  '--test-coverage-exclude',
  '--env-file-if-exists',
  '--test-global-setup',
  '--experimental-config-file',
  '--watch-path',
  '--localstorage-file',
];
// Node options that take no value, so the token after one is the script.
const NODE_FLAG_OPTIONS = [
  '--enable-source-maps',
  '--expose-gc',
  '--inspect',
  '--inspect-brk',
  '--inspect-wait',
  '--watch',
  '--watch-preserve-output',
  '--preserve-symlinks',
  '--preserve-symlinks-main',
  '--throw-deprecation',
  '--pending-deprecation',
  '--trace-deprecation',
  '--trace-warnings',
  '--trace-uncaught',
  '--trace-exit',
  '--permission',
  '--cpu-prof',
  '--heap-prof',
  '--experimental-strip-types',
  '--experimental-transform-types',
  '--experimental-vm-modules',
  '--experimental-test-coverage',
  '--experimental-test-module-mocks',
  '--test-only',
  '--test-force-exit',
  '--test-update-snapshots',
];

// Tokens split on whitespace outside double quotes. `raw` is the original text, `text` has no quotes,
// and `quoted` marks a token that opens with a quote, so `--name="value"` is still an option.
export function scan(command) {
  return (command.match(/(?:"[^"]*(?:"|$)|[^\s"])+/g) ?? []).map((raw) => ({
    raw,
    text: raw.replaceAll('"', ''),
    quoted: raw.startsWith('"'),
  }));
}

export function tokenize(command) {
  return scan(command).map(({ text, quoted }) => ({ text, quoted }));
}

const isPathLike = ({ text, quoted }) => quoted || (!text.startsWith('-') && /[/\\*.]/.test(text));

const isNodeProgram = (token) => ['node', 'node.exe'].includes(token?.text.split(/[/\\]/).pop());

const isNoValueFlag = (text) => text.startsWith('--no-') || NODE_FLAG_OPTIONS.includes(text);

// Token 0 plus each following token up to the one that ends the runner prefix. For a Node program an option
// token never ends it, and the token after `--` always does. Otherwise the first path-like token ends it unless
// it is a Node option's value. Before `--test` any option written without `=` may take a value, except a flag;
// elsewhere only the listed ones do.
export function prefixOf(tokens) {
  const node = isNodeProgram(tokens[0]);
  const testAt = tokens.findIndex((token) => token.text === '--test');
  const isValue = (index) => {
    const { text } = tokens[index - 1];
    if (index >= testAt) return NODE_VALUE_OPTIONS.includes(text);
    return text.startsWith('-') && !text.includes('=') && !isNoValueFlag(text);
  };
  const endsPrefix = (token, index) => {
    if (index === 0) return false;
    if (!node) return isPathLike(token);
    if (tokens[index - 1].text === '--') return true;
    if (token.text.startsWith('-')) return false;
    return isPathLike(token) && !isValue(index);
  };
  const end = tokens.findIndex(endsPrefix);
  return end === -1 ? tokens : tokens.slice(0, end);
}

export function isNodeRunner(tokens) {
  return isNodeProgram(tokens[0]) && prefixOf(tokens).some((token) => token.text === '--test');
}

// A `$` or backtick is live inside double quotes, so such a path takes single quotes instead.
const quotePath = (path) => (/[$`]/.test(path) ? `'${path}'` : `"${path}"`);

// A `"` cannot be quoted in either shell; a `'` cannot be quoted when `$` or a backtick would also need quoting.
const unquotable = (path) => path.includes('"') || (path.includes("'") && /[$`]/.test(path));

// `path` as a command argument, quoted only when it needs it. Throws when no quoting works in both shells.
export function quoteArg(path) {
  if (unquotable(path)) throw new Error(`cannot quote ${path} for both POSIX sh and PowerShell`);
  return BARE_PATH.test(path) ? path : quotePath(path);
}

function scopeSegment(segment, paths, { select, isDir }) {
  const tokens = scan(segment);
  const node = isNodeRunner(tokens);
  const scoped = paths.map((path) =>
    node && (path.endsWith('/') || isDir?.(path)) ? `${path.replace(/\/+$/, '')}/**/*.test.mjs` : path,
  );
  const printed = [...new Set(scoped)].map(quoteArg);
  return [
    ...prefixOf(tokens).map((token) => token.raw),
    ...(select ? [select] : []),
    ...printed,
  ].join(' ');
}

// Scopes the last Node-runner segment of a chain, or its last segment when none is a Node runner.
// Other Node-runner segments are dropped; the rest keep their text. `select` goes right after the runner prefix.
export function scopeCommand(suite, paths, { select = '', isDir } = {}) {
  const parts = segments(suite);
  const node = parts.map((part) => isNodeRunner(scan(part)));
  const target = node.includes(true) ? node.lastIndexOf(true) : parts.length - 1;
  return parts
    .flatMap((part, index) => {
      if (index === target) return [scopeSegment(part, paths, { select, isDir })];
      return node[index] ? [] : [part];
    })
    .join(' && ');
}

// True when any segment of the chain runs the Node test runner.
export function hasNodeRunner(command) {
  return segments(command).some((part) => isNodeRunner(scan(part)));
}

// Segments of a `a && b` chain; an `&&` inside double quotes does not split.
export function segments(command) {
  const parts = [''];
  for (const piece of command.split(/("[^"]*(?:"|$))/)) {
    const [head, ...rest] = piece.startsWith('"') ? [piece] : piece.split(' && ');
    parts[parts.length - 1] += head;
    parts.push(...rest);
  }
  return parts;
}

function withoutReporters(tokens) {
  const kept = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const [flag] = tokens[i].text.split('=', 1);
    if (!REPORTER_FLAGS.includes(flag)) kept.push(tokens[i]);
    else if (tokens[i].text === flag) i += 1; // the value is the next token
  }
  return kept;
}

function tapSegment(segment) {
  // Reporters go first so that a reporter value holding a path cannot end the prefix early.
  const tokens = withoutReporters(scan(segment));
  if (!isNodeRunner(tokens)) return segment;
  const words = tokens.map((token) => token.raw);
  words.splice(tokens.findIndex((token) => token.text === '--test') + 1, 0, TAP_OPTION);
  return words.join(' ');
}

export function withTap(command) {
  return segments(command).map(tapSegment).join(' && ');
}

// A Card runs from its `## <id> - ` line to the next `## ` line. Returns undefined when there is no such Card,
// null when the Card has no `Done when` line, else the text of that line.
export function cardDoneWhen(phaseText, id) {
  const lines = phaseText.split(/\r?\n/);
  const start = lines.findIndex((line) => line.startsWith(`## ${id} - `));
  if (start === -1) return undefined;
  const next = lines.findIndex((line, index) => index > start && line.startsWith('## '));
  const body = lines.slice(start + 1, next === -1 ? lines.length : next);
  const found = body.map((line) => /^- \*\*Done when:\*\* (.*)$/s.exec(line)).find((match) => match !== null);
  return found ? found[1] : null;
}

const PLACEHOLDER = '{regression-exclude}';

// Removes the whole exclusion option: the Harness spelling of it when the command holds that text, else the
// placeholder's token, plus the option flag before it when the token is only that flag's value.
function withoutExclusion(command, excludeSpan) {
  if (!command.includes(PLACEHOLDER)) return command;
  const form = excludeSpan?.replaceAll(/<regex>|<ids>/g, PLACEHOLDER);
  if (form !== undefined && command.includes(form)) {
    const parts = command.split(form);
    return parts.map((part, i) => (i < parts.length - 1 ? part.trimEnd() : part)).join('');
  }
  const tokens = scan(command);
  const holds = (token) => token?.text.includes(PLACEHOLDER) ?? false;
  const isBareFlag = ({ text }) => text.startsWith('-') && !text.includes('=');
  return tokens
    .filter((token, i) => {
      if (holds(token)) return false;
      const next = tokens[i + 1];
      return !(holds(next) && !next.text.startsWith('-') && isBareFlag(token));
    })
    .map((token) => token.raw)
    .join(' ');
}

// Code spans by the CommonMark rule: a backtick run closes at the next run of the same length, one space is
// stripped from each end of a padded span, and a run with no closer is literal text.
export function codeSpans(text) {
  const runs = [...text.matchAll(/`+/g)];
  const spans = [];
  for (let open = 0; open < runs.length; open += 1) {
    const [fence] = runs[open];
    const close = runs.findIndex(([run], index) => index > open && run.length === fence.length);
    if (close === -1) continue;
    const content = text.slice(runs[open].index + fence.length, runs[close].index);
    const padded = content.startsWith(' ') && content.endsWith(' ') && /[^ ]/.test(content);
    spans.push(padded ? content.slice(1, -1) : content);
    open = close;
  }
  return spans;
}

// The form of `path` to compare: case is folded when the file system ignores it.
export function foldPath(path, ignoreCase) {
  return ignoreCase ? path.toLowerCase() : path;
}

// True when `path` equals a nested repository path in `nested`, lies under one, or is a folder above one.
// Trailing slashes are dropped from both sides first, so `src/ab` does not touch `src/a`.
export function touchesNested(path, nested, ignoreCase) {
  const bare = foldPath(path.replace(/\/+$/, ''), ignoreCase);
  return nested.some((entry) => {
    const base = foldPath(entry.replace(/\/+$/, ''), ignoreCase);
    return bare === base || bare.startsWith(`${base}/`) || base.startsWith(`${bare}/`);
  });
}

// Fences `text` in a code span longer than any backtick run inside it.
export function codeSpan(text) {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  if (longest === 0) return `\`${text}\``;
  const fence = '`'.repeat(longest + 1);
  return `${fence} ${text} ${fence}`;
}

// Each code span of a `Done when` text is one command. {regression-exclude} takes the IDs,
// or is removed with its option when `exclude` is null; `excludeSpan` is the Harness exclude text,
// with `<regex>` or `<ids>` standing for the IDs. Every command is returned with TAP applied.
export function materialize(doneWhen, exclude, excludeSpan = null) {
  return codeSpans(doneWhen).map((command) => {
    const filled =
      exclude === null
        ? withoutExclusion(command, excludeSpan)
        : command.replaceAll(PLACEHOLDER, exclude);
    return withTap(filled);
  });
}
