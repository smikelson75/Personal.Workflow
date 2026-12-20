#!/usr/bin/env node
// Reports the Mutation Config state. Exit 0: no question due; exit 3: a question is due
// (line 2 is the default recorded line); exit 2: usage error on stderr.
// Usage: node mutation-check.mjs [--record-none]   (run from the repository root)
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CONFIG_FILE, readConfig, readStack, resolveAddon } from '../../pull-work/scripts/mutation-contract.mjs';

// Content of the recorded default: keeps a valid waiverCap, else only the addon key.
function noneRecord() {
  const config = readConfig(process.cwd());
  return config.waiverCap === undefined
    ? '{"addon": "none"}\n'
    : `{"addon": "none", "waiverCap": ${config.waiverCap}}\n`;
}

const USAGE = 'usage: node mutation-check.mjs [--record-none]';
const RECORD_NONE_REFUSED = 'mutation-check: --record-none applies only when the check asks the question';

class Stop {
  constructor(code, lines, stream = 'stdout') {
    this.code = code;
    this.lines = lines;
    this.stream = stream;
  }
}

function run(argv) {
  if (argv.length === 0) return check();
  if (argv.length === 1 && argv[0] === '--record-none') {
    const plain = check();
    if (plain.code !== 3) throw new Stop(2, [RECORD_NONE_REFUSED], 'stderr');
    writeFileSync(join(process.cwd(), CONFIG_FILE), noneRecord());
    return new Stop(0, ['mutation: none']);
  }
  throw new Stop(2, [USAGE], 'stderr');
}

function check() {
  const config = readConfig(process.cwd());
  let warning;
  switch (config.kind) {
    case 'none':
      return new Stop(0, ['warning: mutation: Mutation Config is none', 'mutation: none']);
    case 'addon': {
      const root = process.cwd();
      const found = resolveAddon(root, config.addon);
      if (!found) {
        warning = `add-on '${config.addon}' is not installed`;
        break;
      }
      const { ids } = readStack(root);
      if (!ids.includes(found.stack)) {
        const shown = ids.length === 0 ? 'none' : ids.join(', ');
        warning = `add-on '${config.addon}' is for stack '${found.stack}' but Stack: is '${shown}'`;
        break;
      }
      return new Stop(0, [`mutation: ${config.addon} (${found.stack})`]);
    }
    case 'missing':
      warning = `no Mutation Config at ${CONFIG_FILE}`;
      break;
    default:
      warning = `Mutation Config is invalid - ${config.detail}`;
  }
  return new Stop(3, [`warning: mutation: ${warning}`, `mutation: skipped - ${warning}`]);
}

let result;
try {
  result = run(process.argv.slice(2));
} catch (err) {
  if (!(err instanceof Stop)) throw err;
  result = err;
}
const text = result.lines.map((l) => `${l}\n`).join('');
(result.stream === 'stderr' ? process.stderr : process.stdout).write(text);
process.exitCode = result.code;
