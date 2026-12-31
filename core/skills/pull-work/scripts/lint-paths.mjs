// The paths the lint script gets, and what Git says about them.
import { spawnSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { expandEntries, heldNames } from './lint-paths-core.mjs';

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

// The paths the lint script gets for the `Files` entries of a Card, each file once, in the order of the entries.
export function lintPaths(root, entries, ignoreCase) {
  return expandEntries(entries, ignoreCase, {
    kind: (path) => {
      const stats = statOf(resolve(root, path));
      if (stats === undefined) return null;
      return stats.isDirectory() ? 'folder' : 'other';
    },
    filesUnder: (folder) => filesUnder(root, folder),
  });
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
  return heldNames(names, paths, ignoreCase);
}
