// Pure rules of a Card's lint record: the `Lint checked` and `Lint stops` fields in the text of a phase file.
import { codeSpan, codeSpans } from './gate-core.mjs';
import { cardSection } from './lint-exception-core.mjs';

const CHECKED = '- **Lint checked:**';
const STOPS = '- **Lint stops:**';
const UNPLANNED = '  - unplanned ';
const SUB_BULLET = /^\s+\S/;
// The code span a text starts with: it closes at the next backtick run of the same length.
const LEADING_SPAN = /^(`+)(?!`).*?(?<!`)\1(?!`)/;

const bareLine = (line) => line.replace(/\r?\n$/, '');

// The lines of the field that starts with `label`, among the lines from `start` to `end`: { at, size }, or null.
function findField(lines, label, { start, end }) {
  const at = lines.findIndex((line, index) => index > start && index < end && line.startsWith(label));
  if (at === -1) return null;
  let size = 1;
  while (at + size < end && SUB_BULLET.test(lines[at + size])) size += 1;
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
  const field = findField(lines, label, { start, end });
  if (field !== null) {
    const tail = lines[field.at + field.size - 1];
    const lineEnd = tail.slice(bareLine(tail).length);
    const text = added.map((line, index) => line + (index === added.length - 1 ? lineEnd : eol));
    lines.splice(field.at, field.size, ...text);
  } else if (added.length > 0) {
    const last = lines.findLastIndex((line, index) => index < end && line.trim() !== '');
    insertAfter(lines, last, added, eol);
  }
  return lines.join('');
}

function unplannedLine({ file, rules, scope, reason }) {
  const path = codeSpan(file.replace(/^(?:\.\/+)+/, ''));
  const why = (reason ?? '').replace(/\s+/g, ' ').trim();
  return `${UNPLANNED}${path} - ${rules.join(', ')} - ${scope} - ${why}`;
}

// The phase text with the number of covered files and the unplanned exceptions on the Card; 0 files leaves no field.
export function withLintCheck(phaseText, id, { files, unplanned }) {
  const added = files === 0 ? [] : [`${CHECKED} ${files} files`, ...unplanned.map(unplannedLine)];
  return withField(phaseText, id, CHECKED, added);
}

// The number a field of a Card section holds; 0 without the field.
function countOf(sectionText, label) {
  const line = sectionText.split(/\r?\n/).find((other) => other.startsWith(label));
  return line === undefined ? 0 : Number.parseInt(line.slice(label.length), 10) || 0;
}

// { text, stops } with the Card's count of lint stops raised by 1.
export function withLintStop(phaseText, id) {
  const stops = countOf(cardSection(phaseText, id) ?? '', STOPS) + 1;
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
  const field = findField(lines, CHECKED, { start: -1, end: lines.length });
  const bullets = field === null ? [] : lines.slice(field.at + 1, field.at + field.size);
  return {
    files: countOf(sectionText, CHECKED),
    stops: countOf(sectionText, STOPS),
    unplanned: bullets.filter((line) => line.startsWith(UNPLANNED)).map(readUnplanned),
  };
}
