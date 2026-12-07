// Stands in for the StrykerJS CLI. Records that it started, writes the canned
// mutation-testing-report-schema JSON, prints the canned log text, and exits.
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
appendFileSync(join(here, 'started.txt'), 'run\n');
const canned = JSON.parse(readFileSync(join(here, 'canned.json'), 'utf8'));
if (canned.report) {
  mkdirSync('reports/mutation', { recursive: true });
  writeFileSync('reports/mutation/mutation.json', JSON.stringify(canned.report));
}
if (canned.stdout) process.stdout.write(canned.stdout);
process.exitCode = canned.exit ?? 0;
