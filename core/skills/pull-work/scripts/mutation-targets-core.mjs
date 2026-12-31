// Pure texts and lists of a fix round's targets and claims; reads no argv, env, file, or network.
import { codeSpan } from './gate-core.mjs';
import { waiverKey } from './mutation-result-core.mjs';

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
