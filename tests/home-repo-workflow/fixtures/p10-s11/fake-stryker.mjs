// Stands in for the StrykerJS CLI. Like StrykerJS 10.1.1, it splits the `--mutate` value on
// every comma and logs `Glob pattern "<p>" did not result in any files.` for each entry that
// does not start with `!` and matches no file. It records that it started and the entries it
// received, writes the canned mutation-testing-report-schema JSON, and exits.
import { appendFileSync, globSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
appendFileSync(join(here, 'started.txt'), 'run\n');

const argv = process.argv.slice(2);
const at = argv.indexOf('--mutate');
const entries = at >= 0 ? argv[at + 1].split(',') : [];
writeFileSync(join(here, 'mutate.json'), JSON.stringify(entries));
for (const entry of entries) {
  if (entry.startsWith('!')) continue;
  let matches = [];
  try {
    matches = globSync(entry, { cwd: process.cwd() });
  } catch {
    matches = [];
  }
  if (matches.length === 0) process.stdout.write(`WARN Glob pattern "${entry}" did not result in any files.\n`);
}

const canned = JSON.parse(readFileSync(join(here, 'canned.json'), 'utf8'));
if (canned.report) {
  mkdirSync('reports/mutation', { recursive: true });
  writeFileSync('reports/mutation/mutation.json', JSON.stringify(canned.report));
}
process.exitCode = canned.exit ?? 0;
