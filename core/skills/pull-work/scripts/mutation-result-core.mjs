// Pure checks on a parsed Mutation Contract result; reads no argv, env, file, or network.
import { codeSpan } from './gate-core.mjs';

// Returns the breach detail for survivors with no diff or an empty unitSuites, else null.
export function resultBreach({ survivors, unitSuites }) {
  for (const survivor of survivors) {
    if (typeof survivor?.diff !== 'string' || survivor.diff === '') {
      return `survivor ${survivor?.id} has no diff`;
    }
  }
  if (survivors.length > 0 && unitSuites.length === 0) return 'unitSuites is empty with survivors';
  return null;
}

const WAIVER_KEYS = ['file', 'mutator', 'source', 'diff', 'occurrences', 'reason', 'approvedBy'];
const APPROVERS = ['mutation-reviewer', 'developer'];

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

const isLineList = (value) => Array.isArray(value) && value.every((n) => Number.isInteger(n) && n >= 1);

// Returns the breach detail of a result's optional killedLines, else null; `files` and `counts` must be valid.
export function killedLinesBreach({ files, counts, killedLines }) {
  if (killedLines === undefined) return null;
  const valid =
    isObject(killedLines) &&
    Object.entries(killedLines).every(([file, lines]) => files.includes(file) && isLineList(lines)) &&
    Object.values(killedLines).flat().length === counts.killed + (counts.timeout ?? 0);
  return valid ? null : 'result field killedLines is invalid';
}

function isRepoRelative(path) {
  if (typeof path !== 'string' || path.includes('\\') || /^[A-Za-z]:/.test(path)) return false;
  // An empty path or a leading slash gives an empty segment.
  return path.split('/').every((segment) => segment !== '' && segment !== '.' && segment !== '..');
}

function occurrencesBreach(value) {
  if (!Array.isArray(value) || value.length === 0 || !value.every((n) => Number.isInteger(n) && n >= 1)) {
    return 'is not a non-empty array of integers >= 1';
  }
  return value.every((n, i) => i === 0 || n > value[i - 1]) ? null : 'is not ascending';
}

function fieldBreach(key, value) {
  if (key === 'file') return isRepoRelative(value) ? null : 'is not a repo-relative path';
  if (key === 'occurrences') return occurrencesBreach(value);
  if (key === 'approvedBy') return APPROVERS.includes(value) ? null : 'is not mutation-reviewer or developer';
  if (typeof value !== 'string' || value === '') return 'is not a non-empty string';
  if (key === 'source' && value.includes('\n')) return 'holds a line break';
  if (key === 'reason' && /[\r\n]/.test(value)) return 'holds a line break';
  return null;
}

// Returns the first broken rule of one Waiver, without its `waivers[<i>]` prefix, else null.
export function waiverBreach(waiver) {
  if (!isObject(waiver)) return ' is not an object';
  const unknown = Object.keys(waiver).find((key) => !WAIVER_KEYS.includes(key));
  if (unknown !== undefined) return ` has unknown key "${unknown}"`;
  const missing = WAIVER_KEYS.find((key) => !Object.hasOwn(waiver, key));
  if (missing !== undefined) return `.${missing} is missing`;
  for (const key of WAIVER_KEYS) {
    const detail = fieldBreach(key, waiver[key]);
    if (detail !== null) return `.${key} ${detail}`;
  }
  return null;
}

export function waiverKey({ file, mutator, source, diff }) {
  return JSON.stringify([file, mutator, source, diff]);
}

// Returns the breach detail of a parsed Waiver File, else null.
export function waiverFileBreach(data) {
  if (!isObject(data)) return 'not one JSON object';
  const unknown = Object.keys(data).find((key) => key !== 'waivers');
  if (unknown !== undefined) return `unknown key "${unknown}"`;
  if (!Object.hasOwn(data, 'waivers')) return 'waivers is missing';
  if (!Array.isArray(data.waivers)) return 'waivers is not an array';
  for (const [i, waiver] of data.waivers.entries()) {
    const detail = waiverBreach(waiver);
    if (detail !== null) return `waivers[${i}]${detail}`;
  }
  const seen = new Map();
  for (const [j, waiver] of data.waivers.entries()) {
    const key = waiverKey(waiver);
    if (seen.has(key)) return `waivers[${j}] has the same key as waivers[${seen.get(key)}]`;
    seen.set(key, j);
  }
  return null;
}

