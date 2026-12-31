// Review exceptions: prints the unplanned Lint Exceptions in the files of a `Review` scope, without those that an
// earlier round of the Phase judged and kept and that did not change. Read-only apart from what review-scope.mjs does.
// Exit 0: `Lint Exception:` lines, none without a Lint Config. Exit 2: usage on stderr. Exit 3: stop lines. Any other
// stop or exit code of review-scope.mjs is passed on.
// Usage: node review-exceptions.mjs <sweep <slug> <PNN>|refix <slug> <pre-fix>|merge <slug> <merge>>   (run from the repository root)
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { branchExceptions } from './branch-exceptions.mjs';
import { LINT_CONFIG_FILE } from './lint-stop-core.mjs';
import { reviewExceptions } from './review-exceptions-core.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));

const git = (args) => spawnSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

function mustGit(args) {
  const res = git(args);
  if (res.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${res.error?.message ?? res.stderr.trim()}`);
  return res.stdout;
}

const commitOf = (ref) => mustGit(['rev-parse', '--verify', '--end-of-options', `${ref}^{commit}`]).trim();

function commits() {
  const log = mustGit(['log', '--no-show-signature', '--format=%H%x1f%s%x1f%B%x1e', 'main..HEAD', '--']);
  return log.split('\x1e').map((commit) => {
    const [sha, subject = '', body = ''] = commit.split('\x1f');
    return { sha: sha.trim(), subject, body };
  });
}

function scope(args) {
  const res = spawnSync(process.execPath, [join(HERE, 'review-scope.mjs'), ...args], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (res.error) throw res.error;
  return { status: res.status, stdout: res.stdout, stderr: res.stderr };
}

function textAt(sha, path) {
  const res = git(['show', `${sha}:${path}`]);
  return res.status === 0 ? res.stdout : null;
}

function diff(sha, path) {
  // The flags override user config and attributes that would hide or reshape lines.
  const args = [
    '--literal-pathspecs',
    'diff',
    '-U0',
    '--inter-hunk-context=0',
    '--text',
    '--no-renames',
    '--no-color',
    '--no-ext-diff',
    '--no-textconv',
    '--src-prefix=a/',
    '--dst-prefix=b/',
  ];
  return mustGit([...args, sha, 'HEAD', '--', path]);
}

function repository(root) {
  return {
    hasConfig: () => existsSync(join(root, LINT_CONFIG_FILE)),
    scope,
    branchExceptions: (base, paths) => branchExceptions(root, base, paths),
    mergeBase: () => mustGit(['merge-base', 'main', 'HEAD']).trim(),
    commitOf,
    commits,
    holdsConfig: (sha) => git(['cat-file', '-e', `${sha}:${LINT_CONFIG_FILE}`]).status === 0,
    subjectOf: (sha) => mustGit(['log', '-1', '--no-show-signature', '--format=%s', sha, '--']).trim(),
    textAt,
    diff,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { code, stdout, stderr } = reviewExceptions(process.argv.slice(2), repository(process.cwd()));
    process.stdout.write(stdout);
    process.stderr.write(stderr);
    process.exitCode = code;
  } catch (err) {
    process.stderr.write(`review-exceptions: ${err.message}\n`);
    process.exitCode = 1;
  }
}
