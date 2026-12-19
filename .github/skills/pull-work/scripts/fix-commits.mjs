// Names the fix commits made since the previous Gate pass of a Phase, oldest first.
// Read-only: it runs one `git log` and writes nothing.
// Exit 0: one line per fix commit, or nothing. Exit 1: git failed. Exit 2: usage on stderr.
// Usage: node fix-commits.mjs <slug> <PNN>   (run from the repository root)
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { selectFixCommits } from './fix-commits-core.mjs';

const USAGE = 'usage: node fix-commits.mjs <slug> <PNN>';

export function readCommits() {
  const out = execFileSync('git', ['log', '--reverse', '--format=%H%x1f%s', 'HEAD'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 64 * 1024 * 1024,
  });
  return out
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => {
      const [sha, subject] = line.split('\x1f');
      return { sha, subject };
    });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  const [slug, phase] = argv;
  if (argv.length !== 2 || !/^[a-z0-9][a-z0-9-]*$/.test(slug) || !/^P\d{2,}$/.test(phase)) {
    process.stderr.write(`${USAGE}\n`);
    process.exitCode = 2;
  } else {
    try {
      for (const line of selectFixCommits(readCommits(), slug, phase)) process.stdout.write(`${line}\n`);
    } catch (err) {
      process.stderr.write(`fix-commits: ${err.stderr?.trim() || err.message}\n`);
      process.exitCode = 1;
    }
  }
}
