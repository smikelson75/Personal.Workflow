// Writes mutation.workflow.json at the repository root (the current directory) so that only
// `addon` and `args` are set; other keys are the Developer's and are kept.
// Usage: node mutation-config.mjs [--config <path>] [--replace]
// Exit codes: 0 written or unchanged, 2 bad arguments, 3 the file is not a JSON object
// (its text and a `parse problem:` line are printed; nothing is written unless --replace).
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { mergeConfig } from './mutation-config-core.mjs';

const FILE = 'mutation.workflow.json';
const USAGE = 'usage: node mutation-config.mjs [--config <path>] [--replace]';

function parseArgs(argv) {
  const opts = { config: 'stryker.config.json', replace: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === '--replace') {
      opts.replace = true;
    } else if (arg === '--config' && next !== undefined && next !== '' && !next.startsWith('--')) {
      opts.config = next;
      i += 1;
    } else {
      return null;
    }
  }
  return opts;
}

const opts = parseArgs(process.argv.slice(2));
if (opts === null) {
  process.stderr.write(`${USAGE}\n`);
  process.exit(2);
}

const text = existsSync(FILE) ? readFileSync(FILE, 'utf8') : null;
const args = ['--config', opts.config];
const result = mergeConfig(text, args);

if (result.problem !== undefined && !opts.replace) {
  const shown = text.endsWith('\n') ? text : `${text}\n`;
  process.stdout.write(`${shown}parse problem: ${result.problem}\n`);
  process.exit(3);
}

const fresh = result.problem !== undefined ? mergeConfig(null, args) : result;
if (fresh.changed) {
  writeFileSync(FILE, `${JSON.stringify(fresh.data, null, 2)}\n`);
  process.stdout.write(`${FILE} written\n`);
} else {
  process.stdout.write(`${FILE} unchanged\n`);
}
process.exit(0);
