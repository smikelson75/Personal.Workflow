// Names the next end-of-Phase step from Git, the Plan, and the local record. Read-only.
// Exit 0: one `Step:` line. Exit 2: usage on stderr. Exit 3: stop line.
// Usage: node phase-step.mjs <slug> <PNN>   (run from the repository root)
// The decisions are those of phase-step-command-core.mjs; this script gives it the repository and the record as `port`.
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { readRecord, standingFor } from './phase-record.mjs';
import { phaseStepCommand } from './phase-step-command-core.mjs';

const PLANS = '.workflow/plans';

function git(...args) {
  const result = spawnSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return result.status === 0 ? result.stdout : null;
}

function readText(path) {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return null;
  }
}

// The commits since `main` as `{ sha, subject }`, or null when git cannot list them.
function commitsSinceMain() {
  const log = git('log', '--topo-order', '--format=%H%x1f%s', 'main..HEAD');
  if (log === null) return null;
  return log
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [sha, subject] = line.split('\x1f');
      return { sha, subject };
    });
}

const port = {
  read: readText,
  planSlugs: () => readdirSync(PLANS),
  commits: commitsSinceMain,
  atRev: (rev, path) => git('show', `${rev}:${path}`),
  ignoresCase: () => git('config', '--bool', 'core.ignorecase')?.trim() === 'true',
  readRecord,
  standing: standingFor,
};

const { code, stdout, stderr } = phaseStepCommand(process.argv.slice(2), port);
process.stderr.write(stderr);
process.stdout.write(stdout);
process.exitCode = code;
