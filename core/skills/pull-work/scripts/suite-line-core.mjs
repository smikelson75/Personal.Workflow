// Pure reader of a phase `Gate` suite line and `Harness` run command, by the written rules of R170.
import { quoteArg, scan, segments, withTap } from './gate-core.mjs';

const STEP_STARTERS = ['cd', 'pushd', 'export', 'set', 'source', '.'];
const SHORT_NAMES = { '-r': '--require', '-C': '--conditions', '-e': '--eval' };
const NODE_VALUE_OPTIONS = new Set([
  '-C', '-e', '-r', '--allow-fs-read', '--allow-fs-write', '--build-sea', '--build-snapshot-config', '--conditions',
  '--cpu-prof-dir', '--cpu-prof-interval', '--cpu-prof-name', '--diagnostic-dir', '--disable-proto', '--disable-warning',
  '--dns-result-order', '--env-file', '--env-file-if-exists', '--eval', '--experimental-config-file',
  '--experimental-loader', '--experimental-sea-config', '--experimental-test-isolation', '--heap-prof-dir',
  '--heap-prof-interval', '--heap-prof-name', '--heapsnapshot-near-heap-limit', '--heapsnapshot-signal',
  '--icu-data-dir', '--import', '--input-type', '--loader', '--localstorage-file', '--max-http-header-size',
  '--max-old-space-size-percentage', '--network-family-autoselection-attempt-timeout', '--openssl-config',
  '--redirect-warnings', '--report-dir', '--report-directory', '--report-filename', '--report-signal', '--require',
  '--run', '--secure-heap', '--secure-heap-min', '--snapshot-blob', '--test-concurrency', '--test-coverage-branches',
  '--test-coverage-exclude', '--test-coverage-functions', '--test-coverage-include', '--test-coverage-lines',
  '--test-global-setup', '--test-isolation', '--test-name-pattern', '--test-reporter', '--test-reporter-destination',
  '--test-rerun-failures', '--test-shard', '--test-skip-pattern', '--test-timeout', '--title', '--tls-cipher-list',
  '--tls-keylog', '--trace-event-categories', '--trace-event-file-pattern', '--trace-require-module',
  '--unhandled-rejections', '--use-largepages', '--v8-pool-size', '--watch-kill-signal', '--watch-path',
]);
const FILE_NAME = /^[^.].*\.[A-Za-z0-9]+$|^\.[A-Za-z0-9_-]+$/;
const PATH_CHARS = /[/\\*?[{]/;
const OUTSIDE_QUOTES = /"[^"]*(?:"|$)/g;
const BREAKERS = /[;|&><]/;

// The code span of the first `  - suite:` and `  - run:` lines, and the marker reason directly under the suite line.
export function headerLines(phaseText) {
  const lines = phaseText.split(/\r?\n/);
  const span = (index) => (index === -1 ? null : (/`([^`]+)`/.exec(lines[index])?.[1] ?? null));
  const suiteAt = lines.findIndex((line) => /^ {2}- suite:/.test(line));
  const runAt = lines.findIndex((line) => /^ {2}- run:/.test(line));
  const marker = suiteAt === -1 ? undefined : /^ {4}- deferral: off - (.+?)\s*$/.exec(lines[suiteAt + 1] ?? '');
  return { suite: span(suiteAt), run: span(runAt), marker: marker?.[1] ?? null };
}

function words(step) {
  return scan(step).map((item) => {
    const single = item.raw.startsWith("'");
    const text = single && item.text.length >= 2 && item.text.endsWith("'") ? item.text.slice(1, -1) : item.text;
    return { raw: item.raw, text, dq: item.text, quoted: item.quoted || single };
  });
}

const isOption = (word) => word.dq.startsWith('-');
const isPathShaped = (word) => word.quoted || PATH_CHARS.test(word.text) || FILE_NAME.test(word.text);
const isNodeProgram = (word) => ['node', 'node.exe'].includes(word?.text.split(/[/\\]/).pop());
const plain = (word) => ({ raw: word.raw, text: word.text });

// Index of the first word that is not a program word: the first option or path-shaped word after word 0.
function programEnd(list) {
  const at = list.findIndex((word, index) => index > 0 && (isOption(word) || isPathShaped(word)));
  return at === -1 ? list.length : at;
}

const isTestPath = (word, exists) => !isOption(word) && (isPathShaped(word) || exists(word.text));

function testStart(list, exists) {
  const end = programEnd(list);
  const at = list.findIndex((word, index) => index >= end && isTestPath(word, exists));
  return at;
}

const failure = (reason, corrected = null) => ({ ok: false, reason, corrected });

// The word at `index` joined to the option before it with `=`, or null when no join applies.
function joined(list, index, node, { skipPaths = false } = {}) {
  const before = list[index - 1];
  if (index < 1 || !isOption(before) || before.dq.includes('=')) return null;
  if (node && !NODE_VALUE_OPTIONS.has(before.dq)) return null;
  if (!node && skipPaths && isPathShaped(list[index])) return null;
  const name = node ? (SHORT_NAMES[before.dq] ?? before.raw) : before.raw;
  return [...list.slice(0, index - 1).map((word) => word.raw), `${name}=${list[index].raw}`, ...list.slice(index + 1).map((word) => word.raw)].join(' ');
}

function brokenStep(step) {
  return step.trim() === '' || BREAKERS.test(step.replace(OUTSIDE_QUOTES, ''));
}

const startsWithStarter = (list) => list.length > 0 && STEP_STARTERS.includes(list[0].text);

export function readSuite(line, { exists }) {
  const steps = segments(line);
  if (steps.some(brokenStep)) return failure('only && joins steps');
  const lists = steps.map(words);
  const holds = lists.map((list) => !startsWithStarter(list) && testStart(list, exists) !== -1);
  const first = holds.indexOf(true);
  if (first !== -1) {
    const early = lists.slice(0, first).find(startsWithStarter);
    if (early !== undefined) return failure(`${early[0].raw} step before the runner step`);
  }
  const count = holds.filter(Boolean).length;
  if (count === 0) return failure('no test path or glob');
  if (count > 1) return failure(`${count} runner steps`);
  const list = lists[first];
  const node = isNodeProgram(list[0]);
  const at = testStart(list, exists);
  const rebuild = (text) => [...steps.slice(0, first), text, ...steps.slice(first + 1)].join(' && ');
  const end = programEnd(list);
  for (let index = end; index < list.length; index += 1) {
    const word = list[index];
    if (isOption(word) || isTestPath(word, exists)) continue;
    const fixed = joined(list, index, node);
    return failure(`${word.raw} is not a test path or glob`, fixed === null ? null : rebuild(fixed));
  }
  if (node) {
    for (let index = 1; index < list.length; index += 1) {
      const before = list[index - 1];
      if (!isOption(before) || before.dq.includes('=') || !NODE_VALUE_OPTIONS.has(before.dq) || isOption(list[index])) continue;
      const fixed = joined(list, index, node);
      return failure(`${before.raw} value written without =`, fixed === null ? null : rebuild(fixed));
    }
  }
  const late = list.findIndex((word, index) => index > at && isOption(word));
  if (late !== -1) {
    const moved = [...list.slice(0, at), list[late], ...list.slice(at, late), ...list.slice(late + 1)];
    return failure(`option ${list[late].raw} after a test path`, rebuild(moved.map((word) => word.raw).join(' ')));
  }
  return {
    ok: true,
    before: steps.slice(0, first).join(' && '),
    prefix: list.slice(0, at).map(plain),
    paths: list.slice(at).map(plain),
    after: steps.slice(first + 1).join(' && '),
    node,
  };
}

export function readRun(line, { exists }) {
  void exists;
  const steps = segments(line);
  if (steps.some(brokenStep)) return failure('only && joins steps');
  const list = words(steps[0]);
  if (startsWithStarter(list)) return failure(`${list[0].raw} step before the runner step`);
  if (steps.length > 1) return failure(`${steps.length} steps`);
  const node = isNodeProgram(list[0]);
  for (let index = programEnd(list); index < list.length; index += 1) {
    if (isOption(list[index])) continue;
    const fixed = joined(list, index, node, { skipPaths: true });
    return failure(`${list[index].raw} is not an option`, fixed);
  }
  return { ok: true, prefix: list.map(plain), node };
}

// The runner to scope: the suite line's split when it is splittable, else the Harness run command without its
// placeholder options. Returns `{ before, prefix, after, node }` or `{ stop: <reason> }`.
export function pickRunner({ suite, run, exists }) {
  const split = suite === null || suite === undefined ? { ok: false } : readSuite(suite, { exists });
  if (split.ok) return { before: split.before, prefix: split.prefix, after: split.after, node: split.node };
  if (run === null || run === undefined) return { stop: 'no run line' };
  const read = readRun(run, { exists });
  if (!read.ok) return { stop: read.reason };
  return { before: '', prefix: read.prefix.filter((word) => !word.text.includes('<')), after: '', node: read.node };
}

// What `node --test` would read as pattern syntax: `[`, a brace, and the start of an extended pattern.
const PATTERN_SYNTAX = /\[|[{}]|[+@](?=\()|(?<=[!?*{}])\(/g;

// `path` as a `node --test` pattern that matches it literally. `*` and `?` stay wildcards. A brace has no literal form
// that works on Windows, where `\` separates folders, so it becomes `?`.
export function literalPattern(path) {
  return path.replace(PATTERN_SYNTAX, (found) => (found === '{' || found === '}' ? '?' : `[${found}]`));
}

// The command text for `runner` scoped to `paths`, with `select` right after the runner prefix and TAP applied.
export function scopeRunner(runner, paths, { select = '', isDir } = {}) {
  const pattern = (path) =>
    path.endsWith('/') || isDir?.(path) ? `${literalPattern(path.replace(/\/+$/, ''))}/**/*.test.mjs` : literalPattern(path);
  const scoped = runner.node ? paths.map(pattern) : paths;
  const printed = [...new Set(scoped)].map(quoteArg);
  const step = [...runner.prefix.map((word) => word.raw), ...(select ? [select] : []), ...printed].join(' ');
  return withTap([runner.before, step, runner.after].filter((part) => part !== '').join(' && '));
}
