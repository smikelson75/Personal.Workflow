// Pure logic for `done-when.mjs own` and `before`: Card parsing, the test-file rule, which tests are a Card's own,
// and what runs before Dispatch.
import { codeSpans, prefixOf, scan } from './gate-core.mjs';
import { literalPattern } from './suite-line-core.mjs';

const ID = /(?<![\w-])(?:R\d+-\d+|Q-[a-z0-9-]+)(?![\w-])/g;
const SCENARIO = /^\s+- (R\d+-\d+|Q-[a-z0-9-]+)(?![\w-])/;
const TEST_NAMES = [/\.test\./, /\.spec\./, /_test\./, /^test_.*\./, /Test\./, /Tests\./];

export function isTestFile(path) {
  const base = path.split(/[/\\]/).pop();
  return TEST_NAMES.some((name) => name.test(base));
}

const idsIn = (text) => text.match(ID) ?? [];

function parseCard(lines, id) {
  const field = (name) => {
    const label = `- **${name}:**`;
    return lines.find((line) => line.startsWith(label))?.slice(label.length).trim() ?? '';
  };
  const scenarios = [];
  const start = lines.findIndex((line) => line.startsWith('- **Scenarios:**'));
  for (let i = start + 1; start !== -1 && i < lines.length && !lines[i].startsWith('- **'); i += 1) {
    const found = SCENARIO.exec(lines[i]);
    if (found !== null) scenarios.push(found[1]);
  }
  const lintFixes = [];
  const fixes = lines.findIndex((line) => line.startsWith('- **Old lint fixes:**'));
  for (let i = fixes + 1; fixes !== -1 && i < lines.length && !lines[i].startsWith('- **'); i += 1) {
    if (lines[i].startsWith('  - ')) lintFixes.push(lines[i].slice('  - '.length));
  }
  return {
    id,
    kind: field('Kind'),
    scope: field('Scope'),
    depends: field('Depends on').match(/\bS\d{2,}\b/g) ?? [],
    scenarios,
    adds: idsIn(field('Adds')),
    restores: field('Restores'),
    tests: codeSpans(field('Acceptance tests')),
    files: codeSpans(field('Files')),
    suites: codeSpans(field('Suites')),
    created: createdPaths(field('Files')),
    deleted: deletedPaths(field('Files')),
    lintFixes,
  };
}

const createdPaths = (text) => pathsByVerb(text, 'create');
const deletedPaths = (text) => pathsByVerb(text, 'delete');

