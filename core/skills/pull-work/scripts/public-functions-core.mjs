// Which public names of a module only tests use, or nothing uses, and which names a unit suite uses that its Card
// does not list.
import { posix } from 'node:path';
import { foldPath, globRegex } from './gate-core.mjs';

export const UNLISTED = 'Unlisted function';

// The changed paths that a Card names, each as the changed path spells it. `files` lists every path of the Cards,
// `deleted` the paths they delete, and `changed` the paths the branch changed without deleting them. A path matches a
// file entry or a glob entry with folded case under `ignoreCase`; a deleted path matches nothing.
export function changedNamed({ files, deleted, changed, ignoreCase }) {
  const key = (path) => foldPath(posix.normalize(path), ignoreCase);
  const gone = new Set(deleted.map(key));
  const named = files.filter((entry) => !gone.has(key(entry)));
  const matches = (entry, path) => {
    if (!/[*?]/.test(entry)) return key(entry) === key(path);
    return globRegex(key(entry)).test(key(path));
  };
  return changed.filter((path) => !gone.has(key(path)) && named.some((entry) => matches(entry, path)));
}

// The repo-relative path a specifier names from the file `from`, or null.
function resolveSpecifier(from, specifier) {
  if (!/^\.\.?\//.test(specifier) || specifier.includes('\\')) return null;
  const encoded = specifier.split(/[?#]/, 1)[0];
  // Node refuses a percent-encoded path separator.
  if (/%(?:2f|5c)/i.test(encoded)) return null;
  let decoded;
  try {
    decoded = decodeURIComponent(encoded);
  } catch {
    return null;
  }
  const path = posix.join(posix.dirname(from), decoded);
  return path === '..' || path.startsWith('../') ? null : path;
}

// The names `file` offers: its own, then those of each `export * from` target, each file once. A star passes no
// `default` on.
function offeredNames(file, context, seen) {
  const names = [...file.module.exports];
  for (const specifier of file.module.stars) {
    const key = context.keyOf(file.path, specifier);
    const target = context.files.get(key);
    if (target === undefined || seen.has(key)) continue;
    seen.add(key);
    names.push(...offeredNames(target, context, seen).filter((name) => name !== 'default'));
  }
  return names;
}

// The names that `file` uses of the module at `target`, or null for all of them. A test file that binds the whole
// module to a name uses the members it reads of that name.
function usedNames(file, target, context) {
  const names = (entry) => context.keyOf(file.path, entry.specifier) === target;
  const uses = file.module.uses.filter(names);
  const whole = uses.filter((use) => use.name === null).length;
  const spaces = file.module.namespaces.filter(names);
  const named = uses.filter((use) => use.name !== null).map((use) => use.name);
  if (whole === 0) return named;
  const allUsed = file.kind === 'production' || whole > spaces.length || spaces.some((space) => space.escapes);
  return allUsed ? null : [...named, ...spaces.flatMap((space) => space.members.map((member) => member.name))];
}

// Which names of the module at `target` the files of one kind use.
function usedBy(kind, target, context) {
  const users = [...context.files]
    .filter(([key, file]) => key !== target && file.kind === kind)
    .map(([, file]) => usedNames(file, target, context));
  if (users.includes(null)) return () => true;
  const names = new Set(users.flat());
  return (name) => names.has(name);
}

// The files by their keys, and the key of the file that a specifier names.
function contextOf(files, ignoreCase) {
  const key = (name) => foldPath(name, ignoreCase);
  return {
    files: new Map(files.map((file) => [key(file.path), file])),
    keyOf: (from, specifier) => {
      const found = resolveSpecifier(from, specifier);
      return found === null ? null : key(found);
    },
  };
}

// The paths of the files that use the name `name` of the module at `path`, in the order of `files`, which is as
// `moduleHits` takes it. A file that uses the whole module uses every name.
export function usersOf({ path, name, files, ignoreCase }) {
  const context = contextOf(files, ignoreCase);
  const target = foldPath(path, ignoreCase);
  return [...context.files]
    .filter(([key, file]) => key !== target && (usedNames(file, target, context)?.includes(name) ?? true))
    .map(([, file]) => file.path);
}

// The public names of the module at `path` that production does not use, in file order, as `{ name, hit }` with `hit`
// `tests` or `unused`. `files` lists `{ path, kind, module }`, the module itself among them, with `kind` `production`
// or `test` and `module` as `readModule` returns it.
export function moduleHits({ path, files, ignoreCase }) {
  const context = contextOf(files, ignoreCase);
  const target = foldPath(path, ignoreCase);
  const own = context.files.get(target);
  if (own === undefined) return [];
  const inProduction = usedBy('production', target, context);
  const inTests = usedBy('test', target, context);
  return [...new Set(offeredNames(own, context, new Set([target])))]
    .filter((name) => !inProduction(name))
    .map((name) => ({ name, hit: inTests(name) ? 'tests' : 'unused' }));
}

const FIELD = /^- \*\*Public functions:\*\*\s*$/;
const ENTRY = '  - ';
const NAME = /^[A-Za-z_$][\w$]*/;

// `{ path, name }` of each `<path>: <name>...` sub-bullet directly below `- **Public functions:**`, without backticks
// around the whole entry. A line that does not fit lists nothing.
export function readPublicFunctions(sectionText) {
  const lines = sectionText.split(/\r?\n/);
  const start = lines.findIndex((line) => FIELD.test(line));
  if (start === -1) return [];
  const listed = [];
  for (const line of lines.slice(start + 1)) {
    if (!line.startsWith(ENTRY)) break;
    const entry = line
      .slice(ENTRY.length)
      .trim()
      .replace(/^`(.*)`$/, '$1');
    const colon = entry.indexOf(': ');
    const name = NAME.exec(entry.slice(colon + 2))?.[0];
    if (colon > 0 && name !== undefined) listed.push({ path: entry.slice(0, colon), name });
  }
  return listed;
}

// What a suite takes from the modules that count: `named` as `{ target, name, line }`, and `whole`, the paths of the
// modules it also uses as a whole.
function takenBy({ path, module }, counts) {
  const targetOf = (specifier) => {
    const target = resolveSpecifier(path, specifier);
    return target !== null && counts(target) ? target : null;
  };
  const members = module.namespaces.flatMap((space) =>
    space.members.map((member) => ({ specifier: space.specifier, ...member })),
  );
  const named = [...module.uses.filter((use) => use.name !== null), ...members]
    .map(({ specifier, name, line }) => ({ target: targetOf(specifier), name, line }))
    .filter(({ target }) => target !== null);
  const wholeUses = module.uses.filter((use) => use.name === null);
  const isWhole = (specifier) => {
    const spaces = module.namespaces.filter((space) => space.specifier === specifier);
    const unbound = wholeUses.filter((use) => use.specifier === specifier).length > spaces.length;
    return unbound || spaces.some((space) => space.escapes);
  };
  const whole = wholeUses
    .filter((use) => isWhole(use.specifier))
    .map((use) => targetOf(use.specifier))
    .filter((target) => target !== null);
  return { named, whole };
}

const compare = (a, b) => Number(a > b) - Number(a < b);

// The names of one suite that its Card does not list, each with the line of its first use, in line and name order.
function unlistedNames(named, listed, key) {
  const known = new Set(listed.map((entry) => JSON.stringify([key(entry.path), entry.name])));
  const first = new Map();
  for (const { target, name, line } of named) {
    if (known.has(JSON.stringify([key(target), name]))) continue;
    first.set(name, Math.min(line, first.get(name) ?? line));
  }
  return [...first].map(([name, line]) => ({ name, line })).sort((a, b) => a.line - b.line || compare(a.name, b.name));
}

// The lines of the unit suites, in path order. `suites` lists `{ path, card, module, listed }`, with `module` as
// `readModule` returns it and `listed` as `readPublicFunctions` returns it for the Card. `counts(path)` is true for a
// module whose functions a Card has to list.
export function suiteLines({ suites, counts, ignoreCase }) {
  const key = (name) => foldPath(posix.normalize(name), ignoreCase);
  const ordered = [...suites].sort((a, b) => compare(a.path, b.path) || compare(a.card, b.card));
  return ordered.flatMap((suite) => {
    const { named, whole } = takenBy(suite, counts);
    const modules = [...new Map(whole.map((target) => [key(target), target])).values()].sort(compare);
    return [
      ...unlistedNames(named, suite.listed, key).map(
        ({ name, line }) => `${UNLISTED}: ${suite.path}:${line} ${name} - ${suite.card}`,
      ),
      ...modules.map((target) => `Not checked: ${suite.path} - uses ${target} as a whole`),
    ];
  });
}
