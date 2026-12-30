// Pure check of the move Cards of a Phase: the `test-fix` Cards of `Scope: move`. It reads no file; the shell hands it
// the phase text, the `waiting` paths of the Slow Test List, the file texts, and which paths are locked unit suites.
import { posix } from 'node:path';
import { foldPath } from '../../pull-work/scripts/gate-core.mjs';
import { casesOf, readMoves } from '../../pull-work/scripts/moved-cases-core.mjs';
import { parseCards } from '../../pull-work/scripts/own-tests-core.mjs';
import { changedNamed, readPublicFunctions } from '../../pull-work/scripts/public-functions-core.mjs';
import { allDepends, cardLines, headerLine } from './card-review-core.mjs';

const PHASE = 'Move Cards: ';
const LIMIT_OFF = /^- \*\*Move limit:\*\*\s*off - \S/;
const FIELD = /^- \*\*Moves:\*\*\s*$/;
const ENTRY = '  - ';
const ID = /(?<![\w-])(?:R\d+-\d+|Q-[a-z0-9-]+)(?![\w-])/g;

// The key of a path in the Card: its folded spelling, never a normalized one, so `./a` is not `a`.
const keyOf = (path, ignoreCase) => foldPath(path, ignoreCase);

// The key of a `Public functions` path, which is looked up in its normalized form.
const normalKeyOf = (path, ignoreCase) => foldPath(posix.normalize(path), ignoreCase);

// The values of `items` once each by `keyFn`, in order.
function uniqueBy(items, keyFn) {
  const found = new Map();
  for (const item of items) {
    const key = keyFn(item);
    if (!found.has(key)) found.set(key, item);
  }
  return [...found.values()];
}

// The values of `items` once each by folded path, in order.
const uniquePaths = (items, ignoreCase, pathOf = (item) => item) =>
  uniqueBy(items, (item) => keyOf(pathOf(item), ignoreCase));

// A suite path in plain repo-relative form: no backslash, no `//`, `/./`, or `/../`, not absolute, not above the root.
const isPlainSuite = (path) =>
  !path.includes('\\') && posix.normalize(path) === path && !path.startsWith('/') && !path.startsWith('../');

// The `Moves` lines of a Card in file order, each as `{ path, to, ids, stays }` or, for a file whose cases all stay,
// `{ path, ids }`, and the text of each unusable line. Each line is read alone, which keeps the order of both kinds.
function moveLines(lines) {
  const start = lines.findIndex((line) => FIELD.test(line));
  const found = { entries: [], bad: [] };
  if (start === -1) return found;
  for (const line of lines.slice(start + 1)) {
    if (!line.startsWith(ENTRY)) break;
    const { moves, kept, bad } = readMoves(`- **Moves:**\n${line}`);
    found.entries.push(...moves, ...kept);
    found.bad.push(...bad);
  }
  return found;
}

const isMove = (entry) => entry.to !== undefined;
const listedIds = (entry) => [...new Set([...entry.ids, ...(entry.stays ?? [])])];

// The IDs of the cases of a test file, one per case; none without the file.
function caseIds(path, textOf) {
  const text = textOf(path);
  return text === null ? [] : casesOf(text, path).map((found) => found.id);
}

// An entry with the cases of its old file and of its unit suites.
function withCases(entry, { textOf, ignoreCase }) {
  const units = uniquePaths(entry.to ?? [], ignoreCase);
  return {
    ...entry,
    old: caseIds(entry.path, textOf),
    units: units.flatMap((unit) => caseIds(unit, textOf)),
  };
}

const unlistedCases = (entry) => {
  const listed = listedIds(entry);
  return [...new Set(entry.old)]
    .filter((id) => !listed.includes(id))
    .map((id) => `${entry.path} has a case of ${id} that the Card does not list`);
};

const unheldIds = (entry) =>
  listedIds(entry)
    .filter((id) => !entry.old.includes(id))
    .map((id) => `${entry.path} has no case of ${id}`);

const uncovered = (entry) =>
  isMove(entry)
    ? entry.ids.filter((id) => !entry.units.includes(id)).map((id) => `no case of ${id} in ${entry.to.join(', ')}`)
    : [];

const count = (ids, id) => ids.filter((other) => other === id).length;

// The IDs that only move and have some new cases, but fewer than old ones.
function fewerCases(entry) {
  if (!isMove(entry)) return [];
  return entry.ids
    .filter((id) => !entry.stays.includes(id))
    .map((id) => ({ id, had: count(entry.old, id), has: count(entry.units, id) }))
    .filter(({ had, has }) => has > 0 && has < had)
    .map(({ id, had, has }) => `${id} has ${had} cases in ${entry.path} and ${has} in the unit suites`);
}

// The entries in sets that hang together by a shared unit suite.
function sharingSets(entries, ignoreCase) {
  const suites = (entry) => entry.to.map((unit) => keyOf(unit, ignoreCase));
  let sets = [];
  for (const entry of entries) {
    const own = suites(entry);
    const touching = sets.filter((set) => set.some((other) => suites(other).some((unit) => own.includes(unit))));
    sets = [...sets.filter((set) => !touching.includes(set)), [...touching.flat(), entry]];
  }
  return sets;
}

