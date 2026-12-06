// The Mutation Config contract shared by the mutation scripts.
// readConfig(root) reads <root>/mutation.workflow.json and returns one of
//   { kind: 'missing' }, { kind: 'invalid', detail }, { kind: 'none' },
//   or { kind: 'addon', addon, args }.
// The file is untrusted input: it is only parsed and checked, never executed.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const CONFIG_FILE = 'mutation.workflow.json';

const KEYS = ['addon', 'args'];
const ADDON_NAME = /^[a-z0-9][a-z0-9-]*$/;

const invalid = (detail) => ({ kind: 'invalid', detail });

// A value from the file as it may appear in a detail: always one line, so it cannot forge output.
function shown(value) {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return text.replace(
    /[\p{Cc}\p{Zl}\p{Zp}]/gu,
    (ch) => `\\u${ch.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
}

// The parsed plain object, or null when the file is unreadable or is not exactly one JSON object.
function parseObject(path) {
  try {
    const value = JSON.parse(readFileSync(path, 'utf8'));
    return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

export function readConfig(root) {
  const path = join(root, CONFIG_FILE);
  if (!existsSync(path)) return { kind: 'missing' };

  const config = parseObject(path);
  if (config === null) return invalid('not one JSON object');

  const unknown = Object.keys(config).find((key) => !KEYS.includes(key));
  if (unknown !== undefined) return invalid(`unknown key '${shown(unknown)}'`);

  if (!Object.hasOwn(config, 'addon')) return invalid('addon is missing');

  const { addon } = config;
  const hasArgs = Object.hasOwn(config, 'args');
  if (addon === 'none') return hasArgs ? invalid('args is not allowed with none') : { kind: 'none' };

  if (typeof addon !== 'string' || !ADDON_NAME.test(addon)) {
    return invalid(`addon '${shown(addon)}' does not match [a-z0-9][a-z0-9-]*`);
  }

  const args = hasArgs ? config.args : [];
  if (!Array.isArray(args) || !args.every((arg) => typeof arg === 'string')) {
    return invalid('args is not an array of strings');
  }
  if (args.includes('--since')) return invalid('args contains --since');

  return { kind: 'addon', addon, args };
}
