// Pure parsing of a Card and a diff, the miss list, and the retry answer, for oracle-edit.mjs.
import { holdsChangedName, readChangedCalls } from './changed-call-core.mjs';
import { codeSpans, foldPath } from './gate-core.mjs';
import { casesOf, moveGaps, readMoves } from './moved-cases-core.mjs';

const HUNK = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;
const TAG = /\[(R\d+-\d+|Q-[a-z0-9-]+)\]/g;
// An added line that a move may bring: its first word takes a name from another module.
const IMPORT_LINE = /^\s*(?:import|from|using|#include)(?!\w)/;
// A case title opener: text with no quote or `(` before one `(`, then an optional `name =`, then a quote and the tag.
const OPENER = /^[^'"`(]*\(\s*(?:\w+\s*=\s*)?['"`]\[(R\d+-\d+|Q-[a-z0-9-]+)\]/;
// A line that starts a declaration.
const DECLARATION = /^\s*(?:export\s+(?:default\s+)?)?(async\s+function|function|const|let|var|class|def)(?![\w$])/;
// A line that closes a bracket opens no block of its own.
const CLOSER = /^\s*[)\]}]/;

export function backticked(text) {
  return codeSpans(text).map((span) => span.replace(/\/+$/, ''));
}

// True when the Git `path` is one of the Card `roots` or lies under one.
export function under(path, roots, ignoreCase = false) {
  const bare = foldPath(path, ignoreCase);
  return roots.map((root) => foldPath(root, ignoreCase)).some((root) => bare === root || bare.startsWith(`${root}/`));
}

