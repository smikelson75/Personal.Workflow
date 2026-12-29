// Pure reading of the unit suites' imports and of the survivors, the Node arguments of
// one unit suite, the log lines for left-out suites, and the StrykerJS configuration,
// for mutation-gate.mjs and suite-check.mjs.
import { posix } from 'node:path';

// The suites that import at least one of the files, sorted.
export function importingSuites(files, importsBySuite) {
  return [...importsBySuite]
    .filter(([, imported]) => files.some((file) => imported.has(file)))
    .map(([suite]) => suite)
    .sort();
}

const REQUIRE_FLAGS = new Set(['-r', '--require']);

// The arguments that run one unit suite with no mutant active: tap.nodeArgs without
// the entries for the StrykerJS hook file, and with the suite as the test file.
export function suiteArgs(nodeArgs, suitePath) {
  const args = [];
  for (const arg of Array.isArray(nodeArgs) ? nodeArgs : []) {
    if (!String(arg).includes('{{hookFile}}')) args.push(String(arg));
    else if (REQUIRE_FLAGS.has(args.at(-1))) args.pop();
  }
  if (!args.some((arg) => arg.includes('{{testFile}}'))) return [...args, suitePath];
  return args.map((arg) => arg.replaceAll('{{testFile}}', () => suitePath));
}

// The files that a suite outside leftOut imports, and the files that only left-out
// suites import. The imported paths are already folded.
export function splitLeftOut(files, importsBySuite, leftOut, fold) {
  const kept = [...importsBySuite].filter(([suite]) => !leftOut.has(suite)).map(([, imported]) => imported);
  const stays = (file) => kept.some((imported) => imported.has(fold(file)));
  return { files: files.filter(stays), notMutated: files.filter((file) => !stays(file)) };
}

// The log lines that name each left-out suite, then each file that is not mutated.
export function leftOutLines(leftOut, notMutated) {
  return [
    ...[...leftOut.keys()].sort().map((suite) => `stryker-node-esm: left out ${suite} - ${leftOut.get(suite)}`),
    ...[...notMutated].sort().map((file) => `stryker-node-esm: not mutated ${file} - only left-out suites import it`),
  ];
}

const CONCURRENCY_PERCENT = /^([1-9]\d?|100)%$/;
const MAX_WORKERS = 8;

// The StrykerJS worker count for a configured concurrency (undefined counts as "50%")
// on a host with `host` CPUs: at most 8, at most the host count, at least 1. Returns
// null when the configured value is not a positive integer or a "1%" to "100%" string.
export function workerCount(concurrency, host) {
  const value = concurrency === undefined ? '50%' : concurrency;
  if (Number.isInteger(value) && value > 0) return Math.max(1, Math.min(MAX_WORKERS, host, value));
  if (typeof value !== 'string') return null;
  const match = CONCURRENCY_PERCENT.exec(value);
  if (!match) return null;
  const config = Math.max(1, Math.floor((Number(match[1]) * host) / 100));
  return Math.max(1, Math.min(MAX_WORKERS, host, config));
}

// The id of the first survivor whose diff is missing or empty, else null.
export function missingReplacement(survivors) {
  const found = survivors.find(({ diff }) => typeof diff !== 'string' || diff === '');
  return found ? found.id : null;
}

// StrykerJS splits --mutate on ',' and matches each entry as a glob. Each glob
// character is wrapped in a class so it matches itself, and each ',' becomes '?'
// so it is not a separator. Backslash escapes do not work in StrykerJS.
export function globEntry(path) {
  return path.replace(/[[\]*?{}(),]/g, (c) => (c === ',' ? '?' : `[${c}]`));
}

// The glob for one test file in tap.testFiles. Each glob character is wrapped in a class
// as in globEntry, but each ',' becomes the class [^ -+--\uffff], which matches only a ','.
// globEntry writes '?' there, and '?' also matches other characters, so the entry would
// match a file that differs only at the comma (for example 'a-b' for 'a,b'). The class
// leaves out every character from the space on except the comma. globEntry keeps '?' for
// --mutate, whose results are pinned.
function testGlobEntry(path) {
  return path.replace(/[[\]*?{}()]|,/g, (c) => (c === ',' ? '[^ -+--\uffff]' : `[${c}]`));
}

// The files that at least one of the glob patterns matches.
export function listedTests(patterns, files) {
  const globs = (Array.isArray(patterns) ? patterns : [])
    .filter((pattern) => typeof pattern === 'string')
    .map((pattern) => posix.normalize(pattern));
  return files.filter((file) => globs.some((glob) => posix.matchesGlob(file, glob)));
}

// The configuration that StrykerJS gets: the project's, with tap.testFiles naming
// exactly the test files. The top-level testFiles key is left out, because StrykerJS
// would limit the first run to it.
export function strykerConfig(config, testFiles) {
  const result = { ...config, tap: { ...config.tap, testFiles: testFiles.map(testGlobEntry) } };
  delete result.testFiles;
  return result;
}
