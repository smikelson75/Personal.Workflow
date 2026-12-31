// Answers which Product owns a file, from the Product Map and the Oracle lines of the Plans, and proposes and writes
// the changes of the map (R212). Run it at the repository root.
// Exit 0: done. Exit 2: usage on stderr, or for `owner` a map that is not valid. Exit 3: stop line, or for `owner` no
// map.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { listExistingSpecs } from '../../behavior-spec/scripts/placement.mjs';
import { foldPath } from '../../pull-work/scripts/gate-core.mjs';
import { fromRoot } from '../../pull-work/scripts/lint-paths-core.mjs';
import { ignoresCase } from '../../pull-work/scripts/lint-paths.mjs';
import { oracleEntries, parseCards } from '../../pull-work/scripts/own-tests-core.mjs';
import { isWorkflowSource } from '../../pull-work/scripts/workflow-source.mjs';
import { plannedCards } from './card-review-core.mjs';
import {
  covers,
  draftMap,
  entriesOf,
  expandFiles,
  formatMap,
  lists,
  mapChanges,
  noOwnerLines,
  ownersOf,
  parseMap,
  validEntries,
} from './product-map-core.mjs';

const MAP_PATH = '.workflow/product-map.json';
const PLANS = '.workflow/plans';
const USAGE = [
  'usage: node product-map.mjs owner <path>...',
  '       node product-map.mjs propose <slug> <PNN> [<add|remove|keep> <slug> <path>]...',
  '       node product-map.mjs apply <slug> <PNN>',
].join('\n');
const SLUG = /^[a-z0-9][a-z0-9-]*$/;
const PHASE = /^P\d{2,}$/;
const CHANGES = ['add', 'remove', 'keep'];
const LINE = '- **Product Map:**';
const NOT_USED = 'Product Map: not used (1 Product)';

// A reason to stop `propose` or `apply` with exit 3.
class Stop extends Error {}

// The `Oracle` paths of every Plan.
function readOracles() {
  if (!existsSync(PLANS)) return [];
  return readdirSync(PLANS, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(`${PLANS}/${entry.name}/plan.md`))
    .map((entry) => ({
      slug: entry.name,
      paths: oracleEntries(readFileSync(`${PLANS}/${entry.name}/plan.md`, 'utf8')),
    }));
}

// The map and what it is checked against: `map` when it is valid, `detail` when it is not, `missing` without a file.
export function readMap() {
  const context = { slugs: listExistingSpecs(), oracles: readOracles(), ignoreCase: ignoresCase(process.cwd()) };
  if (!existsSync(MAP_PATH)) return { text: null, ...context, missing: true };
  const text = readFileSync(MAP_PATH, 'utf8');
  return { text, ...context, ...parseMap(text, context) };
}

function owner(paths) {
  const read = readMap();
  if (read.missing) {
    console.log('No Product Map');
    return 3;
  }
  if (read.detail !== undefined) {
    console.log(`Product Map not valid - ${read.detail}`);
    return 2;
  }
  for (const path of paths) console.log(`${path}: ${ownersOf(path, read).join(', ') || 'no owner'}`);
  return 0;
}

const readText = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : '');
const mapText = () => (existsSync(MAP_PATH) ? readFileSync(MAP_PATH, 'utf8').replaceAll('\r\n', '\n') : null);
const phasePath = (slug, phase) => `${PLANS}/${slug}/phase-${phase.slice(1)}.md`;

function git(...args) {
  const res = spawnSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (res.status !== 0) throw new Stop(`git ${args[0]} failed`);
  return res.stdout;
}

const trackedFiles = () => git('ls-files', '-z').split('\0').filter(Boolean);
const proposalPath = (slug, phase) =>
  resolve(git('rev-parse', '--git-path', `workflow-core/product-map/${slug}-${phase}.json`).trim());

function readProposal(slug, phase) {
  try {
    return JSON.parse(readFileSync(proposalPath(slug, phase), 'utf8'));
  } catch {
    return null;
  }
}

// The IDs of the `completed` rows of the Phase's slice table.
function completedIds(planText, phase) {
  const lines = planText.split('\n').map((line) => line.trim());
  const table = lines.slice(lines.indexOf(`## ${phase} slices`) + 1);
  const end = table.findIndex((line) => line.startsWith('## '));
  return (end === -1 ? table : table.slice(0, end))
    .map((line) => /^\|\s*(S\d+)\s*\|.*\|\s*completed\s*\|$/.exec(line)?.[1])
    .filter(Boolean);
}

// The `presented` Cards, which are the `planned` ones of the slice table, and the `open` Cards of the phase file, which
// are not `completed`.
function phaseCards(slug, phase, phaseText) {
  const planText = readText(`${PLANS}/${slug}/plan.md`);
  const planned = plannedCards(planText, phase);
  if (planned === null) throw new Stop(`no ${phase} slices in ${PLANS}/${slug}/plan.md`);
  const all = parseCards(phaseText);
  const presented = planned.map((id) => {
    const card = all.find((other) => other.id === id);
    if (card === undefined) throw new Stop(`no Card ${id} in ${phasePath(slug, phase)}`);
    return card;
  });
  const done = completedIds(planText, phase);
  return { presented, open: all.filter((card) => !done.includes(card.id)) };
}

