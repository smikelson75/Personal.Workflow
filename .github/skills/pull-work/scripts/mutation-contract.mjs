// Shared Mutation Config contract: reads and validates mutation.workflow.json.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const CONFIG_FILE = 'mutation.workflow.json';

const ADDON_NAME = /^[a-z0-9][a-z0-9-]*$/;
const KNOWN_KEYS = ['addon', 'args'];

const MUTATION_STACK_LINE = /^- \*\*Mutation stack:\*\*\s*(\S.*)$/s;
const STACK_LINE = /^\s*(?:[-*]\s+)?stack:(.*)$/is;

function readCandidate(dir) {
  const skill = join(dir, 'SKILL.md');
  if (!existsSync(skill) || !existsSync(join(dir, 'scripts', 'mutation-gate.mjs'))) return null;
  for (const line of readFileSync(skill, 'utf8').split(/\r?\n/)) {
    const match = MUTATION_STACK_LINE.exec(line);
    if (match) return { dir, stack: match[1].trim() };
  }
  return null;
}

// Resolves the add-on from the trusted root of the current layout; returns { dir, stack } or null.
export function resolveAddon(root, addon, env = process.env) {
  const home = env.WORKFLOW_HOME;
  if (!home) return readCandidate(join(root, '.github', 'skills', addon));
  const base = join(home, '.workflow-core', 'language-addons');
  if (!existsSync(base)) return null;
  const ids = readdirSync(base, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort();
  for (const id of ids) {
    const found = readCandidate(join(base, id, addon));
    if (found) return found;
  }
  return null;
}

// Returns { ids } from the first Stack line of the agent-instructions file; [] when absent.
export function readStack(root) {
  const file = join(root, ['AGENTS', 'md'].join('.'));
  if (!existsSync(file)) return { ids: [] };
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = STACK_LINE.exec(line);
    if (match) {
      return { ids: match[1].split(',').map((s) => s.trim()).filter(Boolean) };
    }
  }
  return { ids: [] };
}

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
