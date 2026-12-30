// Pure rules of .workflow/slow-tests.json, the Slow Test List (R217): parse and validate it, format it, select
// entries, set their states, and say whether a test names a source. No file or git access.
import { foldPath } from '../../pull-work/scripts/gate-core.mjs';
import { isTestFile } from '../../pull-work/scripts/own-tests-core.mjs';

const ABSOLUTE = /^(?:\/|[A-Za-z]:)/;
const GLOB = /[*?]/;
const KEYS = ['path', 'state', 'seconds', 'reason', 'to'];
const STATES = ['waiting', 'moved', 'stays'];
// A comma between two quoted texts, as in the arguments of `join`. A text that ends in a file name with an extension
// is not joined to the text after it, but a dot folder such as `.github` still is.
const BETWEEN_QUOTED = /(?<![^/'"`.]\.\w+)['"`]\s*,\s*['"`]/g;
const PATH_RUN = /[\p{L}\p{N}_.\-/@+~[\]]+/gu;
const LEADING = /^(?:\.{0,2}\/)+/;

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const quoted = (value) => JSON.stringify(value);
function byText(a, b) {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

function isRepoPath(path) {
  if (typeof path !== 'string' || path.includes('\\') || ABSOLUTE.test(path) || GLOB.test(path)) return false;
  return !path.split('/').some((segment) => segment === '' || segment === '.' || segment === '..');
}

const bareEntry = (entry, ignoreCase) => foldPath(entry.replace(/^\.\//, '').replace(/\/+$/, ''), ignoreCase);

// True when the `Oracle` entry, a file or a folder, holds the folded path.
function holds(entry, target, ignoreCase) {
  const bare = bareEntry(entry, ignoreCase);
  return target === bare || target.startsWith(`${bare}/`);
}

const inPlan = (plan, path, ignoreCase) => {
  const target = foldPath(path, ignoreCase);
  return plan.paths.some((entry) => holds(entry, target, ignoreCase));
};

// True when `path` lies inside the folder `unit/` directly inside an `Oracle` entry.
export function isUnitSuite(path, { oracles, ignoreCase }) {
  const target = foldPath(path, ignoreCase);
  const unit = foldPath('unit/', ignoreCase);
  return oracles.some((plan) =>
    plan.paths.some((entry) => target.startsWith(`${bareEntry(entry, ignoreCase)}/${unit}`)),
  );
}

export function isAcceptanceFile(path, { oracles, ignoreCase }) {
  if (!isTestFile(path) || isUnitSuite(path, { oracles, ignoreCase })) return false;
  return oracles.some((plan) => inPlan(plan, path, ignoreCase));
}

// What is wrong with the path of an entry, or null. `before` holds the paths of the entries above it.
function pathFault(path, before, context) {
  if (!isRepoPath(path)) return 'is not a repo-relative path';
  if (!isAcceptanceFile(path, context)) return 'is no acceptance test file inside an Oracle';
  const folded = foldPath(path, context.ignoreCase);
  if (before.some((above) => foldPath(above, context.ignoreCase) === folded)) return 'is listed twice';
  return before.length > 0 && byText(before.at(-1), path) > 0 ? 'is not in path order' : null;
}

const hasOneDecimal = (value) => Number.isFinite(value) && value >= 0 && Math.round(value * 10) / 10 === value;

function reasonFault(entry) {
  if (entry.state !== 'stays') return Object.hasOwn(entry, 'reason') ? 'has a reason without the state stays' : null;
  return typeof entry.reason === 'string' && entry.reason.trim() !== '' ? null : 'needs a reason';
}

function toFault(entry, context) {
  if (entry.state !== 'moved') return Object.hasOwn(entry, 'to') ? 'has to without the state moved' : null;
  if (!Array.isArray(entry.to) || entry.to.length === 0) return 'needs to';
  const other = entry.to.findIndex((path) => !isRepoPath(path) || !isUnitSuite(path, context));
  return other === -1 ? null : `names ${quoted(entry.to[other])}, which is no locked unit suite`;
}

// What is wrong with the values of an entry, or null.
function valueFault(entry, context) {
  const unknown = Object.keys(entry).find((key) => !KEYS.includes(key));
  if (unknown !== undefined) return `has an unknown key ${quoted(unknown)}`;
  if (!STATES.includes(entry.state)) return `has the state "${entry.state}"`;
  if (!hasOneDecimal(entry.seconds)) return 'has no seconds with one decimal';
  return reasonFault(entry) ?? toFault(entry, context);
}

// The first fault of the entries as `<name> <fault>`, or null.
function entriesDetail(tests, context) {
  const before = [];
  for (const [index, entry] of tests.entries()) {
    if (!isObject(entry) || typeof entry.path !== 'string') return `entry ${index + 1} has no path`;
    const fault = pathFault(entry.path, before, context) ?? valueFault(entry, context);
    if (fault !== null) return `${quoted(entry.path)} ${fault}`;
    before.push(entry.path);
  }
  return null;
}

// The text of a list as `{ entries }`, or `{ detail }` for its first fault. `oracles` are `{ slug, paths }`, one per
// Plan.
export function parseList(text, { oracles, ignoreCase }) {
  let root;
  try {
    root = JSON.parse(text);
  } catch {
    return { detail: 'not valid JSON' };
  }
  if (!isObject(root)) return { detail: 'not a JSON object' };
  const unknown = Object.keys(root).find((key) => key !== 'tests');
  if (unknown !== undefined) return { detail: `unknown key ${quoted(unknown)}` };
  if (!Array.isArray(root.tests)) return { detail: '"tests" is missing or not an array' };
  const detail = entriesDetail(root.tests, { oracles, ignoreCase });
  return detail === null ? { entries: root.tests } : { detail };
}

// The keys that a change gives to a `waiting` entry besides its new state.
const stateValue = ({ state, to, reason }) => (state === 'moved' ? { to } : { reason });

const hasValue = (entry, change) =>
  entry.state === change.state &&
  Object.entries(stateValue(change)).every(([key, value]) => quoted(entry[key]) === quoted(value));

// Why the change may not be made to the entry, or null.
function changeFault(entry, change, context) {
  if (entry === undefined) return `${change.path} is not in the Slow Test List`;
  if (entry.state !== 'waiting') return `${change.path} is ${entry.state}, not waiting`;
  if (change.state !== 'moved') return null;
  const other = change.to.find((path) => !isRepoPath(path) || !isUnitSuite(path, context));
  return other === undefined ? null : `${other} is no locked unit suite`;
}

// The entries with the changes made as `{ entries, changed }`, or `{ fault }` for the first change that may not be
// made. A change is `{ path, state: 'moved', to }` or `{ path, state: 'stays', reason }`.
export function setStates(entries, changes, { oracles, ignoreCase }) {
  const result = [...entries];
  let changed = 0;
  for (const change of changes) {
    const target = foldPath(change.path, ignoreCase);
    const index = result.findIndex((entry) => foldPath(entry.path, ignoreCase) === target);
    const entry = result[index];
    if (entry !== undefined && hasValue(entry, change)) continue;
    const fault = changeFault(entry, change, { oracles, ignoreCase });
    if (fault !== null) return { fault };
    result[index] = { path: entry.path, state: change.state, seconds: entry.seconds, ...stateValue(change) };
    changed += 1;
  }
  return { entries: result, changed };
}

// The file text of a list.
export function formatList(entries) {
  const tests = [...entries]
    .sort((a, b) => byText(a.path, b.path))
    .map((entry) =>
      Object.fromEntries(KEYS.filter((key) => Object.hasOwn(entry, key)).map((key) => [key, entry[key]])),
    );
  return `${JSON.stringify({ tests }, null, 2)}\n`;
}

// The entries that pass each given filter, the slowest first, cut at `top`. `names` is a function of a path.
export function selectEntries(entries, { product, state, top, names, oracles, ignoreCase }) {
  const plans = oracles.filter((plan) => plan.slug === product);
  return entries
    .filter((entry) => product === undefined || plans.some((plan) => inPlan(plan, entry.path, ignoreCase)))
    .filter((entry) => state === undefined || entry.state === state)
    .filter((entry) => names === undefined || names(entry.path))
    .sort((a, b) => b.seconds - a.seconds || byText(a.path, b.path))
    .slice(0, top);
}

// True when `text` names the file `path`: by the path, by an end of it from a `/` on, or by its quoted parts. A run
// of path characters without any join that equals `path` in full also names it.
export function namesSource(text, path) {
  const file = path.split('/').at(-1);
  const joined = text.replace(BETWEEN_QUOTED, '/').replaceAll('\\\\', '/');
  const named = (joined.match(PATH_RUN) ?? [])
    .filter((run) => run.endsWith(file))
    .map((run) => run.replace(LEADING, ''))
    .some((name) => path === name || path.endsWith(`/${name}`));
  if (named) return true;
  const plain = text.replaceAll('\\\\', '/');
  return (plain.match(PATH_RUN) ?? []).some((run) => run.replace(LEADING, '') === path);
}

export function entryLine(entry) {
  const line = `${entry.path} - ${entry.state} - ${entry.seconds.toFixed(1)}s`;
  return entry.state === 'stays' ? `${line} - ${entry.reason}` : line;
}

export function countsLine(entries) {
  const count = (state) => entries.filter((entry) => entry.state === state).length;
  return `Slow tests: ${count('waiting')} waiting, ${count('moved')} moved, ${count('stays')} stays`;
}
