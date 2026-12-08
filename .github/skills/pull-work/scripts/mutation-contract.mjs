// Shared Mutation Config contract: reads and validates mutation.workflow.json.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const CONFIG_FILE = 'mutation.workflow.json';

const ADDON_NAME = /^[a-z0-9][a-z0-9-]*$/;
const KNOWN_KEYS = ['addon', 'args'];

const invalid = (detail) => ({ kind: 'invalid', detail });

// Returns { kind: 'missing' } | { kind: 'invalid', detail } | { kind: 'none' } | { kind: 'addon', addon, args }.
export function readConfig(root) {
  const path = join(root, CONFIG_FILE);
  if (!existsSync(path)) return { kind: 'missing' };

  let data;
  try {
    data = JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return invalid('not one JSON object');
  }
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    return invalid('not one JSON object');
  }

  for (const key of Object.keys(data)) {
    if (!KNOWN_KEYS.includes(key)) return invalid(`unknown key '${key}'`);
  }
  if (typeof data.addon !== 'string' || !ADDON_NAME.test(data.addon)) {
    return invalid('addon must match [a-z0-9][a-z0-9-]*');
  }
  const args = data.args === undefined ? [] : data.args;
  if (!Array.isArray(args) || !args.every((a) => typeof a === 'string')) {
    return invalid('args must be an array of strings');
  }
  if (args.includes('--since')) return invalid('args must not contain --since');

  if (data.addon === 'none') return { kind: 'none' };
  return { kind: 'addon', addon: data.addon, args };
}