// Each Card as `{ id, files }`, with each glob as the tracked files that it matches.
function namedFiles(cards, ignoreCase) {
  const tracked = trackedFiles();
  return cards.map(({ id, files }) => ({ id, files: expandFiles(files.map(fromRoot), tracked, ignoreCase) }));
}

// In a Workflow source, a `.github/` path that is not tracked names the file under `core/`.
function sourcePaths(paths, tracked, ignoreCase) {
  const keys = new Set(tracked.map((path) => foldPath(path, ignoreCase)));
  const workflowSource = isWorkflowSource();
  return paths.map(fromRoot).map((path) => {
    if (!workflowSource || !path.startsWith('.github/') || keys.has(foldPath(path, ignoreCase))) return path;
    if (/[*?]/.test(path) && expandFiles([path], tracked, ignoreCase).length > 0) return path;
    return `core/${path.slice('.github/'.length)}`;
  });
}

// The Cards of every phase file of every Plan, without the presented ones.
function draftCards({ slug, phase, presented }, tracked, ignoreCase) {
  if (!existsSync(PLANS)) return [];
  const held = new Set(presented.map((card) => card.id));
  const current = `phase-${phase.slice(1)}.md`;
  const plans = readdirSync(PLANS, { withFileTypes: true }).filter((entry) => entry.isDirectory());
  return plans.flatMap(({ name }) =>
    readdirSync(`${PLANS}/${name}`)
      .filter((file) => /^phase-\d+\.md$/.test(file))
      .flatMap((file) =>
        parseCards(readFileSync(`${PLANS}/${name}/${file}`, 'utf8'))
          .filter((card) => !(name === slug && file === current && held.has(card.id)))
          .map((card) => ({
            slug: name,
            kind: card.kind,
            files: sourcePaths(card.files, tracked, ignoreCase),
            created: sourcePaths(card.created, tracked, ignoreCase),
            deleted: sourcePaths(card.deleted, tracked, ignoreCase),
          })),
      ),
  );
}

// The map that the changes start from, and whether the change is `created`: the valid map of the file, else its valid
// entries, else a draft.
function baseMap(read, target) {
  if (read.map !== undefined) return { base: read.map, created: false };
  const valid = read.text === null ? null : validEntries(read.text, read);
  if (valid !== null) return { base: valid, created: true };
  const tracked = trackedFiles();
  const cards = draftCards(target, tracked, read.ignoreCase);
  return { base: draftMap({ ...read, cards, tracked }), created: true };
}

function onDisk(path) {
  try {
    const stats = statSync(path);
    return !path.endsWith('/') || stats.isDirectory();
  } catch {
    return false;
  }
}

// True when a Card that is not `completed` creates `path` or a file below it.
function isCreated(path, open, ignoreCase) {
  const folder = `${path.replace(/\/+$/, '')}/`;
  return open.some((card) =>
    card.created.map(fromRoot).some((made) => covers(path, made, ignoreCase) || covers(folder, made, ignoreCase)),
  );
}

// `map` without the entry of `change`.
function without(map, { slug, path }, ignoreCase) {
  const key = foldPath(path, ignoreCase);
  return { ...map, [slug]: map[slug].filter((entry) => foldPath(entry, ignoreCase) !== key) };
}

// `map` with the entry of an `add`, which must be new and name a path that is or will be there.
function withAdded(map, change, { open, ignoreCase }) {
  const { slug, path } = change;
  if (lists(map, change, ignoreCase)) throw new Stop(`${slug} ${path} is already listed`);
  if (!onDisk(path) && !isCreated(path, open, ignoreCase)) {
    throw new Stop(`${path} is not on disk and no Card creates it`);
  }
  return { ...map, [slug]: [...(Object.hasOwn(map, slug) ? map[slug] : []), path] };
}

// `base` after the asked changes, then without each entry whose path is gone and that nothing keeps.
function changedMap(base, changes, context) {
  const { open, ignoreCase } = context;
  let map = base;
  const kept = {};
  for (const change of changes) {
    const { verb, slug, path } = change;
    if (verb === 'add') {
      map = withAdded(map, change, context);
      continue;
    }
    if (!lists(map, change, ignoreCase)) throw new Stop(`${slug} ${path} is not listed`);
    if (verb === 'keep') (kept[slug] ??= []).push(path);
    else map = without(map, change, ignoreCase);
  }
  return entriesOf(map)
    .filter(({ path }) => !onDisk(path) && !isCreated(path, open, ignoreCase))
    .filter((entry) => !lists(kept, entry, ignoreCase))
    .reduce((left, entry) => without(left, entry, ignoreCase), map);
}

function createdLines(products, slugs) {
  return [
    ...entriesOf(products).map(({ slug, path }) => `Entry: ${slug} ${path}`),
    ...slugs.filter((slug) => !(products[slug]?.length > 0)).map((slug) => `Product without paths: ${slug}`),
  ];
}

