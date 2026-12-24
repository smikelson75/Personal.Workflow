// Pure rules of Lint Exceptions: a Card's section and `Lint exceptions` field, and the exception miss lines.
import { codeSpans, foldPath } from './gate-core.mjs';

const FIELD = '- **Lint exceptions:**';
const NEXT_FIELD = '- **';
const BULLET = '  - ';
const FILE_SCOPE = /^file until (\d{4}-\d{2}-\d{2})$/;
// One code span and nothing around it: it opens and closes with backtick runs of the same length.
const SPAN = /^(`+)(?!`).*(?<!`)\1$/;

// The text of the Card `## <id> - ...`, up to the next `## ` heading; null without that heading.
export function cardSection(phaseText, id) {
  const lines = phaseText.split(/\r?\n/);
  const start = lines.findIndex((line) => line.startsWith(`## ${id} - `));
  if (start === -1) return null;
  const end = lines.findIndex((line, index) => index > start && line.startsWith('## '));
  return lines.slice(start, end === -1 ? lines.length : end).join('\n');
}

function fieldBullets(sectionText) {
  const lines = sectionText.split(/\r?\n/);
  const start = lines.findIndex((line) => line.startsWith(FIELD));
  if (start === -1) return [];
  const end = lines.findIndex((line, index) => index > start && line.startsWith(NEXT_FIELD));
  return lines.slice(start + 1, end === -1 ? lines.length : end).filter((line) => line.startsWith(BULLET));
}

function readPath(text) {
  if (!text.includes('`')) return text === '' ? null : text;
  const spans = codeSpans(text);
  return SPAN.test(text) && spans.length === 1 ? spans[0] : null;
}

function isDate(text) {
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text);
}

// { scope, until } of a scope text, or null.
function readScope(text) {
  if (text === 'line' || text === 'function') return { scope: text, until: null };
  const until = FILE_SCOPE.exec(text)?.[1];
  return until !== undefined && isDate(until) ? { scope: 'file', until } : null;
}

// { verb, entry } of one sub-bullet, or null when it is not one of the two forms.
function readBullet(text) {
  const [head, ruleText = '', ...rest] = text.split(' - ');
  const match = /^(add|remove) (.+)$/.exec(head);
  if (match === null) return null;
  const [, verb, pathText] = match;
  const path = readPath(pathText.trim());
  const rules = ruleText.split(',').map((rule) => rule.trim());
  const scope = verb === 'add' ? readScope((rest.shift() ?? '').trim()) : {};
  const reason = rest.join(' - ').trim();
  if (path === null || rules.includes('') || scope === null || reason === '') return null;
  return { verb, entry: { path, rules: rules.sort(), ...scope, reason } };
}

// The `add` and `remove` lines of a Card section, or { invalid } with the text of the first line that is neither.
export function readExceptionPlan(sectionText) {
  const plan = { adds: [], removes: [] };
  for (const line of fieldBullets(sectionText)) {
    const text = line.slice(BULLET.length).trimStart();
    const bullet = readBullet(text);
    if (bullet === null) return { invalid: text };
    plan[`${bullet.verb}s`].push(bullet.entry);
  }
  return plan;
}

const bare = (path) => path.replace(/^(?:\.\/+)+/, '');

const ruleKey = (rules) => JSON.stringify([...rules].sort());

const isRemoved = (exception, { removes }, samePath) =>
  removes.some(
    (remove) => samePath(remove.path, exception.file) && remove.rules.some((rule) => exception.rules.includes(rule)),
  );

const addLines = ({ file, rules, scope }, { adds }, samePath) =>
  adds.filter((add) => samePath(add.path, file) && add.scope === scope && ruleKey(add.rules) === ruleKey(rules));

// The new exceptions of one group: first those on lines `held` lacks, from the top, then the others from the bottom.
function newOfGroup(entries, held) {
  const count = Math.max(0, entries.length - held.length);
  const lines = new Set(held.map(({ line }) => line));
  const moved = entries.filter(({ line }) => !lines.has(line)).sort((a, b) => a.line - b.line);
  const stayed = entries.filter(({ line }) => lines.has(line)).sort((a, b) => b.line - a.line);
  return [...moved, ...stayed].slice(0, count);
}

