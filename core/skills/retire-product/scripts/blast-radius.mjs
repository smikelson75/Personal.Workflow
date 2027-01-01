// Read-only blast-radius planner for /retire-product: validates preconditions, sorts R#s/suites/docs, and scans
// leftover references. Every decision is in `blast-radius-plan-core.mjs`; `blast-radius-port.mjs` reads the repository.
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { planRetirement } from './blast-radius-plan-core.mjs';
import { retirementPort } from './blast-radius-port.mjs';

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const out = planRetirement(process.argv.slice(2), retirementPort());
    process.stdout.write(out.stdout);
    process.stderr.write(out.stderr);
    process.exitCode = out.code;
  } catch (err) {
    process.stderr.write(`${err.message}\n`);
    process.exitCode = 1;
  }
}