function propose(slug, phase, changes) {
  const read = readMap();
  if (read.slugs.length < 2) return [NOT_USED];
  const cards = phaseCards(slug, phase, readText(phasePath(slug, phase)));
  const { base, created } = baseMap(read, { slug, phase, presented: cards.presented });
  const products = changedMap(base, changes, { open: cards.open, ignoreCase: read.ignoreCase });
  const checked = parseMap(formatMap(products), read);
  if (checked.detail !== undefined) throw new Stop(checked.detail);
  const change = created ? 'created' : mapChanges(read.map, products, read.ignoreCase).join('; ') || 'none';
  const files = namedFiles(cards.presented, read.ignoreCase);
  const header = [`${LINE} ${change}`, ...noOwnerLines(files, { ...read, map: products })];
  const file = proposalPath(slug, phase);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify({ base: mapText(), products, header })}\n`);
  return [
    ...(read.detail === undefined ? [] : [`Product Map not valid - ${read.detail}`]),
    ...header,
    ...(created ? createdLines(products, read.slugs) : []),
  ];
}

// The `Product Map` line of a phase header and its sub-bullets; [] without the line.
function headerBlock(phaseText) {
  const lines = phaseText.split('\n').map((line) => line.trimEnd());
  const end = lines.findIndex((line) => line.startsWith('## '));
  const header = end === -1 ? lines : lines.slice(0, end);
  const at = header.findIndex((line) => line.startsWith(LINE));
  if (at === -1) return [];
  const rest = header.slice(at + 1);
  const next = rest.findIndex((line) => !line.startsWith('  - '));
  return [header[at], ...(next === -1 ? rest : rest.slice(0, next))];
}

function apply(slug, phase) {
  if (listExistingSpecs().length < 2) return [NOT_USED];
  const proposal = readProposal(slug, phase);
  if (proposal === null) throw new Stop(`no proposal; run product-map.mjs propose ${slug} ${phase}`);
  if (proposal.base !== mapText()) throw new Stop('the map file changed after propose');
  const [line] = proposal.header;
  if (headerBlock(readText(phasePath(slug, phase)))[0] !== line) {
    throw new Stop(`the phase header does not show "${line}"`);
  }
  const changes = line.slice(LINE.length).trim();
  if (changes === 'none') return ['Product Map: none'];
  writeFileSync(MAP_PATH, formatMap(proposal.products));
  return [`Product Map written: ${changes}`];
}

// The `Product Map:` problems of the phase header, for `card-review.mjs ready`; none with `setup`.
export function headerProblems(slug, phase, { phaseText, setup }) {
  if (setup) return [];
  const shown = headerBlock(phaseText);
  if (listExistingSpecs().length < 2) {
    return shown.length > 0 ? ['Product Map: remove the line, this repository has one Product'] : [];
  }
  const rerun = [`Product Map: run product-map.mjs propose ${slug} ${phase}`];
  const proposal = readProposal(slug, phase);
  if (proposal === null || proposal.base !== mapText()) return rerun;
  const read = readMap();
  const files = namedFiles(phaseCards(slug, phase, phaseText).presented, read.ignoreCase);
  const [line, ...subs] = proposal.header;
  if (noOwnerLines(files, { ...read, map: proposal.products }).join('\n') !== subs.join('\n')) return rerun;
  const missing = [...(shown[0] === line ? [] : [line]), ...subs.filter((sub) => !shown.includes(sub))];
  // A sub-bullet too many leaves nothing missing, so the first line stands for the block.
  const wanted = missing.length === 0 && shown.length > proposal.header.length ? [line] : missing;
  return wanted.map((text) => `Product Map: header must be "${text}"`);
}

// The `add`, `remove`, and `keep` triples of `propose`, or null when the arguments are not such triples.
function parseChanges(args) {
  if (args.length % 3 !== 0) return null;
  const changes = [];
  for (let i = 0; i < args.length; i += 3) {
    const [verb, slug, path] = args.slice(i, i + 3);
    if (!CHANGES.includes(verb)) return null;
    changes.push({ verb, slug, path });
  }
  return changes;
}

// The run of `propose` or `apply` that the arguments ask for, or null for wrong usage.
function mapRun(verb, [slug, phase, ...rest]) {
  if (!SLUG.test(slug ?? '') || !PHASE.test(phase ?? '')) return null;
  if (verb === 'apply') return rest.length === 0 ? () => apply(slug, phase) : null;
  const changes = verb === 'propose' ? parseChanges(rest) : null;
  return changes === null ? null : () => propose(slug, phase, changes);
}

function main([verb, ...args]) {
  if (verb === 'owner' && args.length > 0) return owner(args);
  const run = mapRun(verb, args);
  if (run === null) {
    console.error(USAGE);
    return 2;
  }
  try {
    for (const line of run()) console.log(line);
    return 0;
  } catch (error) {
    if (!(error instanceof Stop)) throw error;
    console.log(`Product Map stopped: ${error.message}`);
    return 3;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