// The Waiver that would cover one survivor: its line's text and which copy of that text it is; null when none can.
export function survivorWaiver({ file, line, mutator, diff }, lines) {
  if (lines === null || !Number.isInteger(line) || line < 1 || line > lines.length) return null;
  const source = lines[line - 1];
  const occurrence = lines.slice(0, line).filter((text) => text === source).length;
  const waiver = { file, mutator, source, diff, occurrences: [occurrence] };
  return waiverBreach({ ...waiver, reason: 'x', approvedBy: 'developer' }) === null ? waiver : null;
}

// Splits survivors into { open, waived }, both in input order; linesOf(file) gives a file's lines or null.
export function splitWaived(survivors, waivers, linesOf) {
  const covered = new Map(waivers.map((waiver) => [waiverKey(waiver), waiver.occurrences]));
  const open = [];
  const waived = [];
  for (const survivor of survivors) {
    const own = survivorWaiver(survivor, linesOf(survivor.file));
    const isWaived = own !== null && (covered.get(waiverKey(own))?.includes(own.occurrences[0]) ?? false);
    (isWaived ? waived : open).push(survivor);
  }
  return { open, waived };
}

function inCodeUnitOrder(a, b) {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

// Merges `added` into `existing` by key, then prunes occurrences the source lines no longer hold; sorted.
export function mergeWaivers(existing, added, linesOf) {
  const byKey = new Map(existing.map((waiver) => [waiverKey(waiver), waiver]));
  for (const waiver of added) {
    const key = waiverKey(waiver);
    const union = new Set([...(byKey.get(key)?.occurrences ?? []), ...waiver.occurrences]);
    byKey.set(key, { ...waiver, occurrences: [...union].sort((a, b) => a - b) });
  }
  const kept = [];
  for (const waiver of byKey.values()) {
    const lines = linesOf(waiver.file);
    if (lines === null) continue;
    const copies = lines.filter((text) => text === waiver.source).length;
    const occurrences = waiver.occurrences.filter((n) => n <= copies);
    if (occurrences.length > 0) kept.push({ ...waiver, occurrences });
  }
  return kept.sort(
    (a, b) =>
      inCodeUnitOrder(a.file, b.file) ||
      inCodeUnitOrder(a.mutator, b.mutator) ||
      inCodeUnitOrder(a.source, b.source) ||
      inCodeUnitOrder(a.diff, b.diff),
  );
}

// The Waiver File's text: each Waiver with its keys in WAIVER_KEYS order.
export function waiverFileText(waivers) {
  const ordered = waivers.map((waiver) => Object.fromEntries(WAIVER_KEYS.map((key) => [key, waiver[key]])));
  return `${JSON.stringify({ waivers: ordered }, null, 2)}\n`;
}

// One { id, reason, waiver, survivors } per equivalent. `confirmed` is [id, reason] pairs and `drafts` is
// { ids, waiver, survivors }, both in Card order; confirmations whose drafts share a key are one equivalent.
export function groupEquivalents(confirmed, drafts) {
  const groups = new Map();
  for (const [id, reason] of confirmed) {
    const draft = drafts.find((d) => d.ids.includes(id));
    // A waiver key is a JSON array, so it never collides with an `id:` key.
    const key = draft === undefined ? `id:${id}` : waiverKey(draft.waiver);
    const group = groups.get(key);
    if (group !== undefined) {
      group.reason = reason;
      continue;
    }
    if (draft === undefined) {
      groups.set(key, { id, reason, waiver: null, survivors: 1 });
      continue;
    }
    const same = drafts.filter((d) => waiverKey(d.waiver) === key);
    const occurrences = [...new Set(same.flatMap((d) => d.waiver.occurrences))].sort((a, b) => a - b);
    const survivors = Math.max(...same.map((d) => d.survivors));
    groups.set(key, { id, reason, waiver: { ...draft.waiver, occurrences }, survivors });
  }
  return [...groups.values()];
}

// The ids of the targets `{ id, key }` that the last gate run still reports and that no confirmation covers, by id or
// by Waiver key; a null key is covered by id only.
export function unprovenTargets(targets, { reported, confirmed, keys }) {
  return targets
    .filter(({ id, key }) => reported.has(id) && !confirmed.has(id) && !(key !== null && keys.has(key)))
    .map(({ id }) => id);
}

// The rejected claims that wait to be settled: each with the ids of the targets `{ id, key, file, line }` that share
// its Waiver key, and its own place. A claim about no target is left out.
export function claimsToSettle(rejected, targets) {
  return rejected.flatMap(({ id, input, code, mutant }) => {
    const target = targets.find((t) => t.id === id);
    if (target === undefined) return [];
    const same = target.key === null ? [target] : targets.filter((t) => t.key === target.key);
    const covers = same.map((t) => t.id);
    return [{ id, covers, path: target.file, line: target.line, input, code, mutant }];
  });
}

export function waiversLine(persisted, matched, added) {
  return `Mutation waivers: ${persisted} persisted, ${matched} matched this run, ${added} new`;
}

// The lines naming paths a gate run changed, in ascending order; [] when there are none.
export function changedLines(paths, slug) {
  if (paths.length === 0) return [];
  return [
    ...[...paths].sort().map((path) => `Changed during the mutation run: ${path}`),
    `If another session made these changes, commit or move them, then rerun /pull-work ${slug}.`,
  ];
}

const isNoCoverage = (survivor) => survivor.status === 'no-coverage';

// The code of a Targets line: a code span, or a JSON string marked as such when it breaks lines or pads its ends.
function diffText(diff) {
  if (/[\n\r\u2028\u2029]/.test(diff) || diff !== diff.trim()) {
    const json = JSON.stringify(diff)
      .replace(/\u2028/g, '\\u2028')
      .replace(/\u2029/g, '\\u2029');
    return `${codeSpan(json)} (JSON string)`;
  }
  return codeSpan(diff);
}

// One Targets line per target survivor (status other than no-coverage), in the result's order.
export function targetLines(survivors) {
  return survivors
    .filter((survivor) => !isNoCoverage(survivor))
    .map((s) => `  - ${codeSpan(s.id)} - ${codeSpan(`${s.file}:${s.line}`)} ${s.mutator} -> ${diffText(s.diff)}`);
}

// Joins ascending distinct line numbers, merging runs of 2 or more into a-b.
function lineRanges(lines) {
  const sorted = [...new Set(lines)].sort((a, b) => a - b);
  const parts = [];
  for (let i = 0; i < sorted.length;) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j += 1;
    parts.push(j > i ? `${sorted[i]}-${sorted[j]}` : `${sorted[i]}`);
    i = j + 1;
  }
  return parts.join(', ');
}

