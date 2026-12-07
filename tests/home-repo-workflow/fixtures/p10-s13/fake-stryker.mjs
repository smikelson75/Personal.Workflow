// Stands in for the StrykerJS CLI. Like StrykerJS 10.1.1, it splits the `--mutate` value on
// every comma, resolves each entry as a glob (node:fs globSync, minimatch semantics like
// StrykerJS's file matcher), and logs `Glob pattern "<p>" did not result in any files.` for each
// entry that matches no file. It records that it started and the entries it received, writes a
// mutation-testing-report-schema JSON in which every matched file has three killed mutants, and
// exits 0.
import { appendFileSync, globSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
appendFileSync(join(here, 'started.txt'), 'run\n');

const argv = process.argv.slice(2);
const at = argv.indexOf('--mutate');
const entries = at >= 0 ? argv[at + 1].split(',') : [];
writeFileSync(join(here, 'mutate.json'), JSON.stringify(entries));

const mutated = new Set();
for (const entry of entries) {
  let matches = [];
  try {
    matches = globSync(entry, { cwd: process.cwd() });
  } catch {
    matches = [];
  }
  if (matches.length === 0) process.stdout.write(`WARN Glob pattern "${entry}" did not result in any files.\n`);
  for (const m of matches) mutated.add(m.replaceAll('\\', '/'));
}

const report = {
  schemaVersion: '1',
  thresholds: { high: 80, low: 60 },
  files: {},
  testFiles: { 'tests/unit/total.test.js': { tests: [{ id: '1', name: 't' }] } },
};
for (const file of [...mutated].sort()) {
  const mutants = [];
  for (let id = 1; id <= 3; id += 1) {
    mutants.push({
      id: String(id),
      mutatorName: 'ConditionalExpression',
      status: 'Killed',
      location: { start: { line: id, column: 1 }, end: { line: id, column: 5 } },
    });
  }
  report.files[file] = { language: 'javascript', source: '', mutants };
}
mkdirSync('reports/mutation', { recursive: true });
writeFileSync('reports/mutation/mutation.json', JSON.stringify(report));
process.exitCode = 0;
