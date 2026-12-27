// Pure reading of `Late Fix` Cards, of the shared file list, and of the commits made since a full suite run: whether
// its results still stand.
// Reads no argv, env, file, or network.
import { codeSpans, foldPath } from './gate-core.mjs';
import { isFormatSubject } from './lint-core.mjs';

const CARD_HEAD = /^## (S\d{2,}) - (.*)$/;
const PHASE_HEAD = /^# (P\d{2,}) - /;
const LATE_FIX = /^- \*\*Late Fix:\*\*\s*round (\d+)\b/;
const PRE_FIX = /^- \*\*Pre-fix:\*\*\s*`?([^\s`]+)`?\s*$/;
const DOCS_SUBJECT = /^docs(\([^)]*\))?!?: /;
const STOPPED_TITLE = 'Late Fix stopped: ';
const STALLED_TITLE = 'Late Fix stalled after 3 rounds';
const GLOB = /[*?[{]/;

const firstMatch = (lines, pattern) =>
  lines.map((line) => pattern.exec(line)).find((match) => match !== null)?.[1] ?? null;

const fieldText = (lines, name) => {
  const label = `- **${name}:**`;
  return (
    lines
      .find((line) => line.startsWith(label))
      ?.slice(label.length)
      .trim() ?? ''
  );
};

function cardOf(lines, phase) {
  const [, id, title] = CARD_HEAD.exec(lines[0]);
  const round = firstMatch(lines, LATE_FIX);
  return {
    id,
    title,
    phase,
    kind: fieldText(lines, 'Kind'),
    files: codeSpans(fieldText(lines, 'Files')),
    round: round === null ? null : Number(round),
    preFix: firstMatch(lines, PRE_FIX),
    ...(isStopCard(lines, title, round) ? { stop: true } : {}),
  };
}

// True for a Card that ends the `Late Fix` rounds before it.
const isStopCard = (lines, title, round) =>
  title.startsWith(STOPPED_TITLE) ||
  title === STALLED_TITLE ||
  (round !== null && lines.some((line) => line.startsWith('- **Diagnosis:**')));

// Every Card of a phase file, as `{ id, title, phase, kind, files, round, preFix }`. `round` is null on a Card
// without the `Late Fix` field, and `stop` is set only on a stop Card.
export function phaseCards(phaseText) {
  const lines = phaseText.split('\n').map((line) => line.replace(/\r$/, ''));
  const phase = firstMatch(lines, PHASE_HEAD);
  const heads = lines.flatMap((line, index) => (line.startsWith('## ') ? [index] : []));
  return heads.flatMap((start, i) =>
    CARD_HEAD.test(lines[start]) ? [cardOf(lines.slice(start, heads[i + 1] ?? lines.length), phase)] : [],
  );
}

// The Cards of a phase file that have the `Late Fix` field.
export const lateFixCards = (phaseText) => phaseCards(phaseText).filter((card) => card.round !== null);

// The number of `Late Fix` rounds that count toward the limit: those of the Cards after the last stop Card that are not
// in `mergedText`, the phase file at the newest merge of `main`.
export function roundsUsed(phaseText, mergedText = '') {
  const cards = phaseCards(phaseText);
  const merged = new Set(phaseCards(mergedText).map((card) => card.id));
  const after = cards.slice(cards.findLastIndex((card) => card.stop) + 1);
  return new Set(after.filter((card) => card.round !== null && !merged.has(card.id)).map((card) => card.round)).size;
}

const isRepoRelative = (path) =>
  typeof path === 'string' &&
  !path.includes('\\') &&
  !/^[A-Za-z]:/.test(path) &&
  path.split('/').every((segment) => segment !== '' && segment !== '.' && segment !== '..');

// Why `shared` is no list of files, or null.
function listDetail(shared) {
  if (!Array.isArray(shared)) return 'shared is not an array';
  for (const path of shared) {
    if (typeof path === 'string' && GLOB.test(path)) return `${path} is a glob`;
    if (!isRepoRelative(path)) return `${path} is not a repo-relative path`;
  }
  return null;
}

// The text of a shared file list as `{ shared }`, or `{ detail }` when it is not valid.
export function sharedList(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return { detail: 'not one JSON object' };
  }
  if (data === null || typeof data !== 'object' || Array.isArray(data)) return { detail: 'not one JSON object' };
  const unknown = Object.keys(data).find((key) => key !== 'shared');
  if (unknown !== undefined) return { detail: `unknown key "${unknown}"` };
  const detail = listDetail(data.shared);
  return detail === null ? { shared: data.shared } : { detail };
}

// The listed files that are among the changed `paths`.
export function changedShared(shared, paths, ignoreCase) {
  const changed = new Set(paths.map((path) => foldPath(path, ignoreCase)));
  return shared.filter((path) => changed.has(foldPath(path, ignoreCase)));
}

// The `late` entry of a record, empty when it has none.
export const lateEntry = (record) => ({
  measured: null,
  survivors: [],
  notMeasured: [],
  rerun: null,
  noList: false,
  ...record.late,
});

// True when the commit carries the trailer of a marked Card, or is the formatting commit of one. A card that holds a
// `slug` takes only the formatting commit of that Product.
export function isLateFixCommit(commit, cards) {
  return cards.some(
    (card) =>
      (commit.trailers ?? []).includes(`${card.phase} ${card.id}`) ||
      (isFormatSubject(commit.subject) &&
        commit.subject.endsWith(` ${card.id}`) &&
        (card.slug === undefined || commit.subject.startsWith(`style(${card.slug}): `))),
  );
}

// Why one commit cancels suite results: `shared`, `other`, or null when it does not.
function cancels(commit, { cards, shared, docs, ignoreCase }) {
  if (commit.parents.length > 1) return 'other';
  if (commit.paths.every((path) => path.startsWith('.workflow/'))) return null;
  if (isLateFixCommit(commit, cards)) {
    const listed = shared.map((path) => foldPath(path, ignoreCase));
    return commit.paths.some((path) => listed.includes(foldPath(path, ignoreCase))) ? 'shared' : null;
  }
  const refresh = DOCS_SUBJECT.test(commit.subject) && commit.paths.every((path) => docs.includes(path));
  return refresh ? null : 'other';
}

// The first commit that cancels suite results, as `{ sha, reason }`, or null when the results stand. `commits` are
// `{ sha, parents, subject, trailers, paths }`, oldest first. An `other` commit wins over an earlier `shared` one.
export function standing(commits, { cards, shared, docs, ignoreCase = false }) {
  let found = null;
  for (const commit of commits) {
    const reason = cancels(commit, { cards, shared, docs, ignoreCase });
    if (reason === 'other') return { sha: commit.sha, reason };
    if (reason !== null) found ??= { sha: commit.sha, reason };
  }
  return found;
}
