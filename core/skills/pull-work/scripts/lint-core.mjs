// Pure rules of the lint setup: the Lint Config, the add-on's stack line, the lint script contract, miss lines, and
// the formatting commit's subject and paths.
import { foldPath, globRegex } from './gate-core.mjs';

const ADDON_NAME = /^[a-z0-9][a-z0-9-]*$/;
const KNOWN_KEYS = ['addon', 'args'];
const LINT_STACK_LINE = /^- \*\*Lint stack:\*\*\s*(\S.*)$/s;
const SCOPES = ['line', 'function', 'file'];
// Windows allows 32,767 characters for a command line; the rest is margin.
const MAX_COMMAND_LINE = 32000;
const FORMAT_SUBJECT = /^style\([a-z0-9][a-z0-9-]*\): format files for S\d{2,}$/;
const GLOB = /[*?]/;

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isString = (v) => typeof v === 'string';
const isStrings = (v) => Array.isArray(v) && v.every(isString);
const isLine = (v) => Number.isInteger(v) && v >= 0;
const isStringOrNull = (v) => v === null || isString(v);

function parseObject(text) {
  try {
    const data = JSON.parse(text);
    return isObject(data) ? data : null;
  } catch {
    return null;
  }
}

// Returns { kind: 'addon', addon, args } or { kind: 'invalid', detail, addon }; addon is null when not a valid name.
export function readConfigText(text) {
  const data = parseObject(text);
  if (data === null) return { kind: 'invalid', detail: 'not one JSON object', addon: null };

  const addon = isString(data.addon) && ADDON_NAME.test(data.addon) ? data.addon : null;
  const invalid = (detail) => ({ kind: 'invalid', detail, addon });
  const unknown = Object.keys(data).find((key) => !KNOWN_KEYS.includes(key));
  if (unknown !== undefined) return invalid(`unknown key '${unknown}'`);
  if (addon === null) return invalid('addon must match [a-z0-9][a-z0-9-]*');
  const args = data.args === undefined ? [] : data.args;
  if (!isStrings(args)) return invalid('args must be an array of strings');
  return { kind: 'addon', addon, args };
}

// Returns the stack of the first Lint stack line, or null.
export function lintStackOf(skillText) {
  for (const line of skillText.split(/\r?\n/)) {
    const match = LINT_STACK_LINE.exec(line);
    if (match) return match[1].trim();
  }
  return null;
}

const isError = (e) => isObject(e) && isString(e.file) && isLine(e.line) && isString(e.rule) && isString(e.message);

const isException = (e) =>
  isObject(e) &&
  isString(e.file) &&
  isLine(e.line) &&
  SCOPES.includes(e.scope) &&
  isStrings(e.rules) &&
  isStringOrNull(e.reason) &&
  isStringOrNull(e.until);

// In the order the fields are checked.
const FIELDS = [
  ['files', isStrings],
  ['errors', (v) => Array.isArray(v) && v.every(isError)],
  ['unformatted', isStrings],
  ['exceptions', (v) => Array.isArray(v) && v.every(isException)],
  ['settings', isStrings],
  ['cause', (v) => v === null || (isString(v) && v !== '')],
];

// Reads one finished lint script run: { result }, { cause } for an unusable run, or { breach }.
export function readLintRun({ status, signal, stdout, given }) {
  if (status !== 0 && status !== 1 && status !== 2) {
    return { breach: signal ? `ended by ${signal}` : `exit code ${status}` };
  }
  const lines = stdout.split(/\r?\n/).filter((line) => line.trim() !== '');
  const result = lines.length === 1 ? parseObject(lines[0]) : null;
  if (result === null) return { breach: 'stdout is not one JSON line' };

  if (status === 1) {
    const { cause } = result;
    if (cause === undefined || cause === null || cause === '') return { breach: 'exit 1 with no cause' };
    return isString(cause) ? { cause } : { breach: 'result field cause is invalid' };
  }

  const bad = FIELDS.find(([name, valid]) => !valid(result[name]));
  if (bad) return { breach: `result field ${bad[0]} is invalid` };
  if (result.cause !== null) return { breach: `exit ${status} with a cause` };
  if (!result.files.every((file) => given.includes(file))) return { breach: 'files names a path that was not given' };
  const misses = result.errors.length + result.unformatted.length;
  if (status === 0 && misses > 0) return { breach: 'exit 0 with errors or unformatted files' };
  if (status === 2 && misses === 0) return { breach: 'exit 2 with neither errors nor unformatted files' };
  return { result };
}

