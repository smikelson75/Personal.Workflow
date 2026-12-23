// The paths the lint script gets, and what Git says about them.
import { spawnSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { foldPath, globRegex } from './gate-core.mjs';

const GLOB = /[*?]/;
const MAX_BUFFER = 64 * 1024 * 1024;

// What `path` names once links are followed; undefined when it names nothing, as a dangling link does.
function statOf(path) {
  try {
    return statSync(path);
  } catch {
    return undefined;
  }
}

// Every file under `folder` ('' is the root), as paths from the root. A link to a folder found on the way is not
// followed.
function filesUnder(root, folder) {
  if (folder.split('/').includes('.git') || !statOf(resolve(root, folder))?.isDirectory()) return [];
  return readdirSync(resolve(root, folder), { withFileTypes: true }).flatMap((item) => {
    const path = folder === '' ? item.name : `${folder}/${item.name}`;
    if (item.isDirectory()) return filesUnder(root, path);
    return item.isFile() || statOf(resolve(root, path))?.isFile() ? [path] : [];
  });
}

export const fromRoot = (entry) => entry.replace(/^(?:\.(?:\/+|$))+/, '');

// A folder becomes every file under it and a glob the files it matches; a file, or a plain name of nothing, stays.
function entryPaths(root, entry, ignoreCase) {
  const stats = statOf(resolve(root, entry));
  const path = fromRoot(entry);
  if (stats?.isDirectory()) return filesUnder(root, path.replace(/\/+$/, '')).sort();
  if (stats !== undefined || !GLOB.test(entry)) return [entry];
  const names = path.split('/');
  const fixed = names.slice(0, names.findIndex((name) => GLOB.test(name)));
  const pattern = globRegex(foldPath(path, ignoreCase));
  return filesUnder(root, fixed.join('/'))
    .filter((file) => pattern.test(foldPath(file, ignoreCase)))
    .sort();
}

// The paths the lint script gets for the `Files` entries of a Card, each file once, in the order of the entries.
export function lintPaths(root, entries, ignoreCase) {
  const paths = new Map();
  for (const path of entries.flatMap((entry) => entryPaths(root, entry, ignoreCase))) {
    const key = foldPath(fromRoot(path), ignoreCase);
    if (!paths.has(key)) paths.set(key, path);
  }
  return [...paths.values()];
}

const git = (root, args) => spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: MAX_BUFFER });

// True only when git reports core.ignorecase as true; false when no git program can start.
export const ignoresCase = (root) => {
  const out = git(root, ['config', '--bool', 'core.ignorecase']).stdout;
  return typeof out === 'string' && out.trim() === 'true';
};

// The names, as `git ls-tree` lists them, of the `paths` that `ref` holds; none when there is no `ref`. An exact match
// wins over a match in another case.
export function pathsAtRef(root, ref, paths, ignoreCase) {
  const listed = git(root, ['ls-tree', '-r', '-z', '--name-only', ref]);
  const names = listed.status === 0 ? listed.stdout.split('\0') : [];
  const exact = new Set(names);
  const folded = new Map();
  for (const name of names) {
    const key = foldPath(name, ignoreCase);
    if (!folded.has(key)) folded.set(key, name);
  }
  const found = paths.map((path) => {
    const own = fromRoot(path);
    return exact.has(own) ? own : folded.get(foldPath(own, ignoreCase));
  });
  return [...new Set(found.filter((name) => name !== undefined))];
}
