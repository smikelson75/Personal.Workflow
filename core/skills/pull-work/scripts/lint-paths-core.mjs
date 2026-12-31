// Pure rules that turn `Files` entries into paths and match them with the names of a commit; reads no argv, env,
// file, or network. The caller passes what the file system holds.
import { foldPath, globRegex } from './gate-core.mjs';

const GLOB = /[*?]/;

export const fromRoot = (entry) => entry.replace(/^(?:\.(?:\/+|$))+/, '');

// A folder becomes every file under it and a glob the files it matches; a file, or a plain name of nothing, stays.
function entryPaths(entry, ignoreCase, disk) {
  const kind = disk.kind(entry);
  const path = fromRoot(entry);
  if (kind === 'folder') return disk.filesUnder(path.replace(/\/+$/, '')).sort();
  if (kind !== null || !GLOB.test(entry)) return [entry];
  const names = path.split('/');
  const fixed = names.slice(
    0,
    names.findIndex((name) => GLOB.test(name)),
  );
  const pattern = globRegex(foldPath(path, ignoreCase));
  return disk
    .filesUnder(fixed.join('/'))
    .filter((file) => pattern.test(foldPath(file, ignoreCase)))
    .sort();
}

// The paths for the `Files` entries of a Card, each file once, in the order of the entries. `disk.kind(path)` is
// 'folder', 'other', or null when the path names nothing, with links followed; `disk.filesUnder(folder)` is the files
// under a folder as paths from the root, with '' for the root.
export function expandEntries(entries, ignoreCase, disk) {
  const paths = new Map();
  for (const path of entries.flatMap((entry) => entryPaths(entry, ignoreCase, disk))) {
    const key = foldPath(fromRoot(path), ignoreCase);
    if (!paths.has(key)) paths.set(key, path);
  }
  return [...paths.values()];
}

// The `names` that the `paths` name, each once; a path that no name matches is left out. An exact match wins over a
// match in another case.
export function heldNames(names, paths, ignoreCase) {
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
