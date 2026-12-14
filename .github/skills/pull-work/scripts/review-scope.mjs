// Review scope library: decides whether a Phase is a code Phase and lists the files each Review Lens reads.
// Read-only: it never writes a file and never changes git state.
// Exit 0: `file:` lines and the scope line. Exit 2: usage on stderr. Exit 3: stop line. Exit 4: no lens runs.
// Usage: node review-scope.mjs <sweep <slug> <PNN>|refix <slug> <pre-fix>|merge <slug> <merge>>   (run from the repository root)
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { git } from './branch.mjs';
import { codeSpans } from './gate-core.mjs';

const USAGE = 'usage: node review-scope.mjs <sweep <slug> <PNN>|refix <slug> <pre-fix>|merge <slug> <merge>>';
const CODE_KIND = /^- \*\*Kind:\*\*\s*`?(build|fix|setup)\b/;
const FILES_LABEL = '- **Files:**';

// A stop (exit 3) or a run with no lens (exit 4): one line for stdout.
class ScopeStop extends Error {
  constructor(code, line) {
    super(line);
    this.code = code;
  }
}

const stopped = (reason) => new ScopeStop(3, `Review scope stopped: ${reason}`);
const noLens = (reason) => new ScopeStop(4, `Review scope: ${reason}`);

const backticked = (text) => codeSpans(text);

// The backticked paths on the plan's `- Oracle:` line.
export function oraclePaths(planText) {
  const line = planText.split(/\r?\n/).find((l) => l.startsWith('- Oracle:'));
  return line === undefined ? [] : backticked(line);
}

// True for a path under `.workflow/` or equal to or under an Oracle path.
export function excluded(path, oracle) {
  if (path.startsWith('.workflow/')) return true;
  return oracle.some((root) => {
    const base = root.replace(/\/+$/, '');
    return path === base || path.startsWith(`${base}/`);
  });
}

// The paths a `- **Files:**` line creates or edits, backticked or bare.
function writtenPaths(filesLine) {
  return filesLine
    .slice(FILES_LABEL.length)
    .split(';')
    .flatMap((part) => {
      const match = /^\s*(?:create|edit)\s+(.+)$/.exec(part);
      if (match === null) return [];
      const quoted = backticked(match[1]);
      if (quoted.length > 0) return quoted;
      return match[1].split(',').map((item) => item.trim().split(/\s+/)[0]).filter(Boolean);
    });
}

// True when a build, fix, or setup Card creates or edits a path that is not excluded.
export function codePhase(phaseText, oracle) {
  return phaseText
    .split(/^(?=## )/m)
    .filter((section) => /^## S\d+\b/.test(section))
    .some((section) => {
      const lines = section.split(/\r?\n/);
      if (!lines.some((line) => CODE_KIND.test(line))) return false;
      return lines
        .filter((line) => line.startsWith(FILES_LABEL))
        .flatMap(writtenPaths)
        .some((path) => !excluded(path, oracle));
    });
}

function mustGit(args) {
  const res = git(args);
  if (res.status !== 0) throw stopped(res.stderr.trim().replace(/\s*\r?\n\s*/g, ' ') || `git ${args[0]} failed`);
  return res.stdout;
}

// -z keeps names unquoted.
const names = (args) => mustGit([...args, '-z']).split('\0').filter(Boolean);

// The commit sha of a ref given on the command line; never read as a git option.
const commitOf = (ref) => mustGit(['rev-parse', '--verify', '--end-of-options', `${ref}^{commit}`]).trim();

function readPlanFile(slug, name) {
  try {
    return readFileSync(`.workflow/plans/${slug}/${name}`, 'utf8');
  } catch (err) {
    throw stopped(err.message);
  }
}

function sweepScope(slug, phase, oracle) {
  if (!codePhase(readPlanFile(slug, `phase-${phase.slice(1)}.md`), oracle)) throw noLens('not a code Phase');
  return { range: 'main...HEAD', paths: names(['diff', '--name-only', 'main...HEAD']) };
}

// Commits reachable from main arrived by a merge, so only the branch's own commits count.
function refixScope(preFix) {
  const commits = mustGit(['rev-list', '--no-merges', `${commitOf(preFix)}..HEAD`, '--not', 'main'])
    .split(/\r?\n/)
    .filter(Boolean);
  const paths = commits.flatMap((commit) => names(['diff-tree', '--no-commit-id', '--name-only', '-r', commit]));
  return { range: `${preFix}..HEAD`, paths };
}

// What the merge brought in that still differs from main.
function mergeScope(merge) {
  const sha = commitOf(merge);
  const merged = names(['diff', '--name-only', `${sha}^1`, sha]);
  const differing = new Set(names(['diff', '--name-only', 'main..HEAD']));
  return { range: 'main..HEAD', paths: merged.filter((path) => differing.has(path)) };
}

function scopeLines(verb, slug, target) {
  const head = git(['symbolic-ref', '-q', '--short', 'HEAD']);
  if (head.status !== 0 || head.stdout.trim() === 'main') throw stopped('not on a Working Branch');
  const oracle = oraclePaths(readPlanFile(slug, 'plan.md'));
  let scope;
  if (verb === 'sweep') scope = sweepScope(slug, target, oracle);
  else if (verb === 'refix') scope = refixScope(target);
  else scope = mergeScope(target);
  const files = [...new Set(scope.paths)].filter((path) => !excluded(path, oracle)).sort();
  if (files.length === 0) throw noLens('no changed files');
  return [...files.map((path) => `file: ${path}`), `Review scope: ${scope.range} (${files.length} files)`];
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  const [verb, slug, target] = argv;
  const slugOk = /^[a-z0-9][a-z0-9-]*$/.test(slug ?? '');
  const targetOk = verb === 'sweep' ? /^P\d{2,}$/.test(target ?? '') : (verb === 'refix' || verb === 'merge') && Boolean(target);
  if (!(argv.length === 3 && slugOk && targetOk)) {
    process.stderr.write(`${USAGE}\n`);
    process.exitCode = 2;
  } else {
    try {
      process.stdout.write(`${scopeLines(verb, slug, target).join('\n')}\n`);
    } catch (err) {
      if (err instanceof ScopeStop) {
        process.stdout.write(`${err.message}\n`);
        process.exitCode = err.code;
      } else {
        process.stderr.write(`${err.message}\n`);
        process.exitCode = 1;
      }
    }
  }
}
