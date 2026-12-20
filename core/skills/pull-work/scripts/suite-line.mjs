// Checks a phase `Gate` suite line and `Harness` run command against the splittable rules of R170.
// Read-only: it reads the phase file and tests whether paths exist, writes nothing, and runs no git.
// Exit 0: both lines pass. Exit 1: a line fails. Exit 2: usage on stderr. Exit 3: stop line.
// Usage: node suite-line.mjs check <slug> <PNN>   (run from the repository root)
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { headerLines, readRun, readSuite } from './suite-line-core.mjs';

const USAGE = 'usage: node suite-line.mjs check <slug> <PNN>';

const stop = (text) => ({ code: 3, line: `suite-line: ${text}` });

function check(slug, phase) {
  const file = `.workflow/plans/${slug}/phase-${phase.slice(1)}.md`;
  if (!existsSync(file)) return stop(`no phase file ${file}`);
  const { suite, run, marker } = headerLines(readFileSync(file, 'utf8'));
  if (suite === null) return stop(`no Gate suite line in ${file}`);
  const exists = (path) => existsSync(path);
  const out = [];
  let failed = false;
  if (marker !== null) out.push(`Sibling deferral off: ${marker}`);
  else {
    const result = readSuite(suite, { exists });
    if (!result.ok) {
      failed = true;
      out.push(`Suite line not splittable: ${result.reason}`);
      if (result.corrected !== null) out.push(`Corrected: ${result.corrected}`);
    }
  }
  const result = run === null ? { ok: false, reason: 'no run line', corrected: null } : readRun(run, { exists });
  if (!result.ok) {
    failed = true;
    out.push(`Harness run line not usable: ${result.reason}`);
    if (result.corrected !== null) out.push(`Corrected: ${result.corrected}`);
  }
  if (out.length === 0) out.push('Suite and run lines: ok');
  return { code: failed ? 1 : 0, line: out.join('\n') };
}

function runCli(argv) {
  const [verb, slug, phase, ...extra] = argv;
  const ok = verb === 'check' && extra.length === 0 && /^[a-z0-9][a-z0-9-]*$/.test(slug ?? '') && /^P\d{2,}$/.test(phase ?? '');
  return ok ? check(slug, phase) : { code: 2 };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { code, line } = runCli(process.argv.slice(2));
  if (code === 2) process.stderr.write(`${USAGE}\n`);
  else process.stdout.write(`${line}\n`);
  process.exitCode = code;
}
