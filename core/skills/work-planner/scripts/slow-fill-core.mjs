// Pure rules that fill the Slow Test List from the results of a full suite run (R217): read the time of each result of
// a TAP text, add the slow test files to the entries, and set a file back to `moved` when its cases are approved to
// stay by a completed move Card. No file or git access.
import { foldPath } from '../../pull-work/scripts/gate-core.mjs';
import { phaseCards } from '../../pull-work/scripts/late-fix-core.mjs';
import { cardSection } from '../../pull-work/scripts/lint-exception-core.mjs';
import { readMoves } from '../../pull-work/scripts/moved-cases-core.mjs';
import { completedIds, sliceRows } from '../../pull-work/scripts/phase-step-core.mjs';
import { isAcceptanceFile, setStates } from './slow-tests-core.mjs';

const SLOW_MS = 3000;
const RESULT = /^(?:not )?ok\b/;
const DURATION = /^ {2}duration_ms: (\d+(?:\.\d+)?)$/;
const CASE_ID = /^\[(R\d+-\d+|Q-[a-z0-9-]+)\]/;

// The time in ms of each column-0 result of a TAP text, in order; null for a result whose block does not start with it.
export function topTimes(text) {
  const lines = text.split('\n').map((line) => line.replace(/\r$/, ''));
  return lines.flatMap((line, at) => {
    if (!RESULT.test(line)) return [];
    const found = lines[at + 1] === '  ---' ? DURATION.exec(lines[at + 2] ?? '') : null;
    return [found === null ? null : Number(found[1])];
  });
}

// True when the title of a case is the path of its file, so that the case stands for the whole file.
function standsForFile({ title, file }, ignoreCase) {
  if (file === null) return false;
  const name = foldPath(title.replaceAll('\\', '/'), ignoreCase);
  const path = foldPath(file, ignoreCase);
  return name === path || name.endsWith(`/${path}`);
}

// True when the file of a case is the file at `path`, with letter case folded when `ignoreCase` is set.
const sameFile = (file, path, ignoreCase) => file !== null && foldPath(file, ignoreCase) === foldPath(path, ignoreCase);

// The last move of `moves` that names the file at `path`, or undefined.
function moveOf(moves, path, ignoreCase) {
  return moves.findLast((move) => sameFile(move.path, path, ignoreCase));
}

// True when a case is approved to stay: its title opens with an ID in brackets, and the last move of its file lists
// that ID under `stays`.
function isApproved({ title, file }, moves, ignoreCase) {
  const id = CASE_ID.exec(title)?.[1];
  if (id === undefined) return false;
  return moveOf(moves, file, ignoreCase)?.stays.includes(id) ?? false;
}

// The files with a slow case, by folded path, each as `{ path, seconds, open }`. `open` is true when a slow case of
// the file is not approved to stay.
function slowFiles(cases, moves, ignoreCase) {
  const files = new Map();
  for (const entry of cases) {
    const { file, ms } = entry;
    if (file === null) continue;
    const key = foldPath(file, ignoreCase);
    const found = files.get(key) ?? { path: file, total: 0, slow: false, open: false };
    found.total += ms ?? 0;
    const slow = ms >= SLOW_MS;
    found.slow ||= slow;
    found.open ||= slow && !isApproved(entry, moves, ignoreCase);
    files.set(key, found);
  }
  return new Map(
    [...files]
      .filter(([, { slow }]) => slow)
      .map(([key, { path, total, open }]) => [key, { path, seconds: Math.round(total / 100) / 10, open }]),
  );
}

// The moves of the completed Cards of the phases, each phase as `{ id, planText, phaseCompleted, text }`, in order of
// the Phase number and then of the Card number. A Card with no section gives none.
export function completedMoves(phases) {
  const found = phases.flatMap(({ id, planText, phaseCompleted, text }) => {
    const ids = completedIds({ rows: sliceRows(planText, id), phaseCompleted, cards: phaseCards(text) });
    return ids.map((card) => {
      const section = cardSection(text, card);
      return {
        phase: Number(id.replace(/\D/g, '')),
        card: Number(card.replace(/\D/g, '')),
        moves: section === null ? [] : readMoves(section).moves,
      };
    });
  });
  return found.sort((a, b) => a.phase - b.phase || a.card - b.card).flatMap(({ moves }) => moves);
}

// The entries after a full run with these `cases`, each `{ title, ms, file }`. A `waiting` or `stays` entry without its
// file is dropped. A slow file gets a `waiting` entry when it has none, or a `moved` one with a slow case that is not
// approved to stay; `added` counts those. A `waiting` entry whose cases are all approved to stay by the last of
// `moves` of its file is set to `moved`. `lost` holds the titles of the slow cases with no file.
export function fillList(entries, { cases, exists, oracles, ignoreCase, moves = [] }) {
  const counted = cases.filter((entry) => !standsForFile(entry, ignoreCase));
  const listed = new Map(
    entries
      .filter((entry) => entry.state === 'moved' || exists(entry.path))
      .map((entry) => [foldPath(entry.path, ignoreCase), entry]),
  );
  let added = 0;
  for (const [key, { path, seconds, open }] of slowFiles(counted, moves, ignoreCase)) {
    const old = listed.get(key);
    const wanted = old === undefined ? isAcceptanceFile(path, { oracles, ignoreCase }) : old.state === 'moved' && open;
    if (!wanted) continue;
    listed.set(key, { path: old?.path ?? path, state: 'waiting', seconds });
    added += 1;
  }
  let result = [...listed.values()];
  for (const entry of result.filter((item) => item.state === 'waiting')) {
    const move = moveOf(moves, entry.path, ignoreCase);
    const own = counted.filter(({ file }) => sameFile(file, entry.path, ignoreCase));
    if (move === undefined || own.length === 0 || !own.every((item) => isApproved(item, moves, ignoreCase))) continue;
    const set = setStates(result, [{ path: entry.path, state: 'moved', to: move.to }], { oracles, ignoreCase });
    if (set.fault === undefined) result = set.entries;
  }
  const lost = counted.filter(({ file, ms }) => file === null && ms >= SLOW_MS).map(({ title }) => title);
  return { entries: result, added, lost };
}
