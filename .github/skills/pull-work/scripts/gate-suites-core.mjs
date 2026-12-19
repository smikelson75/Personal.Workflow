// Pure logic for `gate-suites.mjs`: the phase Gate settings, the split of a suite into the active Product's part and
// each sibling Product's part, the command of each segment, the TAP reader, the state file, and the printed result.
import { isNodeRunner, quoteArg, scan, segments, withTap } from './gate-core.mjs';

const SUITE_LINE = /^ {2}- suite:\s*`([^`]+)`/;
const EXCLUDE_SPAN = /^ {2}- run:.*\bexclude(?: with)? `([^`]+)`/s;
const KNOWN_ENTRY = /^\s+- `(.+)` - owner P(\d+)\s*$/s;
const GLOB = /[*?[{]/;
const PLAN_LINE = /^1\.\.(\d+)\b/;
const RESULT_LINE = /^(\s*)(not ok|ok)\b(?:[ \t]+\d+(?!\w))?(?:[ \t]+-(?=[ \t]))?[ \t]*(.*)$/s;
const DIRECTIVE = / # (?:SKIP|TODO)(?!\w)/;
const MAX_TITLES = 20;

const linesOf = (text) => text.split('\n').map((line) => line.replace(/\r$/, ''));

const firstMatch = (lines, pattern) => lines.map((line) => pattern.exec(line)).find((match) => match !== null)?.[1] ?? null;

// The titles of the header's Known Failures whose owner is a later Phase than `phase`.
function knownFailures(lines, phase) {
  const firstCard = lines.findIndex((line) => line.startsWith('## '));
  const titles = [];
  let listed = false;
  for (const line of firstCard === -1 ? lines : lines.slice(0, firstCard)) {
    if (line.startsWith('- **')) listed = line.startsWith('- **Known failures');
    else if (listed) {
      const entry = KNOWN_ENTRY.exec(line);
      if (entry !== null && Number(entry[2]) > Number(phase.slice(1))) titles.push(entry[1]);
    }
  }
  return titles;
}

// What a phase file says about the suite step. `suite` and `excludeSpan` are null when the line is absent.
export function gateSettings(phaseText, phase) {
  const lines = linesOf(phaseText);
  return {
    suite: firstMatch(lines, SUITE_LINE),
    excludeSpan: firstMatch(lines, EXCLUDE_SPAN),
    known: knownFailures(lines, phase),
  };
}

const bare = (path) => path.replace(/^\.\//, '').replace(/\/+$/, '');

const under = (path, roots) => roots.some((root) => path === bare(root) || path.startsWith(`${bare(root)}/`));

// The folder text before the first segment that holds a glob character, or the whole path when there is none.
function staticPrefix(path) {
  const parts = bare(path).split('/');
  const glob = parts.findIndex((part) => GLOB.test(part));
  return (glob === -1 ? parts : parts.slice(0, glob)).join('/');
}

// True when `folder` lies above `entry`; the empty folder is the repository root.
const above = (folder, entry) =>
  folder === '' || folder === '.' ? bare(entry) !== folder : bare(entry).startsWith(`${folder}/`);

// The sibling slug that owns `path`, or null when the active Product's part runs it.
function ownerOf(path, active, others) {
  if (under(path, active)) return null;
  return others.find(({ oracles }) => under(path, oracles))?.slug ?? null;
}

// The paths a test path token stands for, each with its owner. A glob above an Oracle entry stands for its files
// when one of them is a sibling's; otherwise the token stays as written.
function classify(token, { active, others, expand }) {
  const path = bare(token.text);
  const prefix = staticPrefix(path);
  const oracles = [...active, ...others.flatMap((other) => other.oracles)];
  if (expand !== undefined && GLOB.test(path) && oracles.some((entry) => above(prefix, entry))) {
    const files = expand(path).map((file) => ({
      token: { text: file, expanded: true },
      owner: ownerOf(bare(file), active, others),
    }));
    if (files.some((file) => file.owner !== null)) return files;
  }
  return [{ token, owner: ownerOf(prefix, active, others) }];
}

// A step that holds a `|`, `;`, `&` or redirect outside double quotes needs a shell, and `readSuite` refuses it first.
const BROKEN_REASON = 'only && joins steps';

// The words of a command text as a shell with no `$` or backtick expansion reads them: `"..."` and `'...'` spans lose
// their quotes also after `=` or inside a word, and a `'` with no closing `'` stays literal, as does one inside `"..."`.
function shellWords(text) {
  const words = [];
  let word = null;
  let index = 0;
  while (index < text.length) {
    const char = text[index];
    if (/\s/.test(char)) {
      if (word !== null) words.push(word);
      word = null;
      index += 1;
    } else if (char === '"') {
      const close = text.indexOf('"', index + 1);
      word = (word ?? '') + text.slice(index + 1, close === -1 ? text.length : close);
      index = close === -1 ? text.length : close + 1;
    } else if (char === "'" && text.indexOf("'", index + 1) !== -1) {
      const close = text.indexOf("'", index + 1);
      word = (word ?? '') + text.slice(index + 1, close);
      index = close + 1;
    } else {
      word = (word ?? '') + char;
      index += 1;
    }
  }
  return word === null ? words : [...words, word];
}

// `text` with each paired `'...'` span outside double quotes written as `"..."`, for cmd.exe. A span that holds a `"`
// stays as written. A `"..."` span that follows a `"..."` span with no space between joins it, as the shell would
// read them: `--grep="x"'ab'` gives `--grep="xab"`.
function cmdQuotes(text) {
  let out = '';
  for (const [span] of text.matchAll(/"[^"]*"?|'[^']*'|./gs)) {
    let next = span.length > 1 && span.startsWith("'") && !span.includes('"') ? `"${span.slice(1, -1)}"` : span;
    if (next.startsWith('"') && out.endsWith('"')) {
      out = out.slice(0, -1);
      next = next.slice(1);
    }
    out += next;
  }
  return out;
}

// The words of the path tokens: an expanded name as it is, any other token read by `shellWords`.
function pathWords(tokens) {
  const words = [];
  let run = [];
  const flush = () => {
    words.push(...shellWords(run.join(' ')));
    run = [];
  };
  for (const token of tokens) {
    if (token.expanded) {
      flush();
      words.push(token.text);
    } else {
      run.push(token.raw);
    }
  }
  flush();
  return words;
}

// One part: its command text, its steps, the index of the runner step, and whether one child can start it from the
// words of its only step with no shell. A split part also holds `prefixText` and `files` of its runner step.
const partOf = (steps, runnerAt, direct, extra = {}) => ({ text: steps.join(' && '), steps, runnerAt, direct, ...extra });

// Splits a suite line into `{ whole, own, siblings: [{ slug, part }] }`. `read` is the `readSuite` result of the line.
// A marked line, or one `readSuite` refuses, is one own part with the whole line as written. `own` is null when no path
// of a split line is the active Product's.
export function splitSuite(read, { suite, marked = false, active, others, expand }) {
  if (marked || !read.ok) {
    const steps = segments(suite);
    return {
      whole: true,
      own: { ...partOf(steps, steps.length - 1, steps.length === 1 && read.reason !== BROKEN_REASON), text: suite },
      siblings: [],
    };
  }
  const sorted = [...others].sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  const found = read.paths.flatMap((token) => classify(token, { active, others: sorted, expand }));
  const before = read.before === '' ? [] : segments(read.before);
  const after = read.after === '' ? [] : segments(read.after);
  const build = (owner) => {
    const tokens = found.filter((file) => file.owner === owner).map((file) => file.token);
    if (tokens.length === 0) return null;
    const prefixText = read.prefix.map((token) => token.raw).join(' ');
    const direct = before.length === 0 && after.length === 0;
    // The step text of a lenient part is never started: its argv comes from `part.files`. So an expanded name that no
    // quoting fits is written as it is there, and `quoteArg` is only called when a shell starts the part.
    const lenient = direct && isNodeRunner(scan(prefixText));
    const rawOf = (token) => {
      if (!token.expanded) return token.raw;
      return lenient ? token.text : quoteArg(token.text);
    };
    const runner = [prefixText, ...tokens.map(rawOf)].join(' ');
    const steps = [...before, runner, ...after];
    return partOf(steps, before.length, direct, { split: true, prefixText, files: pathWords(tokens) });
  };
  return {
    whole: false,
    own: build(null),
    siblings: sorted.flatMap(({ slug }) => {
      const part = build(slug);
      return part === null ? [] : [{ slug, part }];
    }),
  };
}

// The `Sibling deferral off:` line of an unmarked line that `readSuite` refuses, when another Plan has an Oracle entry
// outside the active Plan's Oracle; otherwise null.
export function deferralNote(read, { marked, active, others }) {
  if (marked || read.ok) return null;
  const outside = others.some(({ oracles }) => oracles.some((entry) => !under(bare(entry), active)));
  return outside ? `Sibling deferral off: ${read.reason}` : null;
}

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// The title a TAP escape (`\#`, `\\`) stands for.
const unescapeTap = (title) => title.replace(/\\([\\#])/g, '$1');

// The characters a double-quoted shell span would change.
const SHELL_UNSAFE = /["$`\\%]/;

// How to start one part: `{ argv }` with no shell, `{ shell: text }`, or `{ stop }`. Every Node runner step gets TAP and
// the skip pattern; with no Node runner step the exclude span ends the runner step, or the last step of a whole line.
// `cmd` is true when a shell start is cmd.exe, which does not strip single quotes: the quoted words of the runner step of
// a split part and of each Node runner step then use double quotes.
export function partCommand(part, { known, excludeSpan, cmd = false }) {
  const regex = known.map((title) => `^${escapeRegex(unescapeTap(title))}$`).join('|');
  const node = part.steps.map((step) => isNodeRunner(scan(step)));
  if (part.direct && node[0]) {
    const argv =
      part.files === undefined
        ? shellWords(withTap(part.steps[0]))
        : [...shellWords(withTap(part.prefixText)), ...part.files];
    if (known.length > 0) argv.splice(argv.indexOf('--test') + 1, 0, `--test-skip-pattern=${regex}`);
    return { argv };
  }
  const anyNode = node.includes(true);
  const stop = { stop: 'cannot exclude a Known Failure' };
  if (known.some((title) => SHELL_UNSAFE.test(unescapeTap(title)))) return stop;
  if (known.length > 0 && !anyNode && excludeSpan === null) return stop;
  const inCmd = (text) => (cmd ? cmdQuotes(text) : text);
  const steps = part.steps.map((step, index) => {
    if (node[index]) {
      const words = scan(withTap(inCmd(step))).map((token) => token.raw);
      if (known.length > 0) words.splice(words.indexOf('--test') + 1, 0, `--test-skip-pattern="${regex}"`);
      return words.join(' ');
    }
    const runner = part.split === true && index === part.runnerAt ? inCmd(step) : step;
    if (known.length === 0 || anyNode || index !== part.runnerAt) return runner;
    return `${runner} ${excludeSpan.replaceAll(/<regex>|<ids>/g, () => regex)}`;
  });
  return { shell: steps.join(' && ') };
}

// `{ results: [{ title, passed, failed, top }], complete }` of one TAP text. `top` marks a column-0 result.
export function readTap(text) {
  const results = [];
  let planned = null;
  for (const line of linesOf(text)) {
    const plan = PLAN_LINE.exec(line);
    if (plan !== null) planned = (planned ?? 0) + Number(plan[1]);
    const found = RESULT_LINE.exec(line);
    if (found === null) continue;
    const [, indent, status, rest] = found;
    const directive = DIRECTIVE.exec(rest);
    const title = (directive === null ? rest : rest.slice(0, directive.index)).replace(/\\([\\#])/g, '$1');
    results.push({
      title,
      passed: directive === null && status === 'ok',
      failed: directive === null && status === 'not ok',
      top: indent === '',
    });
  }
  return { results, complete: planned !== null && planned === results.filter((result) => result.top).length };
}

export const emptyState = () => ({ version: 1, full: null, last: null, siblings: null });

// `full` or `reduced` for one pass. A reduced pass runs only the active Product's part, and only when the last full
// pass ran on the same merge base and at a commit that is still in HEAD's history.
export function passMode(state, { siblings, forced, base, headKnown }) {
  const full = state?.full ?? null;
  if (siblings.length === 0 || forced || full === null || !headKnown || base === null || base !== full.base) {
    return 'full';
  }
  return 'reduced';
}

// The state a state file holds, or the empty state when it does not parse or has another version.
export function readState(text) {
  try {
    const state = JSON.parse(text);
    return state?.version === 1 ? state : emptyState();
  } catch {
    return emptyState();
  }
}

const TRACE_ID = /(?<![\w-])(?:R\d+-\d+|Q-[a-z0-9-]+)(?![\w-])/g;

// The scenario IDs on the first `  - traceability:` line after `- **Gate:**`, each once and in order. [] when there is
// no such line or no ID on it. The command on that line is never run.
export function traceIds(phaseText) {
  const lines = linesOf(phaseText);
  const gate = lines.findIndex((line) => line.startsWith('- **Gate:**'));
  const trace = gate === -1 ? undefined : lines.slice(gate + 1).find((line) => line.startsWith('  - traceability:'));
  if (trace === undefined) return [];
  return [...new Set([...trace.matchAll(TRACE_ID)].map((match) => match[0]))];
}

// `{ skip: true }` for an `own-<n>.tap` file that is command output (no TAP version line, no column-0 plan line, and
// no result line). Otherwise `{ own, results, complete }` of one `.tap` file of the pass.
export function readPassFile(name, text) {
  const lines = linesOf(text);
  const { results, complete } = readTap(text);
  const own = /^own-\d+\.tap$/.test(name);
  const started = lines.some((line) => /^TAP version\b/.test(line));
  const planned = lines.some((line) => PLAN_LINE.test(line));
  if (own && !started && !planned && results.length === 0) return { skip: true };
  return { own, results, complete };
}

// The file names a trace reads: after a reduced pass only its `own-<n>.tap` files, since the sibling files of an
// earlier run are not this pass's results. Every name otherwise.
export function tracedNames(names, mode) {
  return mode === 'reduced' ? names.filter((name) => /^own-\d+\.tap$/.test(name)) : names;
}

// `{ code, lines }` of the trace step. `files` are the readPassFile results of the pass, `known` the titles of the
// Known Failures owned by a later Phase. A failing test not in `known` is listed; an ID counts as covered only by a
// passing result of an own file whose title starts with `[<ID>]` and is not `isForeign` (a title that a sibling Product
// also holds). Pass: one line with the count of IDs.
export function traceReport({ ids, files, known, isForeign = () => false }) {
  const isKnown = (title) => known.some((entry) => entry === title || unescapeTap(entry) === title);
  const covered = new Set();
  const lines = [];
  for (const { own, results } of files) {
    for (const result of results) {
      if (own && result.passed && !isForeign(result.title)) {
        for (const id of ids) if (result.title.startsWith(`[${id}]`)) covered.add(id);
      }
      if (result.failed && !isKnown(result.title)) lines.push(`unlisted failing test: ${result.title}`);
    }
  }
  const missing = ids.filter((id) => !covered.has(id));
  if (missing.length > 0) lines.push(`no passing test for: ${missing.join(', ')}`);
  if (lines.length > 0) return { code: 1, lines };
  return { code: 0, lines: [`Traceability: pass - ${ids.length} IDs`] };
}

const failingTitles = (results) => results.filter((result) => result.failed).map((result) => result.title);

// At most MAX_TITLES lines of failing titles, and one that counts the rest.
function titleLines(titles) {
  const shown = titles.slice(0, MAX_TITLES).map((title) => `- ${title}`);
  if (titles.length > MAX_TITLES) shown.push(`- ${titles.length - MAX_TITLES} more`);
  return shown;
}

// The lines of a suite step. `deferred` names the sibling Products the pass left out, `results` are those of every
// part, and `failed` says that a command exited nonzero.
export function report({ deferred = [], results, failed, folder, note = null }) {
  const titles = failingTitles(results);
  return [
    deferred.length === 0 ? 'Gate suites: full' : `Gate suites: deferred ${deferred.join(', ')}`,
    ...(note === null ? [] : [note]),
    failed
      ? `Suite: fail - ${titles.length} failing`
      : `Suite: pass - ${results.filter((result) => result.top).length} tests`,
    ...(failed ? titleLines(titles) : []),
    `Suite results: ${folder}`,
  ];
}

// True when the sibling suites still have to run: there is a sibling part and the last pass was not a full one.
export const deferredDue = (state, hasSiblings) => hasSiblings && state.last?.mode !== 'full';

// The highest-numbered Phase whose status is `completed` in a Plan's Phase rows (a Map of ID to status), or null.
export function latestCompleted(rows) {
  const done = [...rows].filter(([, status]) => status === 'completed').map(([id]) => id);
  if (done.length === 0) return null;
  return done.sort((a, b) => Number(b.slice(1)) - Number(a.slice(1)))[0];
}

// The lines of `landing`. `phases` are `{ slug, phase, full }` for each listed Phase, `full` being its saved full pass
// or null. `merges` are the first-parent merges of main into HEAD, oldest first. A Phase is covered when its full pass
// passed on the current merge base; each listed Phase that is not covered is named. `isAncestor(sha, head)` tells
// whether `sha` is in the history of `head`.
export function reverifyLines({ phases, mergeBase, merges, isAncestor }) {
  const isCovered = ({ full }) => mergeBase !== null && full?.base === mergeBase && full?.passed === true;
  const uncovered = phases.filter((entry) => !isCovered(entry));
  if (merges.length === 0 || phases.length === 0 || uncovered.length === 0) return ['Re-verify: none'];
  const heads = phases.flatMap(({ full }) => (full?.passed === true && typeof full.head === 'string' ? [full.head] : []));
  return [
    ...uncovered.map(({ slug, phase }) => `Re-verify: ${slug} ${phase}`),
    ...merges.filter((merge) => !heads.some((head) => isAncestor(merge, head))).map((merge) => `Merge: ${merge}`),
  ];
}

// The lines of a deferred run. `slugs` are every sibling Product that ran, `failed` those with a failing command, and
// both are in ascending order.
export function deferredReport({ slugs, failed, results, fixCommits, folder }) {
  const outcome =
    failed.length === 0
      ? [`Deferred suites: pass - ${slugs.join(', ')}`]
      : [`Deferred suites: fail - ${failed.join(', ')}`, ...titleLines(failingTitles(results)), ...fixCommits];
  return [...outcome, `Suite results: ${folder}`];
}