// The `## <id> - ...` Card's check inputs, or null when there is no such Card.
export function parseCard(text, id) {
  const card = text.split(/(?<![^\n])(?=## )/).find((c) => c.startsWith(`## ${id} - `));
  if (card === undefined) return null;
  const field = (name) => new RegExp(`^- \\*\\*${name}:\\*\\*([^\\n]*)`, 'm').exec(card)?.[1].trim() ?? '';
  const { moves, kept, bad: badMoves } = readMoves(card);
  return {
    kind: field('Kind'),
    scope: field('Scope'),
    paths: backticked(field('Acceptance tests')),
    adds: field('Adds')
      .split(',')
      .map((value) => value.replaceAll('`', '').trim())
      .filter((value) => value !== ''),
    ...readChangedCalls(card),
    moves,
    kept,
    badMoves,
    retried: /^- \*\*Repair retry:\*\*/m.test(card),
  };
}

// Every removed and added line of a `git diff -U0`: removed lines carry old file numbers, added lines new ones.
export function parseDiff(diffText) {
  const lines = [];
  let oldPath = '';
  let newPath = '';
  let oldLine = 0;
  let newLine = 0;
  let oldLeft = 0;
  let newLeft = 0;
  // A header path, without the quotes or the trailing tab git may put around it, and without its a/ or b/.
  const headerPath = (raw) => unquote(raw.replace(/\r?\t?$/, '')).slice(2);
  for (const raw of diffText.split('\n')) {
    const text = raw.replace(/\r$/, '');
    // Inside a hunk the header counts decide, so a removed `-- x` line is not read as a `---` header.
    if (oldLeft > 0 && raw.startsWith('-')) {
      lines.push({ path: oldPath, sign: '-', line: oldLine, text: text.slice(1) });
      oldLine += 1;
      oldLeft -= 1;
    } else if (newLeft > 0 && raw.startsWith('+')) {
      lines.push({ path: newPath, sign: '+', line: newLine, text: text.slice(1) });
      newLine += 1;
      newLeft -= 1;
    } else if (raw.startsWith('--- ')) {
      oldPath = headerPath(raw.slice(4));
    } else if (raw.startsWith('+++ ')) {
      newPath = headerPath(raw.slice(4));
    } else {
      const hunk = HUNK.exec(raw);
      if (hunk === null) continue;
      oldLine = Number(hunk[1]);
      oldLeft = Number(hunk[2] ?? 1);
      newLine = Number(hunk[3]);
      newLeft = Number(hunk[4] ?? 1);
    }
  }
  return lines;
}

const C_ESCAPES = { '\\': '\\', '"': '"', a: '\x07', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v' };

// A header path in double quotes, with git's C-style escapes decoded; an unquoted path is returned as it is.
function unquote(raw) {
  const quoted = /^"([\s\S]*)"$/.exec(raw);
  if (quoted === null) return raw;
  return quoted[1].replace(/\\(\\|"|[abfnrtv]|[0-7]{3})/g, (_, esc) =>
    esc.length === 3 ? String.fromCharCode(parseInt(esc, 8)) : C_ESCAPES[esc],
  );
}

// Why the changed `path` of a call Card may not change, or null. `texts` holds its text at the base and now.
function callPathMiss(path, { newFiles, texts, calls }) {
  if (newFiles.includes(path)) return `${path} is a new file`;
  if (calls.length === 0 || holdsChangedName(texts.get(path), calls)) return null;
  return `${path} calls no changed function`;
}

// The `Moves` entry whose old file is `path`, or undefined.
function movedEntry(path, { moves = [], ignoreCase }) {
  const bare = foldPath(path, ignoreCase);
  return moves.find((entry) => foldPath(entry.path, ignoreCase) === bare);
}

const rowsOf = (text) => text.split('\n').map((row) => row.replace(/\r$/, ''));

// The cases of `path` in `text` with the text of each; a file that is gone has none.
function casesWithText(text, path) {
  if (text === null) return [];
  const rows = rowsOf(text);
  return casesOf(text, path).map((found) => ({ ...found, body: rows.slice(found.line - 1, found.end).join('\n') }));
}

// The IDs that the old file of one entry holds at the base and that the Card lists under neither list.
function unlistedIds({ path, ids, stays }, texts) {
  const held = casesWithText(texts.get(path)?.[0] ?? null, path).map((found) => found.id);
  return [...new Set(held)].filter((id) => !ids.includes(id) && !stays.includes(id));
}

// An unlisted case is locked like a staying one.
const withUnlisted = (entry, texts) => ({ ...entry, stays: [...entry.stays, ...unlistedIds(entry, texts)] });

// The staying IDs of one entry whose cases changed. An ID that also moves may hold fewer cases than at the base; an ID
// with no case now is left to `moveGaps`.
function changedStays({ path, ids, stays }, texts) {
  const [base, now] = texts.get(path) ?? [null, null];
  const before = casesWithText(base, path);
  const after = casesWithText(now, path);
  const bodies = (cases, id) => cases.filter((found) => found.id === id).map((found) => found.body);
  return [...new Set(stays)].filter((id) => {
    const then = bodies(before, id);
    const held = bodies(after, id);
    if (held.length === 0) return false;
    if (ids.includes(id)) return held.some((body) => !then.includes(body));
    return then.length !== held.length || then.some((body, index) => body !== held[index]);
  });
}

const indentOf = (row) => row.length - row.trimStart().length;

// The old file of one entry at the base, and the numbers of its removed lines.
function oldFile(entry, { lines, texts, ignoreCase }) {
  const base = texts.get(entry.path)?.[0] ?? '';
  const removed = lines
    .filter(({ sign, path }) => sign === '-' && movedEntry(path, { moves: [entry], ignoreCase }) !== undefined)
    .map(({ line }) => line);
  return { rows: rowsOf(base), cases: casesOf(base, entry.path), removed: new Set(removed) };
}

const casesAt = (cases, line) => cases.filter((found) => found.line <= line && line <= found.end);

// True when the row at `index` lies in a function or value declaration whose header line stays. A class is no such
// helper: each of its members is one of its own.
function inKeptHelper(index, { rows, removed }) {
  let indent = indentOf(rows[index]);
  for (let at = index - 1; at >= 0 && indent > 0; at -= 1) {
    const row = rows[at];
    if (row.trim() === '' || indentOf(row) >= indent || CLOSER.test(row)) continue;
    const keyword = DECLARATION.exec(row)?.[1];
    if (keyword !== undefined && keyword !== 'class' && !removed.has(at + 1)) return true;
    indent = indentOf(row);
  }
  return false;
}

// True when the removed `line` lies in no case and its helper stays: it opens no helper of its own, and the nearest line
// above it that is indented no deeper than the first case is not removed.
function isLooseRemoval(line, file) {
  const { rows, cases, removed } = file;
  if (casesAt(cases, line).length > 0) return false;
  const depth = cases.length === 0 ? 0 : indentOf(rows[cases[0].line - 1]);
  const own = rows[line - 1];
  if (indentOf(own) <= depth && DECLARATION.test(own) && !inKeptHelper(line - 1, file)) return false;
  const above = rows.slice(0, line - 1).findLastIndex((row) => row.trim() !== '' && indentOf(row) <= depth);
  return above === -1 || !removed.has(above + 1);
}

// What one line of a moved file breaks. The staying cases are compared as a whole, not line by line.
function moveLineMisses({ path, sign, line, text }, input) {
  const entry = movedEntry(path, input);
  if (entry === undefined) return [];
  if (sign === '+') return text.trim() === '' || IMPORT_LINE.test(text) ? [] : ['line added'];
  if (text.search(input.assertRe) === -1) return [];
  return isLooseRemoval(line, oldFile(entry, input)) ? ['assert line removed outside the moved cases'] : [];
}

// Why the changed `path` of a move Card may not change, or null.
function movePathMiss(path, input) {
  return movedEntry(path, input) === undefined ? `${path} is no file whose cases move` : null;
}

// The located miss of a changed path as a whole, or null.
function pathMiss(path, input) {
  const { scope, paths, ignoreCase } = input;
  let miss = null;
  if (!under(path, paths, ignoreCase)) miss = `${path} outside the Card's Acceptance tests`;
  else if (scope === 'call') miss = callPathMiss(path, input);
  else if (scope === 'move') miss = movePathMiss(path, input);
  return miss === null ? null : { path, line: 0, miss };
}

// What one added line of a regression Card breaks; every Adds ID it names is put into `tagged`.
function addedLineMisses(text, adds, tagged) {
  for (const [, id] of text.matchAll(TAG)) {
    if (adds.includes(id)) tagged.add(id);
  }
  const opener = OPENER.exec(text);
  return opener === null || adds.includes(opener[1]) ? [] : [`new case tag ${opener[1]} is not in Adds`];
}

function lineMisses(changedLine, input, tagged) {
  const { sign, text } = changedLine;
  const { scope, adds, assertRe } = input;
  if (scope === 'move') return moveLineMisses(changedLine, input);
  if (scope !== 'regression') return text.search(assertRe) === -1 ? [] : ['assert line changed'];
  return sign === '-' ? ['locked line removed or changed'] : addedLineMisses(text, adds, tagged);
}

// The entries that move `id`, in sets that hang together by a shared unit suite.
function sharingSets(moves, id, ignoreCase) {
  const suites = (entry) => entry.to.map((unit) => foldPath(unit, ignoreCase));
  let sets = [];
  for (const entry of moves.filter(({ ids }) => ids.includes(id))) {
    const own = suites(entry);
    const touching = sets.filter((set) => set.some((other) => suites(other).some((unit) => own.includes(unit))));
    sets = [...sets.filter((set) => !touching.includes(set)), [...touching.flat(), entry]];
  }
  return sets;
}

// The cases of `id` in the old files of `entries` at the base, and in those files and their unit suites now, with each
// file counted once.
function caseCounts(entries, id, { texts, ignoreCase }) {
  const count = (files, side) =>
    [...new Map(files.map((file) => [foldPath(file, ignoreCase), file])).values()]
      .flatMap((file) => casesWithText(texts.get(file)?.[side] ?? null, file))
      .filter((found) => found.id === id).length;
  const old = entries.map(({ path }) => path);
  return { had: count(old, 0), has: count([...old, ...entries.flatMap(({ to }) => to)], 1) };
}

// The moved IDs that now have fewer cases than at the base, without those that `gaps` already names. The count over the
// entries that share a unit suite goes before the count of one entry, and each ID gives one text.
function lostCases(moves, gaps, input) {
  const named = new Set(gaps.flatMap((gap) => gap.split(/[\s,]+/)));
  const found = new Map();
  for (const entry of moves) {
    for (const id of entry.ids.filter((other) => !named.has(other) && !found.has(other))) {
      const shared = sharingSets(moves, id, input.ignoreCase).find((set) => set.includes(entry));
      const short = [shared, [entry]].map((set) => caseCounts(set, id, input)).find(({ had, has }) => has < had);
      if (short !== undefined) found.set(id, `${id} had ${short.had} cases and has ${short.has}`);
    }
  }
  return [...found.values()];
}

// What one entry left undone. A lost unlisted case is named after the lost staying ones.
function entryGaps(entry, texts) {
  const textOf = (path) => texts.get(path)?.[1] ?? null;
  const gaps = moveGaps(entry, textOf);
  const unlisted = unlistedIds(entry, texts);
  if (unlisted.length === 0) return gaps;
  const gone = moveGaps({ path: entry.path, to: [], ids: [], stays: unlisted }, textOf);
  const after = gaps.findIndex((gap) => gap.startsWith('no case of ') || gap.endsWith(' left and still exists'));
  return gaps.toSpliced(after === -1 ? gaps.length : after, 0, ...gone);
}

// The misses of a move Card that have no path and line: changed staying cases, what is left undone, and the field.
function moveMisses({ moves = [], kept = [], badMoves = [], texts, ignoreCase }) {
  const changed = moves.flatMap((entry) =>
    changedStays(withUnlisted(entry, texts), texts).map((id) => `case of ${id} changed in ${entry.path}`),
  );
  const gaps = moves.flatMap((entry) => entryGaps(entry, texts));
  const lost = lostCases(moves, gaps, { texts, ignoreCase });
  const none = moves.length + kept.length + badMoves.length === 0 ? ['no Moves line'] : [];
  const unusable = badMoves.map((text) => `Moves line not usable: ${text}`);
  return [...changed, ...gaps, ...lost, ...none, ...unusable];
}

// The misses that have no path and line: those of the Card's own fields, and what a move left undone.
function fieldMisses(input, tagged) {
  const { scope, adds, calls, bad } = input;
  if (scope === 'move') return moveMisses(input);
  if (scope === 'regression') {
    const none = adds.length === 0 ? ['no Adds line'] : [];
    return [...none, ...adds.filter((id) => !tagged.has(id)).map((id) => `${id} has no new case`)];
  }
  if (scope !== 'call') return [];
  if (calls.length === 0 && bad.length === 0) return ['no Changed calls line'];
  return bad.map((text) => `Changed calls line not usable: ${text}`);
}

function byPathThenLine(a, b) {
  if (a.path === b.path) return a.line - b.line;
  return a.path < b.path ? -1 : 1;
}

// True when a removed assert line of a move Card counts: it lies in a case that stays, in a changed case of an ID that
// also moves, or outside every case with its helper left. In any other file, each one counts.
function countsInMove({ path, line }, input) {
  const entry = movedEntry(path, input);
  if (entry === undefined) return true;
  const file = oldFile(entry, input);
  const found = casesAt(file.cases, line);
  if (found.length === 0) return isLooseRemoval(line, file);
  const changed = changedStays(entry, input.texts);
  return found.some(({ id }) => entry.stays.includes(id) && (!entry.ids.includes(id) || changed.includes(id)));
}

// The removed lines that a retry may not restore, as `{ path, line }`. With no assert line in the phase header, any
// removed line counts.
export function lockedRemovals(lines, { scope, assertRe, moves = [], texts = new Map(), ignoreCase = false }) {
  const input = { lines, moves: moves.map((entry) => withUnlisted(entry, texts)), texts, ignoreCase };
  return lines
    .filter(({ sign, text }) => sign === '-' && (assertRe === null || assertRe.test(text)))
    .filter((removal) => scope !== 'move' || countsInMove(removal, input))
    .map(({ path, line }) => ({ path, line }));
}

// The misses in path then line order, with the Adds ID, Changed calls, or move misses last.
export function findMisses({ calls = [], bad = [], newFiles = [], texts = new Map(), ignoreCase = false, ...rest }) {
  const input = { ...rest, calls, bad, newFiles, texts, ignoreCase };
  const located = input.changed.map((path) => pathMiss(path, input)).filter((entry) => entry !== null);
  const tagged = new Set();
  // In a move Card, a path that is a miss as a whole has no line miss.
  const whole = new Set(input.scope === 'move' ? located.map((entry) => entry.path) : []);
  for (const changedLine of input.lines) {
    const { path, line } = changedLine;
    if (whole.has(path)) continue;
    for (const what of lineMisses(changedLine, input, tagged)) {
      located.push({ path, line, miss: `${path}:${line} ${what}` });
    }
  }
  located.sort(byPathThenLine);
  return [...located.map((entry) => entry.miss), ...fieldMisses(input, tagged)];
}

// A --miss text that leaves the draft usable: the lint, format, and exception lines of focused-lint.mjs.
const KEPT_GIVEN = /^(?:lint|format|exception): /;

const isTagMiss = (miss) =>
  miss.endsWith('has no new case') || (miss.includes('new case tag ') && miss.endsWith(' is not in Adds'));

// The exit code and stdout lines of `retry`; the first rule that matches decides. `editMisses` are the misses of
// `check`, `given` the --miss texts, and `removedAsserts` the removed locked assertion lines as { path, line }.
export function retryOf({ id, retried, removedAsserts, editMisses, given }) {
  if (retried) return { code: 1, lines: [`Retry: none - ${id} already had its retry`] };
  const [removed] = [...removedAsserts].sort(byPathThenLine);
  if (removed !== undefined) {
    return { code: 1, lines: [`Retry: none - locked assertion line changed: ${removed.path}:${removed.line}`] };
  }
  const others = given.map((text) => text.replace(/\s+/g, ' ').trim());
  const misses = [...editMisses, ...others];
  if (misses.length === 0) return { code: 3, lines: [`Oracle edit stopped: no miss for ${id}`] };
  const keep = editMisses.every(isTagMiss) && others.every((text) => KEPT_GIVEN.test(text));
  const [verdict, label] = keep ? ['keep', 'Tag retry'] : ['restore', 'Repair retry'];
  return { code: 0, lines: [`Retry: ${verdict}`, `${label}: ${id} - ${misses.join('; ')}`] };
}
