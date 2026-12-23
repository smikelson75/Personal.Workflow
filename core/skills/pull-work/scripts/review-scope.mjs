// Review scope library: decides whether a Phase is a code Phase and lists the files each Review Lens reads.
// Formatting commits are left out of the range: it can then write unreferenced Git objects and changes nothing else
// (no ref, index, or working file; its temporary files are in the OS temp folder and are deleted).
// Exit 0: `file:` lines, any `Review part:` lines, and the scope line. Exit 2: usage on stderr. Exit 3: stop line. Exit 4: no lens runs.
// Usage: node review-scope.mjs <sweep <slug> <PNN>|refix <slug> <pre-fix>|merge <slug> <merge>>   (run from the repository root)
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { git } from './branch.mjs';
import { isFormatSubject } from './lint-core.mjs';
import {
  MARKER_SIZE,
  codePhase,
  excluded,
  formatCase,
  oraclePaths,
  sameContent,
  settleOverlap,
  trustsMerge,
} from './review-scope-core.mjs';

const USAGE = 'usage: node review-scope.mjs <sweep <slug> <PNN>|refix <slug> <pre-fix>|merge <slug> <merge>>';

// A stop (exit 3) or a run with no lens (exit 4): one line for stdout.
class ScopeStop extends Error {
  constructor(code, line) {
    super(line);
    this.code = code;
  }
}

const stopped = (reason) => new ScopeStop(3, `Review scope stopped: ${reason}`);
const noLens = (reason) => new ScopeStop(4, `Review scope: ${reason}`);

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

// Git with Buffers in and out, for file content.
function rawGit(args, options = {}) {
  const res = spawnSync('git', args, { maxBuffer: 1 << 30, ...options });
  if (res.error) throw res.error;
  return res;
}

function mustRawGit(args, options) {
  const res = rawGit(args, options);
  if (res.status !== 0) throw stopped(res.stderr.toString().trim().replace(/\s*\r?\n\s*/g, ' ') || `git ${args[0]} failed`);
  return res.stdout;
}

