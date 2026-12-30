// Pure rules that fill the Slow Test List from the results of a full suite run (R217): read the time of each result of
// a TAP text, and add the slow test files to the entries. No file or git access.
import { foldPath } from '../../pull-work/scripts/gate-core.mjs';
import { isAcceptanceFile } from './slow-tests-core.mjs';

const SLOW_MS = 3000;
const RESULT = /^(?:not )?ok\b/;
const DURATION = /^ {2}duration_ms: (\d+(?:\.\d+)?)$/;

// The time in ms of each column-0 result of a TAP text, in order; null for a result whose block does not start with it.
export function topTimes(text) {
  const lines = text.split('\n').map((line) => line.replace(/\r$/, ''));
  return lines.flatMap((line, at) => {
    if (!RESULT.test(line)) return [];
    const found = lines[at + 1] === '  ---' ? DURATION.exec(lines[at + 2] ?? '') : null;
    return [found === null ? null : Number(found[1])];
  });
}

// True when the title of a case is the path of its file, so that the case stands for the whole file.
function standsForFile({ title, file }, ignoreCase) {
  if (file === null) return false;
  const name = foldPath(title.replaceAll('\\', '/'), ignoreCase);
  const path = foldPath(file, ignoreCase);
  return name === path || name.endsWith(`/${path}`);
}

// The files with a slow case, by folded path, each as `{ path, seconds }`.
function slowFiles(cases, ignoreCase) {
  const files = new Map();
  for (const { file, ms } of cases) {
    if (file === null) continue;
    const key = foldPath(file, ignoreCase);
    const found = files.get(key) ?? { path: file, total: 0, slow: false };
    found.total += ms ?? 0;
    found.slow ||= ms >= SLOW_MS;
    files.set(key, found);
  }
  return new Map(
    [...files]
      .filter(([, { slow }]) => slow)
      .map(([key, { path, total }]) => [key, { path, seconds: Math.round(total / 100) / 10 }]),
  );
}

// The entries after a full run with these `cases`, each `{ title, ms, file }`. A `waiting` or `stays` entry without its
// file is dropped. A slow file gets a `waiting` entry when it has none or a `moved` one; `added` counts those. `lost`
// holds the titles of the slow cases with no file.
export function fillList(entries, { cases, exists, oracles, ignoreCase }) {
  const counted = cases.filter((entry) => !standsForFile(entry, ignoreCase));
  const listed = new Map(
    entries
      .filter((entry) => entry.state === 'moved' || exists(entry.path))
      .map((entry) => [foldPath(entry.path, ignoreCase), entry]),
  );
  let added = 0;
  for (const [key, { path, seconds }] of slowFiles(counted, ignoreCase)) {
    const old = listed.get(key);
    const wanted = old === undefined ? isAcceptanceFile(path, { oracles, ignoreCase }) : old.state === 'moved';
    if (!wanted) continue;
    listed.set(key, { path: old?.path ?? path, state: 'waiting', seconds });
    added += 1;
  }
  const lost = counted.filter(({ file, ms }) => file === null && ms >= SLOW_MS).map(({ title }) => title);
  return { entries: [...listed.values()], added, lost };
}
