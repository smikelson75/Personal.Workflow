// The seen-types file (P14): the Record Types of every harness that an approved run has already shown.
// `<Home Repo>/skill-review/seen-record-types.json`, exactly `{"format":1,"types":[{harness, type}]}`.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { replaceFile } from './approve.mjs';

const HARNESS_ORDER = { 'Copilot CLI': 0, 'Claude Code': 1 };
const byCode = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

export const seenTypesPath = (home) => join(home, 'skill-review', 'seen-record-types.json');

// The key of one pair in the set `readSeenTypes` returns.
export const pairKey = (harness, type) => `${harness}\t${type}`;

const isEntry = (e) =>
  e !== null && typeof e === 'object' && !Array.isArray(e) && Object.keys(e).sort().join() === 'harness,type' &&
  typeof e.harness === 'string' && typeof e.type === 'string';

// The pairs the file holds; a missing file holds none and is not unreadable.
export function readSeenTypes(home) {
  const file = seenTypesPath(home);
  if (!existsSync(file)) return { pairs: new Set(), unreadable: false };
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8'));
    const exact =
      parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) && Object.keys(parsed).sort().join() === 'format,types';
    if (!exact || parsed.format !== 1 || !Array.isArray(parsed.types) || !parsed.types.every(isEntry)) {
      return { pairs: new Set(), unreadable: true };
    }
    return { pairs: new Set(parsed.types.map((e) => pairKey(e.harness, e.type))), unreadable: false };
  } catch {
    return { pairs: new Set(), unreadable: true };
  }
}

// Writes `pairs` (a set of pair keys) in the file's layout: Copilot CLI first, then Claude Code, then type A-Z.
export function writeSeenTypes(home, pairs) {
  const types = [...pairs]
    .map((key) => {
      const at = key.indexOf('\t');
      return { harness: key.slice(0, at), type: key.slice(at + 1) };
    })
    .sort(
      (a, b) =>
        (HARNESS_ORDER[a.harness] ?? 2) - (HARNESS_ORDER[b.harness] ?? 2) || byCode(a.harness, b.harness) || byCode(a.type, b.type),
    );
  replaceFile(seenTypesPath(home), `${JSON.stringify({ format: 1, types }, null, 2)}\n`);
}
