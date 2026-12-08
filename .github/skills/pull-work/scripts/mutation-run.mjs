// Reads a phase Gate's mutation line and prints the Brief line; runs no gate script yet.
// Exit 0: pass or skipped. Exit 1: stop (stdout). Exit 2: usage or a missing item, on stderr
//   (from S08, exit 2 also means survivors, with stdout).
// Usage: node mutation-run.mjs <slug> <PNN>   (run from the repository root)
import { existsSync, readFileSync } from 'node:fs';
import { readConfig } from './mutation-contract.mjs';

const USAGE = 'usage: node mutation-run.mjs <slug> <PNN>';
const PLANS = '.workflow/plans';

class Stop {
  constructor(code, lines, stream = 'stdout') {
    this.code = code;
    this.lines = lines;
    this.stream = stream;
  }
}

function parseArgs(argv) {
  const [slug, phase, ...extra] = argv;
  const valid =
    slug !== undefined && !slug.startsWith('-') && phase !== undefined && /^P\d+$/.test(phase) && extra.length === 0;
  if (!valid) throw new Stop(2, [USAGE], 'stderr');
  return { slug, number: phase.slice(1).padStart(2, '0') };
}

// The value of the first `- mutation:` line after the `- **Gate:**` line, or null.
function mutationValue(text) {
  const lines = text.split(/\r?\n/);
  const gate = lines.findIndex((line) => line.startsWith('- **Gate:**'));
  if (gate === -1) return null;
  for (const line of lines.slice(gate + 1)) {
    const match = /^\s*- mutation:\s*(.*)$/.exec(line);
    if (match) return match[1].replace(/`/g, '').trim();
  }
  return null;
}

function run(argv) {
  const { slug, number } = parseArgs(argv);
  const file = `${PLANS}/${slug}/phase-${number}.md`;
  if (!existsSync(file)) throw new Stop(2, [`phase file not found: ${file}`], 'stderr');
  const value = mutationValue(readFileSync(file, 'utf8'));
  if (value === null) throw new Stop(2, [`no Gate mutation line in ${file}`], 'stderr');

  if (value === 'none') return ['Mutation: none'];
  if (value.startsWith('skipped - ')) return [`Mutation: ${value}`];
  if (value.startsWith('unsupported for ')) return [`Mutation: skipped - ${value}`];

  const config = readConfig(process.cwd());
  if (config.kind === 'none') return ['Mutation: skipped - Mutation Config is none'];
  throw new Stop(1, ['Mutation stopped: gate run is not implemented']);
}

try {
  const lines = run(process.argv.slice(2));
  process.stdout.write(`${lines.join('\n')}\n`);
  process.exitCode = 0;
} catch (err) {
  if (!(err instanceof Stop)) throw err;
  const out = err.stream === 'stderr' ? process.stderr : process.stdout;
  out.write(`${err.lines.join('\n')}\n`);
  process.exitCode = err.code;
}
