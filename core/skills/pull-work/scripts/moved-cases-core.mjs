// Pure rules of a `Scope: move` test-fix Card: its `Moves` lines, the cases of a test file, and what a move left undone.
import { callSpans } from './module-reader-core.mjs';

const FIELD = /^- \*\*Moves:\*\*\s*$/;
const ENTRY = '  - ';
const MOVE = /^(.+?) -> (.+?): moves (.+?); stays (.+)$/;
const KEEP = /^(.+?): stays (.+?) - (.+)$/;
const CASE_ID = /^(?:R\d+-\d+|Q-[a-z0-9-]+)$/;
// A case title opener, as `OPENER` of oracle-edit-core.mjs, read over line ends: the title may stand on the next line.
const OPENER = /^[^'"`(\r\n]*\(\s*(?:\w+\s*=\s*)?['"`]\[(R\d+-\d+|Q-[a-z0-9-]+)\]/gm;
const SCRIPT_PATH = /\.(?:mjs|cjs|js)$/;

const barePath = (text) => text.replaceAll('`', '').trim();

// The items of a comma list, or null when one of them is not `usable`.
function listOf(text, usable) {
  const items = text.split(',').map(usable);
  return items.every((item) => item !== '') ? items : null;
}

const idsOf = (text) => listOf(text, (item) => (CASE_ID.test(item.trim()) ? item.trim() : ''));

function readMove(entry) {
  const found = MOVE.exec(entry);
  if (found === null) return null;
  const [, path, units, moved, staying] = found;
  const to = listOf(units, barePath);
  const ids = idsOf(moved);
  const stays = staying === 'none' ? [] : idsOf(staying);
  return to && ids && stays ? { path: barePath(path), to, ids, stays } : null;
}

function readKept(entry) {
  const found = KEEP.exec(entry);
  if (found === null || found[1].includes(' -> ')) return null;
  const [, path, staying, reason] = found;
  const ids = idsOf(staying);
  return ids && { path: barePath(path), ids, reason: reason.trim() };
}

// The `  - ` lines directly below the field line, without the `- `.
function entries(sectionText) {
  const lines = sectionText.split(/\r?\n/);
  const start = lines.findIndex((line) => FIELD.test(line));
  if (start === -1) return [];
  const below = lines.slice(start + 1);
  const end = below.findIndex((line) => !line.startsWith(ENTRY));
  return below.slice(0, end === -1 ? below.length : end).map((line) => line.slice(ENTRY.length).trim());
}

// The lines of the `Moves` field in file order: the moved files, the files whose cases stay, and each unusable line.
export function readMoves(sectionText) {
  const found = { moves: [], kept: [], bad: [] };
  for (const entry of entries(sectionText)) {
    const move = readMove(entry);
    const kept = move === null ? readKept(entry) : null;
    if (move !== null) found.moves.push(move);
    else if (kept !== null) found.kept.push(kept);
    else found.bad.push(entry);
  }
  return found;
}

// `{ id, line }` of each line that reads as a case title opener.
function openers(text) {
  return [...text.matchAll(OPENER)].map((found) => ({
    id: found[1],
    line: text.slice(0, found.index).split('\n').length,
  }));
}

// A case of a script is a call, so text inside a string or a template literal neither starts nor ends one.
function scriptCases(text) {
  const ends = new Map();
  for (const { line, end } of callSpans(text)) {
    if (!ends.has(line)) ends.set(line, end);
  }
  return openers(text)
    .filter(({ line }) => ends.has(line))
    .map(({ id, line }) => ({ id, line, end: ends.get(line) }));
}

// Without a reader of the language, a case ends on the last line that is not blank before the next one.
function textCases(text) {
  const lines = text.split('\n');
  return openers(text).map(({ id, line }, index, all) => {
    let end = index + 1 < all.length ? Math.max(line, all[index + 1].line - 1) : lines.length;
    while (end > line && lines[end - 1].trim() === '') end -= 1;
    return { id, line, end };
  });
}

// The cases of a test file in file order, as `{ id, line, end }` with line numbers from 1.
export function casesOf(text, path) {
  return SCRIPT_PATH.test(path) ? scriptCases(text) : textCases(text);
}

// What one `Moves` entry still lacks; `textOf(path)` is the text of a file, or null when it is gone.
export function moveGaps({ path, to, ids, stays }, textOf) {
  const idsIn = (file) => {
    const text = textOf(file);
    return new Set(text === null ? [] : casesOf(text, file).map(({ id }) => id));
  };
  const old = idsIn(path);
  const units = new Set(to.flatMap((unit) => [...idsIn(unit)]));
  const emptied = stays.length === 0 && old.size === 0 && textOf(path) !== null;
  return [
    ...ids.filter((id) => !stays.includes(id) && old.has(id)).map((id) => `${path} still has a case of ${id}`),
    ...stays.filter((id) => !old.has(id)).map((id) => `${path} has no case of ${id}`),
    ...(emptied ? [`${path} has no case left and still exists`] : []),
    ...ids.filter((id) => !units.has(id)).map((id) => `no case of ${id} in ${to.join(', ')}`),
  ];
}