// The count of `fewerCases` over the entries that share a unit suite, with each file counted once; one text per ID.
function fewerShared(entries, { textOf, ignoreCase }) {
  const moving = entries.filter(isMove);
  return [...new Set(moving.flatMap((entry) => entry.ids))].flatMap((id) => {
    const only = moving.filter((entry) => entry.ids.includes(id) && !entry.stays.includes(id));
    const short = sharingSets(only, ignoreCase)
      .filter((set) => set.length > 1)
      .map((set) => {
        const to = set.flatMap((entry) => entry.to);
        const units = uniquePaths(to, ignoreCase).flatMap((unit) => caseIds(unit, textOf));
        const old = set.flatMap((entry) => entry.old);
        return { paths: set.map((entry) => entry.path), had: count(old, id), has: count(units, id) };
      })
      .find(({ had, has }) => has > 0 && has < had);
    if (short === undefined) return [];
    return [`${id} has ${short.had} cases in ${short.paths.join(', ')} and ${short.has} in the unit suites`];
  });
}

// What the `->` lines name in other fields of the Card.
function fieldProblems(moves, { card, isSuite, ignoreCase }) {
  const named = new Set(card.tests.map((path) => keyOf(path, ignoreCase)));
  const restored = new Set(card.restores.match(ID) ?? []);
  const suites = moves.flatMap((entry) => entry.to);
  const paths = moves.flatMap((entry) => [entry.path, ...entry.to]);
  return [
    ...suites.filter((path) => !isPlainSuite(path) || !isSuite(path)).map((path) => `${path} is no locked unit suite`),
    ...uniquePaths(paths, ignoreCase)
      .filter((path) => !named.has(keyOf(path, ignoreCase)))
      .map((path) => `Acceptance tests does not name ${path}`),
    ...moves
      .flatMap(listedIds)
      .filter((id) => !restored.has(id))
      .map((id) => `Restores does not name ${id}`),
  ];
}

// The Cards that edit a module of a listed function and that the move Card does not depend on.
function dependProblems(lines, { card, cards, ignoreCase }) {
  const listed = readPublicFunctions(lines.join('\n')).map((entry) => entry.path);
  const depends = allDepends(cards, card.id);
  const others = cards.filter((other) => other.kind !== 'test-fix' && !depends.includes(other.id));
  return others.flatMap((other) =>
    uniqueBy(listed, (path) => normalKeyOf(path, ignoreCase))
      .filter((path) => changedNamed({ files: other.files, deleted: [], changed: [path], ignoreCase }).length > 0)
      .map((path) => `must depend on ${other.id}, which edits ${path}`),
  );
}

// The problems of one move Card, without its `Moves: <SNN>: ` start.
function cardProblems(lines, context) {
  const { waiting, ignoreCase } = context;
  const { entries, bad } = moveLines(lines);
  const firsts = uniquePaths(entries, ignoreCase, (entry) => entry.path);
  const twice = entries.filter((entry) => !firsts.includes(entry)).map((entry) => `${entry.path} is named twice`);
  const listed = new Set(waiting.map((path) => keyOf(path, ignoreCase)));
  const read = firsts.map((entry) => withCases(entry, context));
  return [
    ...(entries.length + bad.length === 0 ? ['line is missing'] : []),
    ...bad.map((text) => `cannot read ${text}`),
    ...twice,
    ...firsts
      .filter((entry) => !listed.has(keyOf(entry.path, ignoreCase)))
      .map((entry) => `${entry.path} is not waiting in the Slow Test List`),
    ...[unlistedCases, unheldIds, uncovered, fewerCases].flatMap((check) => read.flatMap(check)),
    ...fewerShared(read, context),
    ...fieldProblems(firsts.filter(isMove), context),
    ...dependProblems(lines, context),
  ];
}

// The problems of the Phase as a whole: the lane and the limit of one move Card.
function phaseProblems(phaseText, ids, lane) {
  const small = lane === 'small' ? [`${PHASE}the small lane has none`] : [];
  const off = LIMIT_OFF.test(headerLine(phaseText, 'Move limit')?.line ?? '');
  const many = ids.length > 1 && !off ? [`${PHASE}${ids.join(', ')} - a Phase has one`] : [];
  return [...small, ...many];
}

// The problems of the move Cards of a Phase, one text per problem; [] without a move Card. Only the Cards in
// `presented` are checked one by one. `waiting` holds paths, `textOf(path)` is the text of a file or null, and
// `isSuite(path)` says whether it is a locked unit suite.
export function moveCardProblems(phaseText, { presented, lane, waiting, textOf, isSuite, ignoreCase }) {
  const cards = parseCards(phaseText);
  const moveCards = cards.filter((card) => card.kind === 'test-fix' && card.scope === 'move');
  if (moveCards.length === 0) return [];
  const perCard = moveCards
    .filter((card) => presented.includes(card.id))
    .flatMap((card) => {
      const context = { card, cards, waiting, textOf, isSuite, ignoreCase };
      const problems = cardProblems(cardLines(phaseText, card.id), context);
      return [...new Set(problems)].map((text) => `Moves: ${card.id}: ${text}`);
    });
  const ids = moveCards.map((card) => card.id);
  return [...phaseProblems(phaseText, ids, lane), ...perCard];
}
