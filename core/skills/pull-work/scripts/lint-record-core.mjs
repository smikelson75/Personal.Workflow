// Pure rules of a Card's lint record: the `Lint checked`, `Lint stops`, and `Old lint errors left` fields in the text
// of a phase file, and which `Lint Exceptions` of a branch those records and the `add` lines leave unplanned.
import { codeSpan, codeSpans, foldPath } from './gate-core.mjs';
import { cardSection } from './lint-exception-core.mjs';

const CHECKED = '- **Lint checked:**';
const STOPS = '- **Lint stops:**';
const LEFT = '- **Old lint errors left:**';
const UNPLANNED = '  - unplanned ';
const SUB_BULLET = /^\s+\S/;
// The code span a text starts with: it closes at the next backtick run of the same length.
const LEADING_SPAN = /^(`+)(?!`).*?(?<!`)\1(?!`)/;

const oneLine = (reason) => (reason ?? '').replace(/\s+/g, ' ').trim();

// The field that starts with `label` in the lines of one Card section, with its sub-bullets: { at, size }, or null.
function findField(section, label) {
  const at = section.findIndex((line) => line.startsWith(label));
  if (at === -1) return null;
  let size = 1;
  // After the last line there is no sub-bullet: `undefined` is tested as a word without an indent.
  while (SUB_BULLET.test(section[at + size])) size += 1;
  return { at, size };
}

// Puts `added` after the line at `last`, and keeps the file with or without its final line end.
function insertAfter(lines, last, added, eol) {
  const ended = lines[last].endsWith('\n');
  if (!ended) lines[last] += eol;
  const text = added.map((line) => line + eol);
  if (!ended) text[text.length - 1] = added.at(-1);
  lines.splice(last + 1, 0, ...text);
}

// Puts the `added` lines in the place of the Card's field, or after its last line that is not blank; none removes it.
function withField(phaseText, id, label, added) {
  // Each line keeps its own line end.
  const lines = phaseText.split(/(?<=\n)/);
  const start = lines.findIndex((line) => line.startsWith(`## ${id} - `));
  if (start === -1) return phaseText;
  const next = lines.findIndex((line, index) => index > start && line.startsWith('## '));
  const end = next === -1 ? lines.length : next;
  const eol = phaseText.includes('\r\n') ? '\r\n' : '\n';
  const section = lines.slice(start, end);
  const field = findField(section, label);
  if (field !== null) {
    const [lineEnd] = /\r?\n?$/.exec(section[field.at + field.size - 1]);
    const text = added.map((line, index) => line + (index === added.length - 1 ? lineEnd : eol));
    section.splice(field.at, field.size, ...text);
  } else if (added.length > 0) {
    const last = section.findLastIndex((line) => line.trim() !== '');
    insertAfter(section, last, added, eol);
  }
  return [...lines.slice(0, start), ...section, ...lines.slice(end)].join('');
}

function unplannedLine({ file, rules, scope, reason }) {
  const path = codeSpan(file.replace(/^(?:\.\/+)+/, ''));
  const why = oneLine(reason);
  return `${UNPLANNED}${path} - ${rules.join(', ')} - ${scope} - ${why}`;
}

// The phase text with the number of covered files and the unplanned exceptions on the Card; 0 files leaves no field.
export function withLintCheck(phaseText, id, { files, unplanned }) {
  const added = files === 0 ? [] : [`${CHECKED} ${files} files`, ...unplanned.map(unplannedLine)];
  return withField(phaseText, id, CHECKED, added);
}

// The phase text with the number of old lint errors the Card left; `null` leaves no field.
export function withOldErrorsLeft(phaseText, id, count) {
  return withField(phaseText, id, LEFT, count === null ? [] : [`${LEFT} ${count}`]);
}

// The number a field of a Card section holds; 0 without the field.
function countOf(sectionText, label) {
  const line = sectionText.split(/\r?\n/).find((other) => other.startsWith(label));
  return line === undefined ? 0 : Number.parseInt(line.slice(label.length), 10) || 0;
}

// { text, stops } with the count of lint stops of a Card that is there raised by 1.
export function withLintStop(phaseText, id) {
  const stops = countOf(cardSection(phaseText, id), STOPS) + 1;
  return { text: withField(phaseText, id, STOPS, [`${STOPS} ${stops}`]), stops };
}

function readUnplanned(line) {
  const text = line.slice(UNPLANNED.length);
  const span = LEADING_SPAN.exec(text)?.[0] ?? '';
  const [, ruleText = '', scope = '', ...reason] = text.slice(span.length).split(' - ');
  const rules = ruleText
    .split(',')
    .map((rule) => rule.trim())
    .filter((rule) => rule !== '')
    .sort();
  return { path: codeSpans(span)[0] ?? '', rules, scope: scope.trim(), reason: reason.join(' - ').trim() };
}

// { files, stops, unplanned } as a Card section holds them.
export function readLintRecord(sectionText) {
  const lines = sectionText.split(/\r?\n/);
  const field = findField(lines, CHECKED);
  const unplannedOf = ({ at, size }) => lines.slice(at + 1, at + size).filter((line) => line.startsWith(UNPLANNED));
  return {
    files: countOf(sectionText, CHECKED),
    stops: countOf(sectionText, STOPS),
    unplanned: field === null ? [] : unplannedOf(field).map(readUnplanned),
  };
}

// What entries, `add` lines, and records share when they speak of the same exceptions.
const groupKey = (path, { rules, scope }, ignoreCase) =>
  JSON.stringify([foldPath(path.replace(/^(?:\.\/+)+/, ''), ignoreCase), [...rules].sort(), scope]);

const recordKey = (record, ignoreCase) =>
  JSON.stringify([groupKey(record.path, record, ignoreCase), oneLine(record.reason)]);

// The records of one phase file, from `cards` of { mutation, records }. The rounds of mutation fix Cards share one
// commit, so their records overlap: each one counts as often as the one Card that holds it most often.
export function phaseRecords(cards, ignoreCase) {
  const own = cards.filter((card) => !card.mutation).flatMap((card) => card.records);
  const shared = new Map();
  for (const card of cards.filter((other) => other.mutation)) {
    for (const [key, same] of Map.groupBy(card.records, (record) => recordKey(record, ignoreCase))) {
      const held = shared.get(key) ?? [];
      shared.set(key, [...held, ...same.slice(held.length)]);
    }
  }
  return [...own, ...[...shared.values()].flat()];
}

// `entries` of { file, line, rules, scope, reason }, in their order, each with `planned`. An entry is unplanned when
// no `add` line names its group, or when a record with its reason marks it; each record marks one, from the bottom up.
export function markPlanned({ entries, adds, records, ignoreCase }) {
  const named = new Set(adds.map((add) => groupKey(add.path, add, ignoreCase)));
  const left = Map.groupBy(records, (record) => recordKey(record, ignoreCase));
  const unplanned = new Set();
  for (const entry of [...entries].sort((a, b) => b.line - a.line)) {
    const group = groupKey(entry.file, entry, ignoreCase);
    const record = JSON.stringify([group, oneLine(entry.reason)]);
    if (!named.has(group) || left.get(record)?.pop() !== undefined) unplanned.add(entry);
  }
  return entries.map((entry) => ({ ...entry, planned: !unplanned.has(entry) }));
}
