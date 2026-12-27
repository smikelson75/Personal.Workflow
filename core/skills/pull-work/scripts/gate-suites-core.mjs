// Pure logic for `gate-suites.mjs`: the phase Gate settings, the split of a suite into the active Product's part and
// each sibling Product's part, the command of each segment, the TAP reader, the printed result, and the landing check.
import { isNodeRunner, quoteArg, scan, segments, withTap } from './gate-core.mjs';

const SUITE_LINE = /^ {2}- suite:\s*`([^`]+)`/;
const EXCLUDE_SPAN = /^ {2}- run:.*\bexclude(?: with)? `([^`]+)`/s;
const KNOWN_ENTRY = /^\s+- `(.+)` - owner P(\d+)\s*$/s;
const GLOB = /[*?[{]/;
const PLAN_LINE = /^1\.\.(\d+)\b/;
const RESULT_LINE = /^(\s*)(not ok|ok)\b(?:[ \t]+\d+(?!\w))?(?:[ \t]+-(?=[ \t]))?[ \t]*(.*)$/s;
const DIRECTIVE = / # (?:SKIP|TODO)(?!\w)/;
const LOCATION = /^\s*location: '(.*)'\s*$/;
const SCENARIO_ID = /^\[(R\d+-\d+|Q-[a-z0-9-]+)\]/;
// The words that change the shell the later steps of a line run in.
const STATE_STEPS = new Set(['cd', 'pushd', 'export', 'set', 'source', '.']);
const QUOTED_SPANS = /"[^"]*"|'[^']*'/g;
// A quote with no partner, or a character that joins or groups commands.
const UNSPLITTABLE = /["';|()]|(?<![<>])&(?![<>])/;

const linesOf = (text) => text.split('\n').map((line) => line.replace(/\r$/, ''));

const firstMatch = (lines, pattern) =>
  lines.map((line) => pattern.exec(line)).find((match) => match !== null)?.[1] ?? null;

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
    if (/\s/.test(text[index])) {
      if (word !== null) words.push(word);
      word = null;
      index += 1;
    } else {
      const piece = wordPiece(text, index);
      word = (word ?? '') + piece.text;
      index = piece.end;
    }
  }
  return word === null ? words : [...words, word];
}

// The text one word piece holds from `index`, and the index after it: a quoted span gives its inside, any other character
// gives itself.
function wordPiece(text, index) {
  const char = text[index];
  if (char === '"') {
    const close = text.indexOf('"', index + 1);
    return close === -1
      ? { text: text.slice(index + 1), end: text.length }
      : { text: text.slice(index + 1, close), end: close + 1 };
  }
  if (char === "'" && text.indexOf("'", index + 1) !== -1) {
    const close = text.indexOf("'", index + 1);
    return { text: text.slice(index + 1, close), end: close + 1 };
  }
  return { text: char, end: index + 1 };
}

// `text` with each paired `'...'` span outside double quotes written as `"..."`, for cmd.exe. A span that holds a `"`
// stays as written. A `"..."` span that follows a `"..."` span with no space between joins it, as the shell would
// read them: `--grep="x"'ab'` gives `--grep="xab"`.
export function cmdQuotes(text) {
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
const partOf = (steps, runnerAt, direct, extra = {}) => ({
  text: steps.join(' && '),
  steps,
  runnerAt,
  direct,
  ...extra,
});

// The order of two sibling Products by slug: 0 when equal, -1 when `a` comes first, 1 otherwise.
function bySlug(a, b) {
  if (a.slug === b.slug) return 0;
  return a.slug < b.slug ? -1 : 1;
}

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
  const sorted = [...others].sort(bySlug);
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

// The file of the `location:` line in the YAML block under the result line at `at`, or null without one.
function locationOf(lines, at, indent) {
  if (lines[at + 1] !== `${indent}  ---`) return null;
  for (let index = at + 2; index < lines.length && lines[index] !== `${indent}  ...`; index += 1) {
    const found = LOCATION.exec(lines[index]);
    if (found !== null)
      return found[1]
        .replaceAll("''", "'")
        .replaceAll('\\\\', '\\')
        .replace(/:\d+:\d+$/, '');
  }
  return null;
}

// `{ results: [{ title, passed, failed, top, depth, location }], complete }` of one TAP text. `top` marks a column-0
// result, `depth` is its indent, and `location` the file its YAML block names, or null.
export function readTap(text) {
  const lines = linesOf(text);
  const results = [];
  let planned = null;
  for (const [at, line] of lines.entries()) {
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
      depth: indent.length,
      location: locationOf(lines, at, indent),
    });
  }
  return { results, complete: planned !== null && planned === results.filter((result) => result.top).length };
}

// True when a title is one of the Known Failures, with or without its TAP escapes.
const knownCheck = (known) => (title) => known.some((entry) => entry === title || unescapeTap(entry) === title);

// True when a step can run as a child of its own: its quotes are paired and nothing outside them joins commands.
const standsAlone = (step) => !UNSPLITTABLE.test(step.replace(QUOTED_SPANS, ''));

// The commands of a shell line joined by `&&`, one per step, each behind the steps before it that change the shell. A
// line that cannot be cut safely is one command.
export function stepCommands(line) {
  const steps = segments(line);
  if (!steps.every(standsAlone)) return [line];
  const state = [];
  const commands = [];
  for (const step of steps) {
    if (STATE_STEPS.has(step.trim().split(/\s+/)[0])) state.push(step);
    else commands.push([...state, step].join(' && '));
  }
  return commands.length === 0 ? [line] : commands;
}

// Each result with its direct nested results. Nested results come before the one that holds them.
function nest(results) {
  const open = [];
  return results.map((result) => {
    const nested = [];
    while (open.length > 0 && open.at(-1).depth > result.depth) nested.push(open.pop());
    open.push(result);
    return { result, nested };
  });
}

// The failing tests of one TAP text that are no Known Failure, as `{ title, id, location, covered }`. `covered` marks a
// test without an ID whose failing nested tests are all listed themselves, so it asks for no run of its own.
function failingTests(text, isKnown) {
  return nest(readTap(text).results)
    .filter(({ result }) => result.failed && !isKnown(result.title))
    .map(({ result, nested }) => {
      const id = SCENARIO_ID.exec(result.title)?.[1] ?? null;
      const failed = nested.filter((other) => other.failed);
      const covered = id === null && failed.length > 0 && failed.every((other) => !isKnown(other.title));
      return { title: result.title, id, location: result.location, covered };
    });
}

// `{ tests, failing, unnamed }` of the commands of a full run, each `{ status, text }`. `unnamed` says that a command
// failed and named no failing test that is no Known Failure.
export function readRuns(runs, known) {
  const isKnown = knownCheck(known);
  const found = runs.map(({ status, text }) => ({ status, failing: failingTests(text, isKnown) }));
  return {
    tests: runs.flatMap(({ text }) => readTap(text).results).filter((result) => result.top).length,
    failing: found.flatMap(({ failing }) => failing),
    unnamed: found.some(({ status, failing }) => status !== 0 && failing.length === 0),
  };
}

// What runs by itself: per file, in order, `{ path, ids, whole }`. `tests` hold `{ id, covered, paths }`.
export function aloneRuns(tests) {
  const files = new Map();
  for (const { id, covered, paths } of tests) {
    if (covered) continue;
    for (const path of paths) {
      const entry = files.get(path) ?? { path, ids: [], whole: false };
      if (id === null) entry.whole = true;
      else if (!entry.ids.includes(id)) entry.ids.push(id);
      files.set(path, entry);
    }
  }
  return [...files.keys()].sort().map((path) => files.get(path));
}

// What the run by itself of one file says about `title`: `failed`, `passed`, `silent` (the whole file passed and does
// not report it), or `none`.
function outcomeOf(run, title) {
  if (run === undefined) return 'none';
  const reported = run.results.filter((result) => result.title === title);
  if (reported.some((result) => result.failed)) return 'failed';
  if (reported.some((result) => result.passed)) return 'passed';
  return run.whole && run.status === 0 ? 'silent' : 'none';
}

// `{ breaks, alone }` of the failing tests, each entry `{ path, title, id }`. `runs` maps a path to the
// `{ status, whole, results }` of its run by itself. A test whose title two files hold passed when one of them passes
// it and none reports it as failing.
export function judge(tests, runs) {
  const breaks = [];
  const alone = [];
  for (const { title, id, paths } of tests) {
    const outcomes = paths.map((path) => ({ path, outcome: outcomeOf(runs.get(path), title) }));
    const failed = outcomes.filter(({ outcome }) => outcome === 'failed');
    const passed =
      outcomes.find(({ outcome }) => outcome === 'passed') ?? outcomes.find(({ outcome }) => outcome === 'silent');
    if (failed.length === 0 && passed !== undefined) alone.push({ path: passed.path, title, id });
    else breaks.push(...(failed.length > 0 ? failed : outcomes).map(({ path }) => ({ path, title, id })));
  }
  return { breaks, alone };
}

// The leaf results of one TAP text that passed or failed.
const ranTests = (text) =>
  nest(readTap(text).results)
    .filter(({ result, nested }) => nested.length === 0 && (result.passed || result.failed))
    .map(({ result }) => result);

const testKey = ({ path, title }) => JSON.stringify([path, title]);

// The open breaks after a rerun: a break that passed leaves, and a failing test that is none yet joins.
function rerunBreaks(breaks, runs, known) {
  const byPath = new Map(runs.map((run) => [run.path, { ...run, results: readTap(run.text).results }]));
  const open = breaks.filter(({ path, title }) => !['passed', 'silent'].includes(outcomeOf(byPath.get(path), title)));
  const found = new Set(open.map(testKey));
  for (const { path, status, text } of runs) {
    for (const { title, id } of readRuns([{ status, text }], known).failing) {
      if (!found.has(testKey({ path, title }))) open.push({ path, title, id });
      found.add(testKey({ path, title }));
    }
  }
  return open;
}

// The suite results after a rerun, with the number of distinct tests that ran and that failed. `runs` are
// `{ path, whole, status, text }`, one per command; `known` are the titles of the Known Failures.
export function rerunResult(suite, runs, known) {
  const isKnown = knownCheck(known);
  const ran = new Map();
  for (const { path, text } of runs) {
    for (const { title, failed } of ranTests(text)) {
      const key = testKey({ path, title });
      ran.set(key, ran.get(key) === true || (failed && !isKnown(title)));
    }
  }
  const unnamed = runs.some(({ status, text }) => readRuns([{ status, text }], known).unnamed);
  return {
    suite: { ...suite, breaks: rerunBreaks(suite.breaks, runs, known), unnamed },
    tests: ran.size,
    failed: [...ran.values()].filter(Boolean).length,
  };
}

// The lines of a full run.
export function report({ tests, breaks, alone, unnamed, fixCommits, folder, note = null }) {
  const failed = unnamed || breaks.length > 0;
  return [
    'Gate suites: full',
    ...(note === null ? [] : [note]),
    failed ? `Suite: fail - ${breaks.length} failing` : `Suite: pass - ${tests} tests`,
    ...alone.map(({ path, title }) => `Passed by itself: ${path} - ${title}`),
    ...fixCommits,
    ...breakLines({ breaks, unnamed }),
    `Suite results: ${folder}`,
  ];
}

// The `Break:` lines of the open breaks of a run.
export const breakLines = ({ breaks, unnamed }) => [
  ...breaks.map(({ path, title }) => `Break: ${path} - ${title}`),
  ...(unnamed ? ['Break: the full suite failed and named no failing test'] : []),
];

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

// Takes over what a later TAP file says: for each title its last result wins.
function takeResults(entries, results) {
  const failedByTitle = new Map();
  for (const { title, passed, failed } of results) {
    if (passed || failed) failedByTitle.set(title, failed || failedByTitle.get(title) === true);
  }
  for (const [title, failed] of failedByTitle) {
    const same = entries.filter((entry) => entry.title === title);
    for (const entry of same) {
      if (failed || entry.failed) Object.assign(entry, { passed: !failed, failed });
    }
    const settled = same.some((entry) => (failed ? entry.failed : entry.passed));
    if (!settled) entries.push({ title, passed: !failed, failed, own: true });
  }
}

// The results of a full run with the later ones merged in, in the two groups `traceReport` reads. `files` are the
// readPassFile results of the full run, `alone` and `rerun` the result lists of the later files in order, and `passed`
// the titles that passed by themselves.
export function mergeResults({ files, alone, passed, rerun }) {
  const entries = files.flatMap(({ own, results }) => results.map((result) => ({ ...result, own })));
  for (const results of alone) takeResults(entries, results);
  for (const entry of entries) {
    if (passed.includes(entry.title)) entry.failed = false;
  }
  for (const results of rerun) takeResults(entries, results);
  return [true, false].map((own) => ({ own, results: entries.filter((entry) => entry.own === own) }));
}

// `{ code, lines }` of the trace step. `files` are the readPassFile results of the pass, `known` the titles of the
// Known Failures owned by a later Phase. A failing test not in `known` is listed; an ID counts as covered only by a
// passing result of an own file whose title starts with `[<ID>]` and is not `isForeign` (a title that a sibling Product
// also holds). Pass: one line with the count of IDs.
export function traceReport({ ids, files, known, isForeign = () => false }) {
  const isKnown = knownCheck(known);
  const covered = new Set();
  const lines = [];
  for (const { own, results } of files) {
    for (const result of results) {
      if (own && result.passed && !isForeign(result.title)) markCovered(result.title, ids, covered);
      if (result.failed && !isKnown(result.title)) lines.push(`unlisted failing test: ${result.title}`);
    }
  }
  const missing = ids.filter((id) => !covered.has(id));
  if (missing.length > 0) lines.push(`no passing test for: ${missing.join(', ')}`);
  if (lines.length > 0) return { code: 1, lines };
  return { code: 0, lines: [`Traceability: pass - ${ids.length} IDs`] };
}

// Adds to `covered` each of `ids` that the passing `title` starts with as `[<ID>]`.
function markCovered(title, ids, covered) {
  for (const id of ids) {
    if (title.startsWith(`[${id}]`)) covered.add(id);
  }
}

// The highest-numbered Phase whose status is `completed` in a Plan's Phase rows (a Map of ID to status), or null.
export function latestCompleted(rows) {
  const done = [...rows].filter(([, status]) => status === 'completed').map(([id]) => id);
  if (done.length === 0) return null;
  return done.sort((a, b) => Number(b.slice(1)) - Number(a.slice(1)))[0];
}

// True when the suite results `run`, which stand with no open break, cover the line `target`. `files` is null on a line
// that is marked or not splittable.
export function covers(run, target) {
  if (run.command === target.command) return true;
  if (run.files === null || target.files === null || target.files.length === 0) return false;
  return target.files.every((file) => run.files.includes(file));
}

// The lines of `landing`. `phases` are `{ slug, phase, covered, passed }` for each listed Phase, `passed` being the
// `head` of its own run with no open break, or null. `merges` are the first-parent merges of main into HEAD, oldest
// first. Each Phase that is not covered is named, with each merge that no listed passing run holds. `isAncestor(sha,
// head)` tells whether `sha` is in the history of `head`.
export function reverifyLines({ phases, merges, isAncestor }) {
  const uncovered = phases.filter((entry) => !entry.covered);
  if (uncovered.length === 0) return ['Re-verify: none'];
  const heads = phases.flatMap(({ passed }) => (typeof passed === 'string' ? [passed] : []));
  return [
    ...uncovered.map(({ slug, phase }) => `Re-verify: ${slug} ${phase}`),
    ...merges.filter((merge) => !heads.some((head) => isAncestor(merge, head))).map((merge) => `Merge: ${merge}`),
  ];
}
