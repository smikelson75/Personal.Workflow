// Pure branch rules: the stop class and the folder lines of a path list; reads no argv, env, file, or network.
import { posix } from 'node:path';

// A stop: lines for stdout; the exit code is 3.
export class BranchStop extends Error {
  constructor(lines) {
    super(lines.join('\n'));
    this.lines = lines;
    this.code = 3;
  }
}

// The `- <folder>: <files>` lines for the paths, grouped by folder.
export function folderLines(paths) {
  const folders = new Map();
  for (const path of paths) {
    const dir = posix.dirname(path);
    const folder = dir === '.' ? './' : `${dir}/`;
    folders.set(folder, [...(folders.get(folder) ?? []), posix.basename(path)]);
  }
  return [...folders.keys()].sort().map((folder) => `- ${folder}: ${folders.get(folder).sort().join(', ')}`);
}
