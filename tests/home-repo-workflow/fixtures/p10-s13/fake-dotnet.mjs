// Fake `dotnet` for p10-s13. Env: SHIM_CALLS (append one line per call), SHIM_BUILD_FAIL=1,
// SHIM_REPORT (canned Stryker.NET report path), SHIM_LOG (text printed by `stryker`).
import { appendFileSync, copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
if (process.env.SHIM_CALLS) appendFileSync(process.env.SHIM_CALLS, `${args[0]}\n`);

if (args[0] === 'build') {
  if (process.env.SHIM_BUILD_FAIL === '1') {
    console.log('Calc.cs(3,9): error CS1002: ; expected');
    process.exit(1);
  }
  console.log('Build succeeded.');
  process.exit(0);
}
if (args[0] === 'stryker') {
  const out = args[args.indexOf('--output') + 1];
  mkdirSync(join(out, 'reports'), { recursive: true });
  if (process.env.SHIM_REPORT) copyFileSync(process.env.SHIM_REPORT, join(out, 'reports', 'mutation-report.json'));
  console.log(process.env.SHIM_LOG ? readFileSync(process.env.SHIM_LOG, 'utf8') : 'Stryker.NET finished.');
  process.exit(0);
}
console.error(`fake dotnet: unsupported ${args.join(' ')}`);
process.exit(64);