// The paths of a `Files` text whose nearest verb before them is `wanted`.
function pathsByVerb(text, wanted) {
  let verb;
  return text.split(/(`[^`]*`)/).flatMap((piece, index) => {
    if (index % 2 === 0) {
      verb = piece.match(/\b(?:create|edit|delete)\b/g)?.at(-1) ?? verb;
      return [];
    }
    return verb === wanted ? [piece.slice(1, -1)] : [];
  });
}

// Every `## SNN - ` Card of a phase file. Lines end at a line feed only.
export function parseCards(phaseText) {
  const lines = phaseText.split('\n').map((line) => line.replace(/\r$/, ''));
  const heads = lines.flatMap((line, index) => (line.startsWith('## ') ? [index] : []));
  return heads.flatMap((start, i) => {
    const id = /^## (S\d{2,}) - /.exec(lines[start])?.[1];
    return id === undefined ? [] : [parseCard(lines.slice(start + 1, heads[i + 1] ?? lines.length), id)];
  });
}

// The paths of every `- Oracle:` line of a plan: the backticked values, else the comma-split text.
export function oracleEntries(planText) {
  return planText
    .split('\n')
    .filter((line) => line.startsWith('- Oracle:'))
    .flatMap((line) => {
      const text = line.slice('- Oracle:'.length);
      const ticked = codeSpans(text);
      return ticked.length > 0 ? ticked : text.split(',');
    })
    .map((value) => value.trim())
    .filter((value) => value !== '');
}

const bare = (path) => path.replace(/^\.\//, '').replace(/\/+$/, '');

const under = (path, roots) =>
  roots.some((root) => bare(path) === bare(root) || bare(path).startsWith(`${bare(root)}/`));

// The paths the Card's own IDs run in.
function targets(card) {
  const tests = card.tests.filter(isTestFile);
  return tests.length > 0 ? tests : card.tests.filter((path) => !path.endsWith('/'));
}

// A `fix` Card's `Restores` entries, in order: `{ id }`, `{ id, path }` for `<ID> in <path>`, or `{ path }`.
// Odd pieces are code spans; everything else that is not an ID is prose.
export function restoreEntries(text) {
  const pieces = text.split(/(`[^`]*`)/);
  const span = (index) => pieces[index].slice(1, -1);
  const entries = [];
  const bound = new Set();
  pieces.forEach((piece, index) => {
    if (index % 2 === 1) {
      if (!bound.has(index) && isTestFile(span(index))) entries.push({ path: span(index) });
      return;
    }
    for (const match of piece.matchAll(ID)) {
      const last = index + 1 === pieces.length;
      const binds = !last && piece.slice(match.index + match[0].length) === ' in ' && isTestFile(span(index + 1));
      if (binds) bound.add(index + 1);
      entries.push(binds ? { id: match[0], path: span(index + 1) } : { id: match[0] });
    }
  });
  return entries;
}

// Lines in order of first appearance. `{ ids, paths }` selects IDs, and IDs with the same paths share a line;
// `{ paths }` runs a file whole.
function collector() {
  const lines = new Map();
  return {
    add(paths, id) {
      if (paths.length === 0) return;
      const key = JSON.stringify([typeof id, paths]);
      if (!lines.has(key)) lines.set(key, { ids: [], paths });
      const { ids } = lines.get(key);
      if (id !== undefined && !ids.includes(id)) ids.push(id);
    },
    lines: () => [...lines.values()],
  };
}

const isMutationFix = (card) => card.kind === 'fix' && card.restores.startsWith('mutation');

// The stop text for a Card that has no `own` output by its kind, else null.
export function kindStop(card) {
  if (card.kind === 'setup') return `${card.id} is a setup Card; name each suite file in its Done when by hand`;
  if (isMutationFix(card)) return `${card.id} is a mutation fix Card; mutation-round.mjs writes its Done when`;
  return null;
}

const isReviewFix = (card) => card.kind === 'fix' && card.restores.startsWith('review');

// A `fix` Card that restores old lint errors: its `Suites` run whole, or its `Files` are checked by a diff.
export const isCleanupFix = (card) => card.kind === 'fix' && card.restores.startsWith('cleanup');

// The regression Cards a Card depends on.
const regressions = (card, cards) =>
  cards.filter((other) => card.depends.includes(other.id) && other.scope === 'regression');

// What runs before Dispatch: `{ stop }`, or `{ word, from }` where `from` is `own` (the Card's own tests),
// `doneWhen` (its `Done when` commands), or `none`.
export function preDispatch(card, cards) {
  if (card.kind === 'test-fix') return { stop: `${card.id} is a test-fix Card; Fixture Repair runs it` };
  if (isMutationFix(card) || (isReviewFix(card) && regressions(card, cards).length > 0)) {
    return { word: 'none', from: 'none' };
  }
  if (card.kind === 'setup' || isReviewFix(card)) return { word: 'runs', from: 'doneWhen' };
  if (isCleanupFix(card)) return { word: 'passes', from: 'own' };
  return { word: card.kind === 'verify' ? 'passes' : 'fails', from: 'own' };
}

const unquoted = (word) => bare(word.replace(/^'(.*)'$/, '$1').replaceAll('"', ''));

const namesTestFile = (word) => !unquoted(word).startsWith('-') && isTestFile(unquoted(word));

// `segment` without the `dropped` paths, or null when that leaves no test file after its runner prefix: the runner
// would then discover its whole default suite.
function withoutPaths(segment, dropped) {
  const kept = segment.filter((word) => !dropped.has(unquoted(word)));
  if (kept.length === segment.length) return segment.join(' ');
  const prefix = prefixOf(scan(kept.join(' ')));
  return kept.slice(prefix.length).some(namesTestFile) ? kept.join(' ') : null;
}

// The commands without the test files the Card creates, which do not exist before Dispatch.
export function dropCreated(commands, card) {
  // A command names a file either as written or, for the Node test runner, as its literal pattern.
  const dropped = new Set(card.created.filter(isTestFile).map(bare).flatMap((path) => [path, literalPattern(path)]));
  return commands.flatMap((command) => {
    const segments = [[]];
    for (const { raw: word } of scan(command)) {
      if (word === '&&') segments.push([]);
      else segments.at(-1).push(word);
    }
    if (!segments.flat().some((word) => dropped.has(unquoted(word)))) return [command];
    const left = segments.map((segment) => withoutPaths(segment, dropped)).filter((segment) => segment !== null);
    return left.length > 0 ? [left.join(' && ')] : [];
  });
}

// Returns `{ stop }`, `{ diff: paths }`, or `{ lines }` for a Card. `cards` are the Cards of its phase file,
// `planCards` those of every phase file of the plan, `oracles` the Oracle paths of every plan. `suites: false`
// leaves out the test files of `Files`.
export function ownTests(card, { cards, planCards, oracles }, { suites = true } = {}) {
  const stop = kindStop(card);
  if (stop !== null) return { stop };
  if (isCleanupFix(card)) {
    return card.suites.length > 0 ? { lines: [{ ids: [], paths: card.suites }] } : { diff: card.files };
  }
  const found = collector();
  const review = isReviewFix(card);
  if (card.kind === 'build' || card.kind === 'verify') {
    for (const id of card.scenarios) found.add(targets(card), id);
  } else if (card.kind === 'test-fix') {
    const ids = card.scope === 'regression' ? card.adds : idsIn(card.restores);
    for (const id of ids) found.add(targets(card), id);
  } else if (review) {
    for (const other of regressions(card, cards)) {
      for (const id of other.adds) found.add(targets(other), id);
    }
  } else if (card.kind === 'fix') {
    for (const { id, path } of restoreEntries(card.restores)) {
      if (path !== undefined) {
        found.add([path], id);
        continue;
      }
      const owner = planCards.find((other) => other.scenarios.includes(id) || other.adds.includes(id));
      if (owner === undefined) return { stop: `no Card owns ${id}; write it as ${id} in its backticked test path` };
      found.add(targets(owner), id);
    }
  }
  const lines = found.lines();
  if (suites && (card.kind === 'build' || card.kind === 'fix')) {
    const paths = card.files.filter((path) => isTestFile(path) && !under(path, oracles));
    if (paths.length > 0) lines.push({ ids: [], paths });
  }
  if (lines.length > 0) return { lines };
  if (review && card.files.length > 0) return { diff: card.files };
  return { stop: `${card.id} has no own test` };
}
