// Pure rules of old lint errors: the entries of a lint result, one per error and per faulty Lint Exception.
import { foldPath } from './gate-core.mjs';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function isDate(text) {
  if (!DATE.test(text)) return false;
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text);
}

// The faults of one Lint Exception, in the order they are named.
function faults({ rules, reason, until }, today) {
  const found = [];
  if (rules.length === 0) found.push('names no rule');
  if ((reason ?? '').trim() === '') found.push('gives no reason');
  if (until !== null && isDate(until) && until < today) found.push(`date ${until} has passed`);
  return found;
}

const oneSpace = (message) => message.replace(/\s+/g, ' ');

const errorEntry = ({ file, line, rule, message }) => ({ path: file, line, rules: rule, text: oneSpace(message) });

const EXCEPTION = 'Lint Exception ';

function exceptionEntries(exception, today) {
  const found = faults(exception, today);
  if (found.length === 0) return [];
  const { file, line, rules } = exception;
  const named = rules.length > 0 ? rules.join(',') : '(no rule)';
  return [{ path: file, line, rules: named, text: `${EXCEPTION}${found.join(', ')}` }];
}

const order = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// The entries `{ path, line, rules, text }` of the covered `files`, sorted by path, line, and rules. `today` is
// `YYYY-MM-DD`.
export function oldErrors({ files, errors, exceptions, today }) {
  const covered = ({ file }) => files.includes(file);
  return [
    ...errors.filter(covered).map(errorEntry),
    ...exceptions.filter(covered).flatMap((exception) => exceptionEntries(exception, today)),
  ].sort((a, b) => order(a.path, b.path) || a.line - b.line || order(a.rules, b.rules));
}

export const entryKey = ({ path, line, rules }) => `${path}:${line} ${rules}`;

export const entryLine = (entry) => `${entryKey(entry)} - ${entry.text}`;

// Each error entry is `automatic` when `fixedErrors`, what `fix` left, holds no error with its path, rule, and
// message. A Lint Exception entry never is.
export function markAutomatic(entries, fixedErrors) {
  const keyOf = ({ path, rules, text }) => JSON.stringify([path, rules, text]);
  const left = new Set(fixedErrors.map((error) => keyOf(errorEntry(error))));
  return entries.map((entry) => ({ ...entry, automatic: !entry.text.startsWith(EXCEPTION) && !left.has(keyOf(entry)) }));
}

// `<path>:<line> <rules> - <message>`, the message being optional.
const TAKEN = /^(.+?):(\d+) (.+?)(?: - .*)?$/s;

// `entries`, sorted as `oldErrors` gives them, without those that `texts` take. Each text takes at most one entry of
// its path and rules: the first with its line, else the topmost left.
export function withoutTaken(entries, texts, ignoreCase) {
  const keyOf = (path, rules) => JSON.stringify([foldPath(path.replace(/^(?:\.\/)+/, ''), ignoreCase), rules]);
  const left = [...entries];
  for (const text of texts) {
    const found = TAKEN.exec(text.trim());
    if (found === null) continue;
    const [, path, line, rules] = found;
    const key = keyOf(path, rules);
    const same = (entry) => keyOf(entry.path, entry.rules) === key;
    let at = left.findIndex((entry) => same(entry) && entry.line === Number(line));
    if (at === -1) at = left.findIndex(same);
    if (at !== -1) left.splice(at, 1);
  }
  return left;
}