// One No coverage line per file with no-coverage survivors, files in ascending code-unit order.
export function noCoverageLines(survivors) {
  const byFile = new Map();
  for (const survivor of survivors) {
    if (!isNoCoverage(survivor)) continue;
    if (!byFile.has(survivor.file)) byFile.set(survivor.file, []);
    byFile.get(survivor.file).push(survivor);
  }
  return [...byFile.keys()].sort().map((file) => {
    const group = byFile.get(file);
    const ranges = lineRanges(group.map((s) => s.line));
    return `  - ${codeSpan(file)} - ${group.length} no-coverage mutants on lines ${ranges}`;
  });
}

// The sum of the counts in No coverage lines, read from the last ` - <n> no-coverage mutants on lines ` of each line.
export function noCoverageCount(lines) {
  let sum = 0;
  for (const line of lines) {
    const all = [...line.matchAll(/ - (\d+) no-coverage mutants on lines /g)];
    if (all.length > 0) sum += Number(all[all.length - 1][1]);
  }
  return sum;
}

// A survivor list as text: the ids joined with ", ", then each No coverage line without bullet and backticks, joined with "; ".
export function survivorText(ids, lines, { ticks = false } = {}) {
  const idPart = ids.map((id) => (ticks ? codeSpan(id) : id)).join(', ');
  return [idPart, ...lines.map((line) => line.replace(/^\s*- /, '').replace(/`/g, ''))]
    .filter((part) => part !== '')
    .join('; ');
}
