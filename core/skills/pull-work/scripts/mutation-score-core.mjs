// Pure reading of the changed lines of a diff and the score of a gate result on them; reads no argv, env, file,
// or network.
import { hunksOf } from './review-scope-core.mjs';

const TARGET = 90;
const ESCAPES = { a: '\x07', b: '\b', t: '\t', n: '\n', v: '\v', f: '\f', r: '\r' };

// The path that Git printed, without the C-style quotes it adds around some names.
function unquoted(text) {
  if (!text.startsWith('"')) return text;
  return text
    .slice(1, -1)
    .replace(/\\([0-7]{3}|.)/g, (_, code) =>
      code.length === 3 ? String.fromCharCode(Number.parseInt(code, 8)) : (ESCAPES[code] ?? code),
    );
}

// The new path of one file's part of a diff, or null when it names none. Only the header before the first hunk is
// read, because an added line can also start with `+++ `.
function newPath(section) {
  const header = section.split(/^@@ /m)[0];
  // Git ends a name that holds a space with a tab.
  const match = /^\+\+\+ ([^\r\n]*?)\t?\r?$/m.exec(header);
  if (match === null || match[1] === '/dev/null') return null;
  return unquoted(match[1]).slice('b/'.length);
}

// A Map from each path of a `git diff --no-renames -U0` text to its changed lines, as [first, last] ranges.
export function changedLinesOf(diffText) {
  const changed = new Map();
  for (const section of diffText.split(/^(?=diff --git )/m)) {
    const path = newPath(section);
    if (path === null) continue;
    const ranges = hunksOf(section)
      .filter(({ count }) => count > 0)
      .map(({ start, count }) => [start, start + count - 1]);
    if (ranges.length > 0) changed.set(path, ranges);
  }
  return changed;
}

export function isChanged(changed, file, line) {
  return (changed.get(file) ?? []).some(([first, last]) => line >= first && line <= last);
}

// The ranges of one file do not overlap, so their sizes add up to the number of changed lines.
function everyLineChanged(changed, file, lineCount) {
  const size = (changed.get(file) ?? []).reduce((sum, [first, last]) => sum + last - first + 1, 0);
  return size >= lineCount;
}

function killsOnChanged(killedLines, changed) {
  return Object.entries(killedLines).flatMap(([file, lines]) => lines.filter((line) => isChanged(changed, file, line)))
    .length;
}

function verdictOf(number, limit) {
  if (number < TARGET) return 'below the 90% target';
  return limit ? '90% target not verified' : 'meets the 90% target';
}

// { value, limit, verdict } of a gate result on the changed lines, or null when there is nothing to score.
// `lineCounts` is a Map from each path of `files` to its number of lines.
export function scoreOf({ files, counts, killedLines, unproven, survivorsOnChanged, changed, lineCounts }) {
  if (!files.some((file) => changed.has(file))) return null;
  const located = killedLines === undefined ? null : killsOnChanged(killedLines, changed);
  if (located === 0 && survivorsOnChanged === 0) return null;
  const kills = located ?? counts.killed + (counts.timeout ?? 0);
  const value = unproven === 0 ? '100.0' : ((kills / (kills + unproven)) * 100).toFixed(1);
  const limit =
    unproven > 0 && located === null && !files.every((file) => everyLineChanged(changed, file, lineCounts.get(file)));
  return { value, limit, verdict: verdictOf(Number(value), limit) };
}

export function scoreText({ value, limit }) {
  return `score ${limit ? 'at most ' : ''}${value}% on changed lines`;
}