// A group is the exceptions of one file with the same rules and scope.
function newExceptions(exceptions, before, pathKey) {
  const groupKey = ({ file, rules, scope }) => JSON.stringify([pathKey(file), ruleKey(rules), scope]);
  const held = Map.groupBy(before, groupKey);
  const groups = [...Map.groupBy(exceptions, groupKey)];
  return new Set(groups.flatMap(([key, entries]) => newOfGroup(entries, held.get(key) ?? [])));
}

const isUnplanned = ({ isNew, planned }) => isNew && planned.length === 0;

// In the order the miss lines of one exception are printed.
const BROKEN = [
  ['names no rule', ({ rules }, { judged }) => judged && rules.length === 0],
  ['gives no reason', ({ reason }, { judged }) => judged && (reason ?? '').trim() === ''],
  ['still there after its remove line', (exception, { plan, samePath }) => isRemoved(exception, plan, samePath)],
  [
    'unplanned, only senior-engineer may add one',
    (exception, context) => isUnplanned(context) && context.engineer !== 'senior',
  ],
  ['unplanned with file scope', ({ scope }, context) => isUnplanned(context) && scope === 'file'],
  [
    'file scope needs the date of its add line',
    ({ scope, until }, { isNew, planned }) =>
      isNew && scope === 'file' && planned.length > 0 && !planned.some((add) => add.until === until),
  ],
];

const order = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// How paths are compared: the key of one path, and whether two name the same file.
function pathRules(ignoreCase) {
  const pathKey = (path) => foldPath(bare(path), ignoreCase);
  return { pathKey, samePath: (a, b) => pathKey(a) === pathKey(b) };
}

// The exceptions in `files`, sorted by file, then line.
const coveredBy = (files, exceptions) =>
  exceptions
    .filter((exception) => files.includes(exception.file))
    .sort((a, b) => order(a.file, b.file) || a.line - b.line);

// The exceptions of `files` that `before` does not account for, sorted by file, then line.
export function newOnes({ files, exceptions, before = [], ignoreCase = false }) {
  const covered = coveredBy(files, exceptions);
  const added = newExceptions(covered, before, pathRules(ignoreCase).pathKey);
  return covered.filter((exception) => added.has(exception));
}

// The new exceptions that no `add` line of `plan` names by path, rules, and scope.
export function unplannedExceptions({ plan, ...options }) {
  const { samePath } = pathRules(options.ignoreCase);
  return newOnes(options).filter((exception) => addLines(exception, plan, samePath).length === 0);
}

// The `exception:` lines of the exceptions in `files`. `before` holds the exceptions at HEAD, or at the lock for the
// `locked` paths, where an old exception needs no rule and no reason; with `ignoreCase`, paths that differ only in case
// are one path.
export function exceptionMisses(options) {
  const { files, exceptions, plan, before = [], engineer = null, ignoreCase = false, locked = [] } = options;
  const { pathKey, samePath } = pathRules(ignoreCase);
  const covered = coveredBy(files, exceptions);
  const added = new Set(newOnes({ files, exceptions, before, ignoreCase }));
  const lockedKeys = new Set(locked.map(pathKey));
  return covered.flatMap((exception) => {
    const { file, line, rules } = exception;
    const named = rules.length > 0 ? rules.join(',') : '(no rule)';
    const planned = addLines(exception, plan, samePath);
    const isNew = added.has(exception);
    const judged = isNew || !lockedKeys.has(pathKey(file));
    const context = { plan, samePath, planned, engineer, isNew, judged };
    return BROKEN.filter(([, broken]) => broken(exception, context)).map(
      ([text]) => `exception: ${file}:${line} ${named} - ${text}`,
    );
  });
}

const CONFIG_FILE = 'lint.workflow.json';

// The given paths that name the Lint Config or one of the lint `settings` paths, each as given, sorted, each once.
// With `ignoreCase`, paths that differ only in case name the same file.
export function settingsHits(paths, settings, ignoreCase = false) {
  const key = (path) => foldPath(bare(path), ignoreCase);
  const named = new Set([CONFIG_FILE, ...settings].map(key));
  return [...new Set(paths.filter((path) => named.has(key(path))))].sort(order);
}