// At most what one argument adds to a command line: itself, an escape per quote or backslash, two quotes, one space.
const argumentLength = (arg) => arg.length + (arg.match(/["\\]/g)?.length ?? 0) + 3;

// Splits `paths`, in order, into one batch per lint script call; `command` is what every call starts with.
// There is always one batch, and a batch is empty only when there are no paths.
export function splitPaths(command, paths) {
  const fixed = command.reduce((sum, arg) => sum + argumentLength(arg), 0);
  const batches = [[]];
  let length = fixed;
  for (const path of paths) {
    const added = argumentLength(path);
    if (length + added > MAX_COMMAND_LINE && batches.at(-1).length > 0) {
      batches.push([]);
      length = fixed;
    }
    batches.at(-1).push(path);
    length += added;
  }
  return batches;
}

// Joins the results of the calls, in call order. Only results without a cause are given.
export function mergeLintResults(results) {
  const join = (name) => results.flatMap((result) => result[name]);
  return {
    files: join('files'),
    errors: join('errors'),
    unformatted: join('unformatted'),
    exceptions: join('exceptions'),
    settings: join('settings'),
    cause: null,
  };
}

const order = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// The `lint:` lines, then the `format:` lines, of a lint result. A file that is not in `result.files` is left out.
export function missLines({ files, errors, unformatted }) {
  const covered = (file) => files.includes(file);
  const lint = errors
    .filter((error) => covered(error.file))
    .sort((a, b) => order(a.file, b.file) || a.line - b.line || order(a.rule, b.rule))
    .map(({ file, line, rule, message }) => `lint: ${file}:${line} ${rule} - ${message.replace(/\s+/g, ' ')}`);
  const format = unformatted
    .filter(covered)
    .sort(order)
    .map((file) => `format: ${file}`);
  return [...lint, ...format];
}

// The key of one path and rule, and the message of an error on one line.
const errorGroup = ({ file, rule }, ignoreCase) =>
  JSON.stringify([foldPath(file.replace(/^(?:\.\/+)+/, ''), ignoreCase), rule]);
const oneSpace = ({ message }) => message.replace(/\s+/g, ' ');

// The current errors of one path and rule that pair with none of `before`: first by message, then from the top down.
function unpaired(errors, before) {
  const left = [...errors].sort((a, b) => a.line - b.line);
  let others = 0;
  for (const error of before) {
    const same = left.findIndex((current) => oneSpace(current) === oneSpace(error));
    if (same === -1) others += 1;
    else left.splice(same, 1);
  }
  return left.slice(others);
}

// The `errors` that `before` does not hold: per path and rule, as many as there are more now than before.
export function addedErrors(errors, before, ignoreCase = false) {
  const held = Map.groupBy(before, (error) => errorGroup(error, ignoreCase));
  const groups = [...Map.groupBy(errors, (error) => errorGroup(error, ignoreCase))];
  return groups.flatMap(([key, current]) => unpaired(current, held.get(key) ?? []));
}

export const formatSubject = (slug, id) => `style(${slug}): format files for ${id}`;

export const isFormatSubject = (subject) => FORMAT_SUBJECT.test(subject);

// True when a `Files` entry names `path`: the same path, a folder above it, or a glob that matches it.
export function matchesEntry(path, entries, ignoreCase) {
  const target = foldPath(path, ignoreCase);
  return entries.some((entry) => {
    const bare = foldPath(entry.replace(/^\.\//, '').replace(/\/+$/, ''), ignoreCase);
    if (target === bare || target.startsWith(`${bare}/`)) return true;
    return GLOB.test(bare) && globRegex(bare).test(target);
  });
}
