// Pure rules of .workflow/product-map.json (R212): parse and validate the map, format it, name the owners of a path,
// draft a first map, and compare two maps. No file or git access.
import { foldPath, globRegex } from '../../pull-work/scripts/gate-core.mjs';

const ABSOLUTE = /^(?:\/|[A-Za-z]:)/;
const GLOB = /[*?]/;

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
function byText(a, b) {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}
const quoted = (value) => JSON.stringify(value);

// True when `entry` covers the file `path`: an entry that ends in `/` covers every file under it, any other one file.
export function covers(entry, path, ignoreCase) {
  const base = foldPath(entry, ignoreCase);
  const target = foldPath(path, ignoreCase);
  return base.endsWith('/') ? target.startsWith(base) : target === base;
}

// An `Oracle` path is a file or a folder, written with or without a trailing slash.
function inOracle(oraclePath, path, ignoreCase) {
  const bare = oraclePath.replace(/^\.\//, '').replace(/\/+$/, '');
  return covers(bare, path, ignoreCase) || covers(`${bare}/`, path, ignoreCase);
}

const holds = (oracle, path, ignoreCase) => oracle.paths.some((entry) => inOracle(entry, path, ignoreCase));

// What is wrong with the form of `entry`, or null.
function formFault(entry) {
  if (typeof entry !== 'string' || entry === '') return 'is not a non-empty text';
  if (entry.includes('\\')) return 'holds a backslash';
  if (ABSOLUTE.test(entry)) return 'is absolute';
  const segments = entry.replace(/\/$/, '').split('/');
  if (segments.some((segment) => segment === '' || segment === '.' || segment === '..')) {
    return 'holds an empty, ".", or ".." segment';
  }
  return GLOB.test(entry) ? 'is a glob' : null;
}

function entryFault(entry, { oracles, ignoreCase }) {
  const fault = formFault(entry);
  if (fault !== null) return fault;
  if (foldPath(entry, ignoreCase).startsWith('.workflow/')) return 'is inside .workflow/';
  const bare = entry.replace(/\/$/, '');
  const oracle = oracles.find((plan) => holds(plan, bare, ignoreCase));
  return oracle === undefined ? null : `is inside the Oracle of the Plan ${quoted(oracle.slug)}`;
}

function slugDetail(slug, paths, context) {
  if (!context.slugs.includes(slug)) return `${quoted(slug)} has no spec`;
  if (!Array.isArray(paths)) return `the value of ${quoted(slug)} is not an array`;
  for (const entry of paths) {
    const fault = entryFault(entry, context);
    if (fault !== null) return `${quoted(slug)} entry ${quoted(entry)} ${fault}`;
  }
  return null;
}

// The text of a map as `{ map }`, or `{ detail }` for its first fault. `slugs` are the Products with a spec.
export function parseMap(text, context) {
  let root;
  try {
    root = JSON.parse(text);
  } catch {
    return { detail: 'not valid JSON' };
  }
  if (!isObject(root)) return { detail: 'not a JSON object' };
  const unknown = Object.keys(root).find((key) => key !== 'products');
  if (unknown !== undefined) return { detail: `unknown key ${quoted(unknown)}` };
  if (!isObject(root.products)) return { detail: '"products" is missing or not an object' };
  for (const [slug, paths] of Object.entries(root.products)) {
    const detail = slugDetail(slug, paths, context);
    if (detail !== null) return { detail };
  }
  return { map: root.products };
}

// The slugs that own `path`, in code-unit order. An `Oracle` decides before the map; in the map the longest covering
// path decides.
export function ownersOf(path, { map, oracles, ignoreCase }) {
  const target = path.replaceAll('\\', '/').replace(/^(?:\.\/+)+/, '');
  const planned = oracles.filter((plan) => holds(plan, target, ignoreCase)).map((plan) => plan.slug);
  if (planned.length > 0) return [...new Set(planned)].sort(byText);
  const found = Object.entries(map).flatMap(([slug, entries]) =>
    entries.filter((entry) => covers(entry, target, ignoreCase)).map((entry) => ({ slug, length: entry.length })),
  );
  const longest = Math.max(0, ...found.map((match) => match.length));
  return [...new Set(found.filter((match) => match.length === longest).map((match) => match.slug))].sort(byText);
}

// The file text of a map.
export function formatMap(map) {
  const products = Object.fromEntries(
    Object.keys(map)
      .sort(byText)
      .map((slug) => [slug, [...map[slug]].sort(byText)]),
  );
  return `${JSON.stringify({ products }, null, 2)}\n`;
}

// The entries of a map that is not valid that have no fault, per slug with a spec; null when there is none.
export function validEntries(text, context) {
  let root;
  try {
    root = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(root) || !isObject(root.products)) return null;
  const kept = Object.entries(root.products)
    .filter(([slug, paths]) => context.slugs.includes(slug) && Array.isArray(paths))
    .map(([slug, paths]) => [slug, paths.filter((entry) => entryFault(entry, context) === null)])
    .filter(([, paths]) => paths.length > 0);
  return kept.length > 0 ? Object.fromEntries(kept) : null;
}

// `paths` with each entry that holds `*` or `?` replaced by the tracked files it matches.
export function expandFiles(paths, tracked, ignoreCase) {
  return paths.flatMap((path) => {
    if (!GLOB.test(path)) return [path];
    const pattern = globRegex(foldPath(path, ignoreCase));
    return tracked.filter((file) => pattern.test(foldPath(file, ignoreCase)));
  });
}

const DRAFT_KINDS = ['build', 'setup', 'fix'];

// The slugs that the Cards give a path: those that create it, else those that edit it.
function cardOwners({ cards, tracked, slugs, ignoreCase }) {
  const created = new Map();
  const edited = new Map();
  const note = (into, path, slug) => {
    const key = foldPath(path, ignoreCase);
    into.set(key, (into.get(key) ?? new Set()).add(slug));
  };
  for (const card of cards.filter((c) => DRAFT_KINDS.includes(c.kind) && slugs.includes(c.slug))) {
    const made = expandFiles(card.created, tracked, ignoreCase);
    const gone = new Set([...made, ...card.deleted].map((path) => foldPath(path, ignoreCase)));
    for (const path of made) note(created, path, card.slug);
    for (const path of expandFiles(card.files, tracked, ignoreCase)) {
      if (!gone.has(foldPath(path, ignoreCase))) note(edited, path, card.slug);
    }
  }
  return (path) => {
    const key = foldPath(path, ignoreCase);
    return [...(created.get(key) ?? edited.get(key) ?? [])].sort(byText);
  };
}

// The folders above `path`, the highest first; the repository root is none of them.
function foldersOf(path) {
  const parts = path.split('/').slice(0, -1);
  return parts.map((_, i) => `${parts.slice(0, i + 1).join('/')}/`);
}

// The folded folders that hold 2 or more of `files`, all with the same owners.
function sharedFolders(files, ignoreCase) {
  const folders = new Map();
  for (const { path, owners } of files) {
    for (const folder of foldersOf(path)) {
      const key = foldPath(folder, ignoreCase);
      const held = folders.get(key) ?? { count: 0, owners: new Set() };
      held.count += 1;
      held.owners.add(JSON.stringify(owners));
      folders.set(key, held);
    }
  }
  return new Set([...folders].filter(([, held]) => held.count > 1 && held.owners.size === 1).map(([key]) => key));
}

// A first map from the files that the Cards name. `cards` are `{ slug, kind, files, created, deleted }`.
export function draftMap({ cards, tracked, oracles, slugs, ignoreCase }) {
  const ownersFor = cardOwners({ cards, tracked, slugs, ignoreCase });
  const files = tracked
    .filter((path) => formFault(path) === null && !foldPath(path, ignoreCase).startsWith('.workflow/'))
    .filter((path) => !oracles.some((plan) => holds(plan, path, ignoreCase)))
    .map((path) => ({ path, owners: ownersFor(path) }));
  const shared = sharedFolders(files, ignoreCase);
  const map = new Map();
  for (const { path, owners } of files) {
    const entry = foldersOf(path).find((folder) => shared.has(foldPath(folder, ignoreCase))) ?? path;
    for (const slug of owners) {
      const entries = map.get(slug) ?? new Map();
      const key = foldPath(entry, ignoreCase);
      if (!entries.has(key)) entries.set(key, entry);
      map.set(slug, entries);
    }
  }
  return Object.fromEntries([...map].map(([slug, entries]) => [slug, [...entries.values()]]));
}

// The entries of `map` as `{ slug, path }`, in the order of `formatMap`.
export function entriesOf(map) {
  return Object.keys(map)
    .sort(byText)
    .flatMap((slug) => [...map[slug]].sort(byText).map((path) => ({ slug, path })));
}

// True when `map` lists `path` for `slug`.
export function lists(map, { slug, path }, ignoreCase) {
  const key = foldPath(path, ignoreCase);
  return Object.hasOwn(map, slug) && map[slug].some((entry) => foldPath(entry, ignoreCase) === key);
}

// The net changes from `before` to `after`: `add <slug> <path>` texts, then `remove <slug> <path>` texts.
export function mapChanges(before, after, ignoreCase) {
  const only = (from, other, verb) =>
    entriesOf(from)
      .filter((entry) => !lists(other, entry, ignoreCase))
      .map((entry) => `${verb} ${entry.slug} ${entry.path}`);
  return [...new Set([...only(after, before, 'add'), ...only(before, after, 'remove')])];
}

// One header sub-bullet per file of `cards` (`{ id, files }`) with no owner, under the first Card that names it.
export function noOwnerLines(cards, context) {
  const seen = new Set();
  const out = [];
  for (const { id, files } of cards) {
    for (const path of files) {
      const key = foldPath(path, context.ignoreCase);
      if (seen.has(key)) continue;
      seen.add(key);
      if (ownersOf(path, context).length === 0) out.push(`  - No owner: ${path} - ${id}`);
    }
  }
  return out;
}
