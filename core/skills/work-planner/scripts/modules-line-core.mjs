// Pure check of the `Modules:` line of a phase header against the Cards of the phase file and the public functions
// that no production file uses. It reads no file and runs no git.
import { posix } from 'node:path';
import { foldPath } from '../../pull-work/scripts/gate-core.mjs';
import { matchesEntry } from '../../pull-work/scripts/lint-core.mjs';
import { parseCards } from '../../pull-work/scripts/own-tests-core.mjs';
import { changedNamed } from '../../pull-work/scripts/public-functions-core.mjs';
import { allDepends, headerLine } from './card-review-core.mjs';

const MADE = 'Made private';
const SPLIT = 'Split';
const WIDE = 'Wide, not split';
const PATH_ITEM = /^(?<path>[^:]+) - (?<id>S\d{2,})$/;
const FORMS = {
  [MADE]: /^(?<path>[^:]+): (?<names>[\w$]+(?:, [\w$]+)*) - (?<id>S\d{2,})$/,
  [SPLIT]: PATH_ITEM,
  [WIDE]: PATH_ITEM,
};
const LABELS = Object.keys(FORMS);

const keyOf = (path, ignoreCase) => foldPath(posix.normalize(path), ignoreCase);

// The problems of the sub-bullet labels, and of each label that is missing or empty.
function labelProblems(parsed) {
  const inOrder = parsed.length === LABELS.length && parsed.every(({ label }, i) => label === LABELS[i]);
  const order = inOrder ? [] : [`Modules: sub-bullets must be ${MADE}, ${SPLIT}, and ${WIDE}`];
  const empty = LABELS.filter((label) => !parsed.find((sub) => sub.label === label)?.value);
  return [...order, ...empty.map((label) => `Modules: ${label}: is missing or empty`)];
}

// The readable items of the three sub-bullets as `{ label, path, names, id }`, and the problems of the line's form.
function readItems(subs) {
  const parsed = subs.map((sub) => {
    const colon = sub.indexOf(':');
    return colon === -1
      ? { label: sub.trim(), value: '' }
      : { label: sub.slice(0, colon).trim(), value: sub.slice(colon + 1).trim() };
  });
  const problems = labelProblems(parsed);
  const items = [];
  for (const label of LABELS) {
    const value = parsed.find((sub) => sub.label === label)?.value;
    if (!value || value === 'none') continue;
    for (const text of value.split('; ')) {
      const found = FORMS[label].exec(text);
      if (found === null) problems.push(`Modules: cannot read ${label}: ${text}`);
      else items.push({ label, ...found.groups, names: found.groups.names?.split(', ') ?? [] });
    }
  }
  return { items, problems };
}

// True when the `Files` of the Card edit `path`.
function edits(card, path, ignoreCase) {
  const files = card.files.filter((file) => !card.created.includes(file) && !card.deleted.includes(file));
  return changedNamed({ files, deleted: [], changed: [path], ignoreCase }).length > 0;
}

// The problems of the Card that an item names.
function cardProblems({ label, path, id }, { cards, ignoreCase }) {
  const card = cards.find((other) => other.id === id);
  if (card === undefined) return [`Modules: no Card ${id}`];
  const problems = edits(card, path, ignoreCase) ? [] : [`Modules: ${id} does not edit ${path}`];
  if (label === SPLIT && card.kind !== 'setup') problems.push(`Modules: ${id} is not a setup Card`);
  return problems;
}

// The presented Cards that edit a split path without depending on the Card that splits it.
function dependProblems({ path, id }, { cards, presented, ignoreCase }) {
  if (!cards.some((card) => card.id === id)) return [];
  return cards
    .filter((card) => card.id !== id && presented.includes(card.id) && edits(card, path, ignoreCase))
    .filter((card) => !allDepends(cards, card.id).includes(id))
    .map((card) => `Modules: ${card.id} edits ${path} and must depend on ${id}`);
}

// The paths that are under `Split` and under `Wide, not split`.
function bothProblems(items, ignoreCase) {
  const split = new Set(items.filter((item) => item.label === SPLIT).map((item) => keyOf(item.path, ignoreCase)));
  return items
    .filter((item) => item.label === WIDE && split.has(keyOf(item.path, ignoreCase)))
    .map((item) => `Modules: ${item.path} is under ${SPLIT} and under ${WIDE}`);
}

// The tests of `lockedBy` that no `test-fix` Card of assertion scope names, as the file or a folder above it.
function lockedProblems({ path, name }, lockedBy, { cards, ignoreCase }) {
  const changed = cards
    .filter((card) => card.kind === 'test-fix' && card.scope === 'assertion')
    .flatMap((card) => card.tests);
  return lockedBy
    .filter((file) => !matchesEntry(file, changed, ignoreCase))
    .map((file) => `Modules: ${path}: ${name} is used by ${file}, and no test-fix Card changes that test`);
}

// The problems of one name under `Made private`.
function nameProblems(path, name, context) {
  const { hits, unread, ignoreCase } = context;
  const key = keyOf(path, ignoreCase);
  const hit = hits.find((other) => other.name === name && keyOf(other.path, ignoreCase) === key);
  if (hit !== undefined) return lockedProblems({ path, name }, hit.lockedBy, context);
  if (unread.some((other) => keyOf(other, ignoreCase) === key)) return [];
  return [`Modules: ${path}: ${name} is not reported by public-functions.mjs`];
}

// The reported names that have to be under `Made private` and are not.
function unlistedProblems(items, { hits, ignoreCase }) {
  const isListed = ({ path, name }) =>
    items.some((item) => item.names.includes(name) && keyOf(item.path, ignoreCase) === keyOf(path, ignoreCase));
  return hits
    .filter((hit) => hit.lockedBy.length === 0 && !isListed(hit))
    .map(({ path, name }) => `Modules: ${path}: ${name} is used by no other production file and is not under ${MADE}`);
}

// The problems of the `Modules:` line, one text per problem; [] when whole. `presented` lists the IDs of the Cards
// that are checked, and `hits` and `unread` are what `moduleFacts` of public-functions.mjs returns for them.
export function modulesProblems(phaseText, { presented, hits, unread, ignoreCase }) {
  const line = headerLine(phaseText, 'Modules');
  if (line === null) return ['Modules: line is missing'];
  const { items, problems } = readItems(line.subs);
  const context = { cards: parseCards(phaseText), presented, hits, unread, ignoreCase };
  const made = items.filter((item) => item.label === MADE && presented.includes(item.id));
  return [
    ...new Set([
      ...problems,
      ...items.flatMap((item) => cardProblems(item, context)),
      ...items.filter((item) => item.label === SPLIT).flatMap((item) => dependProblems(item, context)),
      ...bothProblems(items, ignoreCase),
      ...made.flatMap((item) => item.names.flatMap((name) => nameProblems(item.path, name, context))),
      ...unlistedProblems(made, context),
    ]),
  ];
}
