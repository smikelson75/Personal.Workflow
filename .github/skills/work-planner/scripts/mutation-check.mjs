#!/usr/bin/env node
// Reports the Mutation Config state. Exit 0: no question due; exit 3: a question is due
// (line 2 is the default recorded line); exit 2: usage error on stderr.
// Usage: node mutation-check.mjs [--record-none]   (run from the repository root)
import { CONFIG_FILE, readConfig } from '../../pull-work/scripts/mutation-contract.mjs';

const USAGE = 'usage: node mutation-check.mjs [--record-none]';

class Stop {
  constructor(code, lines, stream = 'stdout') {
    this.code = code;
    this.lines = lines;
    this.stream = stream;
  }
}

function run(argv) {
  // --record-none is not implemented yet; it is a usage error until then.
  if (argv.length > 0) throw new Stop(2, [USAGE], 'stderr');

  const config = readConfig(process.cwd());
  let warning;
  switch (config.kind) {
    case 'none':
      return new Stop(0, ['warning: mutation: Mutation Config is none', 'mutation: none']);
    case 'addon':
      return new Stop(0, [`mutation: ${config.addon} (unresolved)`]);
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
