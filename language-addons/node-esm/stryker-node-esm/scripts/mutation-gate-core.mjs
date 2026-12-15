// Pure reading of the unit suites' imports and of the survivors, for mutation-gate.mjs.

// The suites that import at least one of the files, sorted.
export function importingSuites(files, importsBySuite) {
  return [...importsBySuite]
    .filter(([, imported]) => files.some((file) => imported.has(file)))
    .map(([suite]) => suite)
    .sort();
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
