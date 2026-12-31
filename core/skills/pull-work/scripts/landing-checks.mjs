// Landing checks: prints the final-check lines of R207 for the Working Branch from the local records. Read-only.
// Exit 0: lines on stdout, or none. Exit 2: usage on stderr.
// Usage: node landing-checks.mjs   (run from the repository root)
// The decisions are those of landing-command-core.mjs; this script gives it the repository and the records as `port`.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { landingCommand } from './landing-command-core.mjs';
import { modifiedProducts, productState } from './land.mjs';
import { readRecord } from './phase-record.mjs';

// The text of a file, or null when it cannot be read.
function readText(path) {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return null;
  }
}

// The first-parent commits of HEAD, newest first.
function chainOfHead() {
  const res = spawnSync('git', ['rev-list', '--first-parent', 'HEAD'], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (res.status !== 0) throw new Error(`git rev-list failed: ${res.stderr.trim()}`);
  return res.stdout.split(/\r?\n/).filter((sha) => sha !== '');
}

const port = {
  products: () => modifiedProducts().map(productState),
  chain: chainOfHead,
  read: readText,
  readRecord,
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { code, stdout, stderr } = landingCommand(process.argv.slice(2), port);
  process.stderr.write(stderr);
  process.stdout.write(stdout);
  process.exitCode = code;
}
