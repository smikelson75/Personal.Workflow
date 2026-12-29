// Pure choice of the next end-of-Phase step. Reads no argv, env, file, or network.
import { matchesEntry } from './lint-core.mjs';

const ROW = /^\|\s*(S\d+)\s*\|.*\|\s*([^|]*?)\s*\|\s*$/;

// Map of Card ID to status from the `## <PNN> slices` table of a plan text; empty without the table.
export function sliceRows(planText, phase) {
  const rows = new Map();
  let inTable = false;
  for (const line of planText.split(/\r?\n/)) {
    if (line.startsWith('## ')) inTable = line.trim() === `## ${phase} slices`;
    const row = inTable ? ROW.exec(line) : null;
    if (row !== null) rows.set(row[1], row[2]);
  }
  return rows;
}

// The IDs of the completed Cards. A completed Phase has no slice table, so each of its Cards is completed.
export function completedIds({ rows, phaseCompleted, cards }) {
  if (rows.size === 0) return phaseCompleted ? cards.map((card) => card.id) : [];
  return [...rows].filter(([, status]) => status === 'completed').map(([id]) => id);
}

// `late`, `claim`, `round`, `mutation`, `ignored`, or `added`; the first that matches wins.
function kindOf(card, phase) {
  if (card.round !== null) return 'late';
  if (card.title.startsWith('Claim fix: ')) return 'claim';
  if (card.title.startsWith('Review round')) return 'round';
  if (card.title.startsWith(`Kill ${phase} mutation survivors`)) return 'mutation';
  return card.kind === 'test-fix' ? 'ignored' : 'added';
}

// True when the Card's `Files` name a path outside `.workflow/` and every `Oracle`.
function changesCode(card, { oracles, ignoreCase }) {
  return card.files
    .map((path) => path.replace(/^\.\//, ''))
    .some((path) => !path.startsWith('.workflow/') && !matchesEntry(path, oracles, ignoreCase));
}

function unfinishedStep({ cards, rows, phase }) {
  const open = cards.filter((card) => rows.has(card.id) && rows.get(card.id) !== 'completed');
  const round = open.find((card) => kindOf(card, phase) === 'mutation');
  if (round !== undefined) return `mutation round ${round.id}`;
  return [...rows.values()].some((status) => status !== 'completed') ? 'cards' : null;
}

// The `Pre-fix` of the lowest of these `Late Fix` Cards that belongs to the newest round.
function newestRoundPreFix(late) {
  let index = late.length - 1;
  while (index > 0 && late[index - 1].round === late.at(-1).round) index -= 1;
  return late[index].preFix;
}

function reviewStep(facts) {
  const { review, completedSince, phase } = facts;
  if (review === null) return 'review';
  const done = completedSince(review);
  const ofKind = (kind) => done.filter((card) => kindOf(card, phase) === kind);
  if (ofKind('round').length > 0) return 'review';
  const late = ofKind('late').filter((card) => changesCode(card, facts));
  if (late.length > 0) return `review refix ${newestRoundPreFix(late)}`;
  return ofKind('added').length > 0 ? `review refix ${review}` : null;
}

// True when an added Card that changes code was completed since the commit `sha`.
const addedCodeSince = (facts, sha) =>
  facts.completedSince(sha).some((card) => kindOf(card, facts.phase) === 'added' && changesCode(card, facts));

// The mutation step: with no record of it, a commit of the step shows that it ended.
function mutationStep(facts) {
  if (facts.lane === 'small' || facts.phaseCompleted) return null;
  const mutation = facts.record.mutation;
  if (!mutation) {
    if (facts.mutationCommit === null) return 'mutation';
    return addedCodeSince(facts, facts.mutationCommit) ? 'mutation --again' : null;
  }
  if (mutation.head && addedCodeSince(facts, mutation.head)) return 'mutation --again';
  if (mutation.state === 'settle') return 'settle';
  return mutation.state === 'ended' ? null : 'mutation';
}

// The steps after a `Late Fix` completed since the full run, when at most its own change to a shared file cancels the
// results: the mutation run of its code, then the rerun. Null when neither is due.
function lateStep(facts) {
  const { record, completedSince, standing, sharedOnly, lane, phase } = facts;
  const head = record.suite?.head;
  if (!head || (!standing && !sharedOnly)) return null;
  const fixes = completedSince(head).filter((card) => kindOf(card, phase) === 'late');
  if (fixes.length === 0) return null;
  // The fixes completed since the commit `sha` of an earlier run; all of them without one.
  const pending = (sha) => {
    if (!sha) return fixes;
    const ids = completedSince(sha).map((card) => card.id);
    return fixes.filter((card) => ids.includes(card.id));
  };
  if (lane !== 'small' && pending(record.late?.measured).some((card) => changesCode(card, facts))) {
    return 'late mutation';
  }
  return pending(record.late?.rerun).length > 0 ? 'rerun' : null;
}

function suiteStep({ standing, openBreak, lane }) {
  if (!standing) return 'suite';
  if (openBreak) return 'late-fix';
  return lane === 'small' ? 'complete' : 'trace';
}

// The first step of a Phase that has not ended. `facts` holds `phase`, `lane`, `phaseCompleted`, the Cards, the slice
// `rows`, the `review` and `mutationCommit` shas or null, `completedSince(sha)`, the `record`, whether its suite
// results are `standing` and hold an `openBreak`, `sharedOnly` when only a `Late Fix` to a shared file cancels them,
// and `oracles` with `ignoreCase`.
export function nextStep(facts) {
  return unfinishedStep(facts) ?? reviewStep(facts) ?? mutationStep(facts) ?? lateStep(facts) ?? suiteStep(facts);
}
