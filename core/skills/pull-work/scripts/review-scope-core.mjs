// Pure reading of a plan's Oracle paths and a Phase file's Cards, the rules of the comparison base, the hunks of a
// diff, and Git's raw output, for review-scope.mjs and review-exceptions.mjs.
import { codeSpans } from './gate-core.mjs';

const CODE_KIND = /^- \*\*Kind:\*\*\s*`?(build|fix|setup)\b/;
const FILES_LABEL = '- **Files:**';

const backticked = (text) => codeSpans(text);

// The backticked paths on the plan's `- Oracle:` line.
export function oraclePaths(planText) {
  const line = planText.split(/\r?\n/).find((l) => l.startsWith('- Oracle:'));
  return line === undefined ? [] : backticked(line);
}

// True for a path under `.workflow/` or equal to or under an Oracle path.
export function excluded(path, oracle) {
  if (path.startsWith('.workflow/')) return true;
  return oracle.some((root) => {
    const base = root.replace(/\/+$/, '');
    return path === base || path.startsWith(`${base}/`);
  });
}

// The paths a `- **Files:**` line creates or edits, backticked or bare.
function writtenPaths(filesLine) {
  return filesLine
    .slice(FILES_LABEL.length)
    .split(';')
    .flatMap((part) => {
      const match = /^\s*(?:create|edit)\s+(.+)$/s.exec(part);
      if (match === null) return [];
      const quoted = backticked(match[1]);
      if (quoted.length > 0) return quoted;
      return match[1].split(',').map((item) => item.trim().split(/\s+/)[0]).filter(Boolean);
    });
}

// True when a build, fix, or setup Card creates or edits a path that is not excluded.
export function codePhase(phaseText, oracle) {
  return phaseText
    .split(/(?<![^\n])(?=## )/)
    .filter((section) => /^## S\d+\b/.test(section))
    .some((section) => {
      const lines = section.split(/\r?\n/);
      if (!lines.some((line) => CODE_KIND.test(line))) return false;
      return lines
        .filter((line) => line.startsWith(FILES_LABEL))
        .flatMap(writtenPaths)
        .some((path) => !excluded(path, oracle));
    });
}

// File content is a Buffer, or null for a path that is absent.
export function sameContent(a, b) {
  if (a === null || b === null) return a === b;
  return a.equals(b);
}

// What one formatting commit does to a file of the comparison base:
// 'take' the file after the commit, 'keep' the current file, or 'merge' the three.
export function formatCase(current, before, after) {
  if (sameContent(current, before)) return 'take';
  if (sameContent(current, after)) return 'keep';
  return 'merge';
}

// Whether a `git merge-file` result of current, before, and after becomes the comparison base. A clean merge
// (status 0) can still drop a line that the branch added and the formatting commit moved, so it is taken only when
// the branch made no change of its own before that commit: `start` equals `before`.
export function trustsMerge(status, start, before) {
  return status === 0 && sameContent(start, before);
}

// The marker length given to `git merge-file`, long enough that no source line is read as a marker.
export const MARKER_SIZE = 64;

const marker = (char) => new RegExp(`^[${char}]{${MARKER_SIZE}}(?: [^\n]*)?\r?\n?$`);
const OPEN = marker('<');
const BASE = marker('|');
const SPLIT = marker('=');
const CLOSE = marker('>');

// The overlap rule, for `merged` as printed by `git merge-file -p --diff3` of current, start, and after.
// In a conflict region with the same number of lines on all sides, a line is `after`'s when current equals start;
// every other line and region keeps current, so a change of the branch is never hidden.
export function settleOverlap(merged, current, after) {
  const out = [];
  let region = null;
  let side = null;
  // The file that gave the last line, when that line came from a conflict region.
  let tail = null;
  // latin1 keeps every byte.
  for (const line of merged.toString('latin1').split(/(?<=\n)/)) {
    if (region === null) {
      if (OPEN.test(line)) {
        region = { current: [], start: [], after: [] };
        side = 'current';
      } else {
        out.push(line);
        tail = null;
      }
    } else if (side === 'current' && BASE.test(line)) side = 'start';
    else if (side === 'start' && SPLIT.test(line)) side = 'after';
    else if (side === 'after' && CLOSE.test(line)) {
      const even = region.current.length === region.start.length && region.current.length === region.after.length;
      region.current.forEach((own, i) => {
        const takeAfter = even && own === region.start[i];
        out.push(takeAfter ? region.after[i] : own);
        tail = takeAfter ? after : current;
      });
      region = null;
    } else region[side].push(line);
  }
  let text = out.join('');
  // git ends the last line of a side before a marker; take that line end off again.
  if (tail !== null && tail.at(-1) !== 0x0a) text = text.replace(/\r?\n$/, '');
  return Buffer.from(text, 'latin1');
}

const HUNK = /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/gm;
const count = (text) => (text === undefined ? 1 : Number(text));

// The hunks of a `git diff -U0` text: `start` and `count` are the new side.
export function hunksOf(diffText) {
  return [...diffText.matchAll(HUNK)].map((match) => ({
    start: Number(match[2]),
    count: count(match[3]),
    oldCount: count(match[1]),
  }));
}

// The lines below a `line` exception that its window holds: a comment can take several lines before its code.
const LINES_BELOW = 4;

// Whether a hunk changes the window of a Lint Exception that starts at `line`. A hunk with `count` 0 is a deletion
// after line `start`.
export function touches(hunks, { line, scope }) {
  if (scope === 'file') return hunks.length > 0;
  const last = scope === 'function' ? Infinity : line + LINES_BELOW;
  return hunks.some(({ start, count: size }) =>
    size === 0 ? start >= line && start < last : start <= last && start + size - 1 >= line,
  );
}

// Where `line`, a line outside every hunk, stood before the diff. A hunk that starts above it also ends above it.
export function oldLine(hunks, line) {
  const above = hunks.filter(({ start }) => start < line);
  return above.reduce((old, { count: size, oldCount }) => old - (size - oldCount), line);
}

// One side of a `--raw` change: null when the path is absent there or is a submodule.
const sideOf = (mode, id) => (mode === '000000' || mode === '160000' ? null : { mode, id });

// The output of `git diff-tree --stdin -r -z --raw`, as [sha, [{ status, path, before, after }]] per commit.
export function rawChanges(text) {
  const commits = [];
  const fields = text.split('\0');
  for (let i = 0; i < fields.length; i += 1) {
    if (fields[i].startsWith(':')) {
      const [oldMode, newMode, oldId, newId, status] = fields[i].slice(1).split(' ');
      // The path is the next field, and may start with any character.
      i += 1;
      const change = { status, path: fields[i], before: sideOf(oldMode, oldId), after: sideOf(newMode, newId) };
      commits.at(-1)[1].push(change);
    } else if (fields[i] !== '') commits.push([fields[i], []]);
  }
  return commits;
}

// The output of `git cat-file --batch`, as [id, data] per object; `data` is null for a missing one.
export function objectsOf(buffer) {
  const objects = [];
  let at = 0;
  while (at < buffer.length) {
    const end = buffer.indexOf(0x0a, at);
    const [id, type, size] = buffer.toString('utf8', at, end).split(' ');
    at = end + 1;
    if (type === 'missing') objects.push([id, null]);
    else {
      objects.push([id, buffer.subarray(at, at + Number(size))]);
      // A line end follows the data.
      at += Number(size) + 1;
    }
  }
  return objects;
}

const TYPE_BY_MODE = new Map([['40000', 'tree'], ['160000', 'commit']]);

// The entries of a raw tree object, as a Map from name (latin1) to { mode, type, id }. `idSize` is the bytes of an ID.
export function treeEntries(data, idSize) {
  const entries = new Map();
  let at = 0;
  while (at < data.length) {
    const space = data.indexOf(0x20, at);
    const nul = data.indexOf(0, space + 1);
    const mode = data.toString('latin1', at, space);
    at = nul + 1 + idSize;
    const id = data.toString('hex', nul + 1, at);
    entries.set(data.toString('latin1', space + 1, nul), { mode, type: TYPE_BY_MODE.get(mode) ?? 'blob', id });
  }
  return entries;
}
