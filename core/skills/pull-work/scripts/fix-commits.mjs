// Reads the commits of HEAD, oldest first, for `selectFixCommits`. Read-only: it runs one `git log`.
import { execFileSync } from 'node:child_process';

export function readCommits() {
  const out = execFileSync('git', ['log', '--no-show-signature', '--reverse', '--format=%H%x1f%s', 'HEAD'], {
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
