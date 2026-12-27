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
import { REVIEW, SCOPE } from './landing-audit-core.mjs';
import { cardSection } from './lint-exception-core.mjs';
import { fromRoot } from './lint-paths.mjs';
import { LINT_CONFIG_FILE, stopLines } from './lint-run.mjs';
import { hunksOf, oldLine, touches } from './review-scope-core.mjs';

const USAGE = 'usage: node review-exceptions.mjs <sweep <slug> <PNN>|refix <slug> <pre-fix>|merge <slug> <merge>>';
const HERE = dirname(fileURLToPath(import.meta.url));

const git = (args) => spawnSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

function mustGit(args) {
  const res = git(args);
  if (res.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${res.error?.message ?? res.stderr.trim()}`);
  return res.stdout;
}

const commitOf = (ref) => mustGit(['rev-parse', '--verify', '--end-of-options', `${ref}^{commit}`]).trim();

// The newest commit of the branch that carries a `Review` trailer of the Phase under the Product's scope, or null.
function lastRound(slug, phase) {
  const log = mustGit(['log', '--no-show-signature', '--format=%H%x1f%s%x1f%B%x1e', 'main..HEAD', '--']);
  for (const commit of log.split('\x1e')) {
    const [sha, subject = '', body = ''] = commit.split('\x1f');
    if (SCOPE.exec(subject)?.[1] !== slug) continue;
    if (body.split(/\r?\n/).some((line) => REVIEW.exec(line)?.[1] === phase)) return sha.trim();
  }
  return null;
}

// The commit that the last round saw, or null when no round judged the exceptions.
function judgedCommit(verb, slug, target) {
  let sha;
  if (verb === 'sweep') sha = lastRound(slug, target);
  else sha = commitOf(verb === 'refix' ? target : `${target}^1`);
  if (sha === null || git(['cat-file', '-e', `${sha}:${LINT_CONFIG_FILE}`]).status !== 0) return null;
  return sha;
}

// The section of the Card that the `judged` commit of a sweep blocked, or '': the exceptions that the round before
// that commit reported were neither fixed nor kept.
function blockedSection(judged, slug, phase) {
  const subject = mustGit(['log', '-1', '--no-show-signature', '--format=%s', judged, '--']).trim();
  const card = new RegExp(`^docs\\(${slug}\\): block (S\\d+)$`).exec(subject)?.[1];
  if (card === undefined) return '';
  const phaseFile = git(['show', `${judged}:.workflow/plans/${slug}/phase-${phase.slice(1)}.md`]);
  return phaseFile.status === 0 ? (cardSection(phaseFile.stdout, card) ?? '') : '';
}

// Whether `section` names `<file>:<line>` with no digit after it.
function names(section, file, line) {
  const literal = `${file}:${line}`.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`${literal}(?!\\d)`).test(section);
}

// The entries that changed since the `judged` commit or that the blocked Card names; all without that commit.
function unjudged(entries, verb, slug, target) {
  const judged = judgedCommit(verb, slug, target);
  if (judged === null) return entries;
  const section = verb === 'sweep' ? blockedSection(judged, slug, target) : '';
  return entries.filter((entry) => {
    const file = fromRoot(entry.file);
    // The flags override user config and attributes that would hide or reshape lines.
    const diff = [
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
    const hunks = hunksOf(mustGit([...diff, judged, 'HEAD', '--', file]));
    return touches(hunks, entry) || names(section, file, oldLine(hunks, entry.line));
  });
}

const oneLine = (text) => text.replace(/\s+/g, ' ').trim();

function exceptionLine({ file, line, rules, reason }) {
  const named = rules.length > 0 ? rules.join(',') : '(no rule)';
  return `Lint Exception: ${fromRoot(file)}:${line} - ${named} - ${oneLine(reason ?? '') || '(no reason)'}`;
}

const print = (lines) => process.stdout.write(lines.map((line) => `${line}\n`).join(''));

function run(argv) {
  const root = process.cwd();
  if (!existsSync(join(root, LINT_CONFIG_FILE))) return 0;
  const [verb, slug, target] = argv;
  const slugOk = /^[a-z0-9][a-z0-9-]*$/.test(slug ?? '');
  const targetOk =
    verb === 'sweep' ? /^P\d{2,}$/.test(target ?? '') : (verb === 'refix' || verb === 'merge') && Boolean(target);
  if (!(argv.length === 3 && slugOk && targetOk)) {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }

  const scope = spawnSync(process.execPath, [join(HERE, 'review-scope.mjs'), ...argv], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (scope.error) throw scope.error;
  if (scope.status !== 0) {
    process.stdout.write(scope.stdout);
    process.stderr.write(scope.stderr);
    return scope.status ?? 1;
  }
  const paths = scope.stdout
    .split('\n')
    .flatMap((line) => (line.startsWith('file: ') ? [line.slice('file: '.length)] : []));

  const outcome = branchExceptions(root, mustGit(['merge-base', 'main', 'HEAD']).trim(), paths);
  if (outcome === null) return 0;
  if (outcome.stopped !== undefined) {
    print(stopLines(outcome, 'pull-work', slug));
    return 3;
  }
  const unplanned = outcome.entries.filter((entry) => !entry.planned);
  print(unjudged(unplanned, verb, slug, target).map(exceptionLine));
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = run(process.argv.slice(2));
  } catch (err) {
    process.stderr.write(`review-exceptions: ${err.message}\n`);
    process.exitCode = 1;
  }
}
