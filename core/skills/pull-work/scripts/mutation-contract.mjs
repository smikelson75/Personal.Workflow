// Shared Mutation Config contract: reads and validates mutation.workflow.json.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { waiverFileBreach, waiverFileText } from './mutation-result-core.mjs';

export const CONFIG_FILE = 'mutation.workflow.json';
export const WAIVER_FILE = '.workflow/mutation-waivers.json';

const ADDON_NAME = /^[a-z0-9][a-z0-9-]*$/;
const KNOWN_KEYS = ['addon', 'args', 'waiverCap'];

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

// Candidate add-on folders in search order, from the trusted root of the current layout.
export function addonDirs(root, addon, env = process.env) {
  const home = env.WORKFLOW_HOME;
  if (!home) return [join(root, '.github', 'skills', addon)];
  const base = join(home, '.workflow-core', 'language-addons');
  if (!existsSync(base)) return [];
  return readdirSync(base, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort()
    .map((id) => join(base, id, addon));
}

// Resolves the add-on; returns { dir, stack } or null.
export function resolveAddon(root, addon, env = process.env) {
  for (const dir of addonDirs(root, addon, env)) {
    const found = readCandidate(dir);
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
      return {
        ids: match[1]
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      };
    }
  }
  return { ids: [] };
}

// Returns { waivers } ([] when there is no Waiver File) or { breach: <detail> }.
export function readWaivers(root) {
  const path = join(root, WAIVER_FILE);
  if (!existsSync(path)) return { waivers: [] };
  let data;
  try {
    data = JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return { breach: 'not one JSON object' };
  }
  const breach = waiverFileBreach(data);
  return breach === null ? { waivers: data.waivers } : { breach };
}

export function writeWaivers(root, waivers) {
  const path = join(root, WAIVER_FILE);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, waiverFileText(waivers));
}

// Returns a caching linesOf(file): the file's lines, or null when it cannot be read.
export function sourceLines(root) {
  const cache = new Map();
  return (file) => {
    if (!cache.has(file)) {
      let lines = null;
      try {
        lines = readFileSync(join(root, file), 'utf8').split(/\r?\n/);
      } catch {
        // An unreadable file has no lines, so none of its survivors can be waived.
      }
      cache.set(file, lines);
    }
    return cache.get(file);
  };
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
  if (Object.hasOwn(data, 'waiverCap') && (!Number.isInteger(data.waiverCap) || data.waiverCap < 0)) {
    return invalid('waiverCap must be an integer >= 0');
  }

  const cap = Object.hasOwn(data, 'waiverCap') ? { waiverCap: data.waiverCap } : {};
  if (data.addon === 'none') return { kind: 'none', ...cap };
  return { kind: 'addon', addon: data.addon, args, ...cap };
}