function inTempDir(work) {
  const dir = mkdtempSync(join(tmpdir(), 'review-scope-'));
  try {
    return work(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// { mode, data } of a file in a commit or tree, or null when the path is absent.
function fileAt(rev, path) {
  const key = `${rev}\0${path}`;
  if (!fileAtKey.has(key)) fileAtKey.set(key, readFileAt(rev, path));
  return fileAtKey.get(key);
}

function readFileAt(rev, path) {
  // `-z` must stand before `--`, so `names` cannot add it here.
  const entry = mustGit(['ls-tree', '-z', rev, '--', path])
    .split('\0')
    .map((row) => /^(\d+) blob ([0-9a-f]+)\t(.*)$/s.exec(row))
    .find((match) => match !== null && match[3] === path);
  return entry === undefined ? null : { mode: entry[1], data: mustRawGit(['cat-file', 'blob', entry[2]]) };
}

// The commit sha of the first parent of `sha`, cached per run.
function parentOf(sha) {
  if (!parentByKey.has(sha)) parentByKey.set(sha, commitOf(`${sha}^`));
  return parentByKey.get(sha);
}

const dataOf = (file) => (file === null ? null : file.data);

// `git merge-file`: { status, stdout }. Status 0 is clean, 1 to 127 counts the conflicts, anything else is an error.
function mergeFile(current, base, other) {
  return inTempDir((dir) => {
    const inputs = [current, base, other].map((data, i) => {
      const file = join(dir, ['current', 'base', 'other'][i]);
      writeFileSync(file, data);
      return file;
    });
    return rawGit(['merge-file', '-p', '--diff3', `--marker-size=${MARKER_SIZE}`, ...inputs]);
  });
}

// The merge of current, start, and after by the overlap rule. Absent or binary content keeps current.
function mergeOverlap(current, start, after) {
  if (current === null || start === null) return current;
  const res = mergeFile(current.data, start.data, after.data);
  if (res.status === 0) return { mode: current.mode, data: res.stdout };
  if (!(res.status >= 1 && res.status <= 127)) return current;
  return { mode: current.mode, data: settleOverlap(res.stdout, current.data, after.data) };
}

// The non-merge commits of a range that ends at `end`, oldest first.
function commitsOf(end, preFix) {
  const range = preFix === null ? [`main..${end}`] : [`${preFix}..${end}`, '--not', 'main'];
  const log = mustGit(['log', '--no-show-signature', '--no-merges', '--topo-order', '--reverse', '--format=%H %s', ...range, '--']);
  return log
    .split(/\r?\n/)
    .filter(Boolean)
    .map((row) => {
      const space = row.indexOf(' ');
      return { sha: row.slice(0, space), formatting: isFormatSubject(row.slice(space + 1)) };
    });
}

// Per-run caches, cleared at the start of each scope run: the formatting commits by end, and comparisonFile by
// (base, end, path). Without them the recursion in comparisonFile repeats the same Git calls about 2^k times.
// changedBy, fileAt, and the parent of a commit are cached too, so each Git read runs once per run.
const formattingByEnd = new Map();
const comparisonByKey = new Map();
const changedByKey = new Map();
const fileAtKey = new Map();
const parentByKey = new Map();

function changedBy(sha, ...filter) {
  const key = [sha, ...filter].join('\0');
  if (!changedByKey.has(key)) {
    changedByKey.set(key, names(['diff-tree', '--no-commit-id', '--name-only', '-r', ...filter, sha]));
  }
  return changedByKey.get(key);
}

const mergeBase = (end) => mustGit(['merge-base', 'main', end]).trim();

function formattingOf(end, preFix) {
  const key = `${preFix ?? ''}\0${end}`;
  if (!formattingByEnd.has(key)) {
    formattingByEnd.set(key, commitsOf(end, preFix).filter((commit) => commit.formatting));
  }
  return formattingByEnd.get(key);
}

// The file at `path` in the comparison base of the range that ends at `end`: the content of `base` with the
// formatting commits of the range applied. `parts` are the branch's own changes made before a formatting commit.
function comparisonFile(ctx, base, end, path) {
  const key = `${base}\0${end}\0${path}`;
  if (!comparisonByKey.has(key)) {
    comparisonByKey.set(key, computeComparisonFile(ctx, base, end, path));
  }
  return comparisonByKey.get(key);
}

function computeComparisonFile(ctx, base, end, path) {
  let current = fileAt(base, path);
  const parts = [];
  const formatting = formattingOf(end, ctx.preFix);
  for (const { sha } of formatting) {
    if (!changedBy(sha, '--diff-filter=M').includes(path)) continue;
    const parent = parentOf(sha);
    const before = fileAt(parent, path);
    const after = fileAt(sha, path);
    const step = formatCase(dataOf(current), dataOf(before), dataOf(after));
    if (step === 'keep') continue;
    if (step === 'take') {
      current = after;
      continue;
    }
    // `start` comes from the range ended at the parent, so it holds no `main` change that was merged later.
    const start = comparisonFile(ctx, ctx.preFix ?? mergeBase(parent), parent, path).file;
    if (current !== null) {
      const res = mergeFile(current.data, before.data, after.data);
      if (trustsMerge(res.status, dataOf(start), dataOf(before))) {
        current = { mode: current.mode, data: res.stdout };
        continue;
      }
    }
    if (!sameContent(dataOf(start), dataOf(before))) parts.push({ sha, parent, path, start });
    current = sameContent(dataOf(current), dataOf(start)) ? after : mergeOverlap(current, start, after);
  }
  return { file: current, parts };
}

// Writes the tree of `base` with the given files replaced (null removes a path), through a temporary index.
function writeTree(base, files) {
  return inTempDir((dir) => {
    const env = { ...process.env, GIT_INDEX_FILE: join(dir, 'index') };
    mustRawGit(['read-tree', base], { env });
    for (const [path, file] of files) {
      if (file === null) {
        mustRawGit(['update-index', '--force-remove', '--', path], { env });
      } else {
        const sha = mustRawGit(['hash-object', '-w', '--no-filters', '--stdin'], { input: file.data }).toString().trim();
        mustRawGit(['update-index', '--add', '--cacheinfo', `${file.mode},${sha},${path}`], { env });
      }
    }
    return mustRawGit(['write-tree'], { env }).toString().trim();
  });
}

// The comparison base of a range without its formatting commits: { tree, parts }, or null when no formatting
// commit changes a path that is not excluded. Then nothing is written and the plain range stands.
function formattedBase(ctx, commits, base) {
  const formatting = commits.filter((commit) => commit.formatting);
  const own = (path) => !excluded(path, ctx.oracle);
  if (!formatting.some(({ sha }) => changedBy(sha).some(own))) return null;
  const paths = [...new Set(formatting.flatMap(({ sha }) => changedBy(sha, '--diff-filter=M')))].filter(own).sort();
  const results = paths.map((path) => ({ path, ...comparisonFile(ctx, base(), 'HEAD', path) }));
  const tree = writeTree(base(), results.map(({ path, file }) => [path, file]));
  const order = formatting.map((commit) => commit.sha);
  // Paths are already sorted, and the sort is stable: commit order, then path order.
  const parts = results.flatMap((result) => result.parts).sort((a, b) => order.indexOf(a.sha) - order.indexOf(b.sha));
  return { tree, parts };
}

// The `Review part:` line of a part: `<from>` is the parent's tree with `start` at the path.
function partLine({ parent, path, start }) {
  return `Review part: ${writeTree(parent, [[path, start]])}..${parent} -- ${path}`;
}

const differing = (tree) => names(['diff', '--name-only', tree, 'HEAD']);

function sweepScope(slug, phase, oracle) {
  if (!codePhase(readPlanFile(slug, `phase-${phase.slice(1)}.md`), oracle)) throw noLens('not a code Phase');
  const formatted = formattedBase({ oracle, preFix: null }, commitsOf('HEAD', null), () => mergeBase('HEAD'));
  if (formatted === null) return { range: 'main...HEAD', paths: names(['diff', '--name-only', 'main...HEAD']) };
  const { tree, parts } = formatted;
  return { range: `${tree}..HEAD`, paths: [...differing(tree), ...parts.map((part) => part.path)], parts };
}

// Commits reachable from main arrived by a merge, so only the branch's own commits count.
function refixScope(preFix, oracle) {
  const sha = commitOf(preFix);
  const commits = commitsOf('HEAD', sha);
  const formatted = formattedBase({ oracle, preFix: sha }, commits, () => sha);
  const paths = commits.filter((commit) => !commit.formatting).flatMap((commit) => changedBy(commit.sha));
  if (formatted === null) return { range: `${preFix}..HEAD`, paths };
  return { range: `${formatted.tree}..HEAD`, paths, parts: formatted.parts };
}

// What the merge brought in that still differs from main.
function mergeScope(merge, oracle) {
  const sha = commitOf(merge);
  const merged = names(['diff', '--name-only', `${sha}^1`, sha]);
  const formatted = formattedBase({ oracle, preFix: null }, commitsOf('HEAD', null), () => commitOf('main'));
  const parts = formatted?.parts ?? [];
  const kept = new Set([
    ...(formatted === null ? names(['diff', '--name-only', 'main..HEAD']) : differing(formatted.tree)),
    ...parts.map((part) => part.path),
  ]);
  const range = formatted === null ? 'main..HEAD' : `${formatted.tree}..HEAD`;
  return { range, paths: merged.filter((path) => kept.has(path)), parts };
}

function scopeLines(verb, slug, target) {
  formattingByEnd.clear();
  comparisonByKey.clear();
  changedByKey.clear();
  fileAtKey.clear();
  parentByKey.clear();
  const head = git(['symbolic-ref', '-q', '--short', 'HEAD']);
  if (head.status !== 0 || head.stdout.trim() === 'main') throw stopped('not on a Working Branch');
  const oracle = oraclePaths(readPlanFile(slug, 'plan.md'));
  let scope;
  if (verb === 'sweep') scope = sweepScope(slug, target, oracle);
  else if (verb === 'refix') scope = refixScope(target, oracle);
  else scope = mergeScope(target, oracle);
  const files = [...new Set(scope.paths)].filter((path) => !excluded(path, oracle)).sort();
  if (files.length === 0) throw noLens('no changed files');
  const parts = (scope.parts ?? []).filter((part) => files.includes(part.path));
  return [
    ...files.map((path) => `file: ${path}`),
    ...parts.map(partLine),
    `Review scope: ${scope.range} (${files.length} files)`,
  ];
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
