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

const isNoCoverage = (survivor) => survivor.status === 'no-coverage';

// The code of a Targets line: a code span, or a JSON string marked as such when it breaks lines or pads its ends.
function diffText(diff) {
  if (/[\n\r\u2028\u2029]/.test(diff) || diff !== diff.trim()) {
    const json = JSON.stringify(diff).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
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
  for (let i = 0; i < sorted.length; ) {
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
  return [...byFile.keys()]
    .sort()
    .map((file) => {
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
  return [idPart, ...lines.map((line) => line.replace(/^\s*- /, '').replace(/`/g, ''))].filter((part) => part !== '').join('; ');
}
