// Pure rules of the Lint Exceptions: which comments count, and the scope, rules, reason, and date of each.

const UNTIL = /^until (\d{4}-\d{2}-\d{2})(?!\d)/;
const REASON_MARK = /\s--\s/;
const FORMAT_MARK = 'format:';

// The rules of a comment that sets no severity, by its first word.
const SETTING_RULES = {
  global: ['no-undef'],
  globals: ['no-undef'],
  exported: ['no-unused-vars'],
};

function isCalendarDate(date) {
  const time = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(time.getTime()) && time.toISOString().startsWith(date);
}

export function splitReason(text) {
  let reason = text.trim();
  let until = null;
  const match = UNTIL.exec(reason);
  if (match && isCalendarDate(match[1])) {
    until = match[1];
    reason = reason.slice(match[0].length).replace(/^:/, '').trim();
  }
  return { reason: reason === '' ? null : reason, until };
}

// The rule names of a disable or enable comment, read as ESLint reads them.
function ruleNames(value) {
  const names = value.split(',').map((name) => name.trim().replace(/^(['"]?)(.*)\1$/s, '$2'));
  return [...new Set(names.filter((name) => name !== ''))];
}

const holdsBoth = ([start, end], from, to) => start <= from && to <= end;

// True when one function holds the range from `from` to `to`.
const isInFunction = (facts, from, to) => facts.functions.some((range) => holdsBoth(range, from, to));

const isWholeFunction = (facts, start, end) =>
  facts.wholeFunctions.some((range) => range[0] === start && range[1] === end);

// The last of the `eslint-enable` comments that close the rules of `disable`, or null when a rule stays off.
function endOf(facts, disable) {
  const enables = facts.directives
    .filter((directive) => directive.type === 'enable' && directive.range[0] > disable.range[0])
    .sort((a, b) => a.range[0] - b.range[0])
    .map((directive) => ({ range: directive.range, rules: ruleNames(directive.value) }));
  const named = ruleNames(disable.value);
  const ends = (named.length > 0 ? named : [null]).map((rule) =>
    enables.find(({ rules }) => rules.length === 0 || rules.includes(rule)),
  );
  if (ends.includes(undefined)) return null;
  return ends.reduce((last, end) => (end.range[0] > last.range[0] ? end : last));
}

function disableScope(facts, disable) {
  if (disable.type !== 'disable') return 'line';
  const end = endOf(facts, disable);
  if (end === null) return 'file';
  if (isInFunction(facts, disable.range[0], end.range[1])) return 'function';
  const first = facts.tokens.find((token) => token[0] >= disable.range[1]);
  const last = facts.tokens.findLast((token) => token[1] <= end.range[0]);
  return first && last && isWholeFunction(facts, first[0], last[1]) ? 'function' : 'file';
}

function ignoreScope(facts, { range, covered }) {
  if (covered === null || covered.oneLine) return 'line';
  const [start, end] = covered.range;
  return isInFunction(facts, range[0], end) || isWholeFunction(facts, start, end) ? 'function' : 'file';
}

const found = (comment, scope, rules, text) => ({
  start: comment.range[0],
  line: comment.line,
  scope,
  rules,
  ...splitReason(text),
});

const disableEntries = (facts) =>
  facts.directives
    .filter((directive) => directive.type !== 'enable')
    .map((directive) =>
      found(directive, disableScope(facts, directive), ruleNames(directive.value), directive.justification),
    );

// Disable and enable comments are left to `disableEntries`.
function settingEntries(facts) {
  return facts.configs.flatMap((comment) => {
    const [label] = comment.text.trim().split(/\s/, 1);
    const rules = label === 'eslint' ? comment.rules : SETTING_RULES[label];
    if (rules === undefined) return [];
    const mark = REASON_MARK.exec(comment.text);
    const reason = mark ? comment.text.slice(mark.index + mark[0].length) : '';
    return [found(comment, 'file', rules, reason)];
  });
}

function ignoreEntries(facts) {
  return facts.ignores.map((comment) => {
    const above = comment.above?.trim() ?? '';
    const reason = above.startsWith(FORMAT_MARK) ? above.slice(FORMAT_MARK.length) : '';
    return found(comment, ignoreScope(facts, comment), ['format'], reason);
  });
}

// The result entries of one file, in the order of their comments.
export function exceptionEntries(file, facts) {
  return [...disableEntries(facts), ...settingEntries(facts), ...ignoreEntries(facts)]
    .sort((a, b) => a.start - b.start)
    .map(({ line, scope, rules, reason, until }) => ({ file, line, scope, rules, reason, until }));
}
