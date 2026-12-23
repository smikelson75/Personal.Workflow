// Checks one Card's uncommitted changes against its Files and the plan's Oracle, or reverts them.
// Never stages, commits, or touches .workflow/ (paths under the plan's folder are always ignored).
// Check mode: `Oracle changed: <path>` lines, then `outside Files: <path>` lines, each group sorted;
//   any line exits 1, none exits 0.
// --revert: restores every changed path that is not ignored to HEAD (untracked paths are deleted),
//   prints `reverted: <path>` per path, sorted. A nested Git repository (or a path that is one, or
//   holds one) is never restored or deleted: it is only unstaged, and prints `Left in place: <path>/`
//   after the reverted lines, sorted. Exits 1 when any path is left in place, else 0.
// Exit 2: a usage line, or an unknown Card, on stderr.
// Usage: node card-check.mjs <slug> <SNN> [--revert]   (run from the repository root)
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { codeSpans, foldPath, touchesNested } from './gate-core.mjs';

const USAGE = 'usage: node card-check.mjs <slug> <SNN> [--revert]';
const PLANS = '.workflow/plans';

class Stop {
  constructor(code, lines, stream = 'stdout') {
    this.code = code;
    this.lines = lines;
    this.stream = stream;
  }
}

const readIfExists = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : null);
const toSlash = (path) => path.replace(/\\/g, '/');
const sorted = (paths) => [...new Set(paths)].sort();

function git(args, { allowFail = false } = {}) {
  const res = spawnSync('git', args, { encoding: 'utf8' });
  if (res.error) throw res.error;
  if (res.status !== 0 && !allowFail) throw new Error(`git ${args.join(' ')} failed: ${res.stderr.trim()}`);
  return res;
}

function parseArgs(argv) {
  const [slug, id, flag, ...extra] = argv;
  const valid =
    slug !== undefined &&
    !slug.startsWith('-') &&
    id !== undefined &&
    /^S\d+$/.test(id) &&
    (flag === undefined || flag === '--revert') &&
    extra.length === 0;
  if (!valid) throw new Stop(2, [USAGE], 'stderr');
  return { slug, id, revert: flag === '--revert' };
}

// The plan's phase-NN.md file names, highest number first.
function phaseFiles(slug) {
  const dir = `${PLANS}/${slug}`;
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .map((name) => /^phase-(\d+)\.md$/.exec(name))
    .filter((match) => match !== null)
    .sort((a, b) => Number(b[1]) - Number(a[1]))
    .map((match) => `${dir}/${match[0]}`);
}

// The lines of the `## SNN - ` section in the highest-numbered phase file that has it, or null.
function cardLines(slug, id) {
  for (const file of phaseFiles(slug)) {
    const text = readFileSync(file, 'utf8');
    let current = null;
    for (const line of text.split(/\r?\n/)) {
      if (/^## /.test(line)) {
        if (current !== null) return current;
        if (line.startsWith(`## ${id} - `)) current = [];
      } else if (current !== null) {
        current.push(line);
      }
    }
    if (current !== null) return current;
  }
  return null;
}

const backticked = (line) => codeSpans(line).map((span) => toSlash(span));

// The backticked paths on a card's `- **Files:**` line; `none` yields no paths.
function filesOf(lines) {
  return lines.filter((line) => line.startsWith('- **Files:**')).flatMap(backticked);
}

function matches(path, entries, ignoreCase) {
  const target = foldPath(path, ignoreCase);
  return entries.some((entry) => {
    const bare = foldPath(entry, ignoreCase);
    return target === bare || (bare.endsWith('/') && target.startsWith(bare));
  });
}

function underAny(path, roots) {
  return roots.some((root) => {
    const base = root.replace(/\/+$/, '');
    return path === base || path.startsWith(`${base}/`);
  });
}

// The plan.md header line value starting `- <label>:`, or null.
function planLine(planText, label) {
  if (planText === null) return null;
  return planText.split(/\r?\n/).find((line) => line.startsWith(`- ${label}:`)) ?? null;
}

// Card IDs whose plan.md slice row status is `in progress`.
function inProgressIds(planText) {
  if (planText === null) return [];
  return planText
    .split(/\r?\n/)
    .map((line) => /^\|\s*(S\d+)\s*\|.*\|\s*in progress\s*\|\s*$/s.exec(line))
    .filter((match) => match !== null)
    .map((match) => match[1]);
}

// Changed paths from git status, each { path, untracked, source } (source: a rename's original path).
// -z keeps names unquoted; a rename or copy entry is followed by its original path.
function changedEntries() {
  const fields = git(['status', '--porcelain', '-z', '--untracked-files=all']).stdout.split('\0');
  if (fields[fields.length - 1] === '') fields.pop();
  const entries = [];
  for (let i = 0; i < fields.length; i += 1) {
    const field = fields[i];
    const code = field.slice(0, 2);
    const entry = { path: toSlash(field.slice(3)), untracked: code === '??', source: null };
    if (/[RC]/.test(code)) {
      i += 1;
      if (code.includes('R')) entry.source = toSlash(fields[i]);
    }
    entries.push(entry);
  }
  return entries;
}

function inHead(path) {
  return git(['cat-file', '-e', `HEAD:${path}`], { allowFail: true }).status === 0;
}

// Restores one path to HEAD: tracked paths through git restore, paths absent from HEAD are
// unstaged and deleted.
function revertPath(path) {
  if (inHead(path)) {
    git(['restore', '--source=HEAD', '--staged', '--worktree', '--', `:(literal)${path}`]);
    return;
  }
  git(['rm', '-q', '-f', '--cached', '--ignore-unmatch', '--', `:(literal)${path}`]);
  rmSync(path, { force: true });
}

// `path` spelled as its folders are named on disk; a status path may carry the index's case instead.
function onDisk(path) {
  const found = [];
  for (const part of path.split('/')) {
    const names = readdirSync(found.length === 0 ? '.' : found.join('/'));
    const variant = () => names.find((name) => foldPath(name, true) === foldPath(part, true));
    found.push(names.includes(part) ? part : (variant() ?? part));
  }
  return found.join('/');
}

// Stripped paths of the changed entries (rename sources included) that are nested Git repositories:
// a status path ending in `/`, or a path with a `.git` file or folder inside it. With `ignoreCase`,
// one folder reached by two spellings is listed once, as named on disk.
function nestedRepos(entries, ignoreCase) {
  const paths = entries.flatMap((entry) => (entry.source === null ? [entry.path] : [entry.path, entry.source]));
  const nested = paths.filter((path) => path.endsWith('/') || existsSync(`${path.replace(/\/+$/, '')}/.git`));
  const bare = nested.map((path) => path.replace(/\/+$/, ''));
  const spelled = ignoreCase ? bare.map(onDisk) : bare;
  return [...new Map(spelled.map((path) => [foldPath(path, ignoreCase), path])).values()];
}

// Reverts one non-ignored path into `out`. A path that touches a nested repository is only unstaged,
// so its files stay; a nested repository itself is recorded as left in place.
function revertOne(path, { repos, ignoreCase }, out) {
  if (!touchesNested(path, repos, ignoreCase)) {
    revertPath(path);
    out.reverted.push(path);
    return;
  }
  const bare = path.replace(/\/+$/, '');
  git(['reset', '-q', 'HEAD', '--', `:(literal)${bare}`]);
  const repo = repos.find((entry) => foldPath(entry, ignoreCase) === foldPath(bare, ignoreCase));
  if (repo !== undefined) out.left.push(repo);
}

// Reverts one status entry into `out`. A rename is two changed paths, each judged on its own; when only
// its original path is ignored (another running Card's file or the plan folder), the file is moved back
// with its content instead of being deleted.
function revertEntry(entry, ignored, nested, out) {
  const newIgnored = ignored(entry.path);
  if (entry.source === null) {
    if (!newIgnored) revertOne(entry.path, nested, out);
    return;
  }
  const sourceIgnored = ignored(entry.source);
  if (newIgnored && sourceIgnored) return;
  if (newIgnored) {
    revertOne(entry.source, nested, out);
    return;
  }
  if (sourceIgnored) {
    if (touchesNested(entry.path, nested.repos, nested.ignoreCase)) {
      revertOne(entry.path, nested, out);
      return;
    }
    git(['mv', '-f', '--', entry.path, entry.source]);
    out.reverted.push(entry.path);
    return;
  }
  revertOne(entry.path, nested, out);
  revertOne(entry.source, nested, out);
}

function cardCheck(argv) {
  const { slug, id, revert } = parseArgs(argv);
  const top = git(['rev-parse', '--show-toplevel'], { allowFail: true });
  if (top.status === 0) process.chdir(top.stdout.trim());

  const own = cardLines(slug, id);
  if (own === null) throw new Stop(2, [`No Card ${id} in ${PLANS}/${slug}/.`], 'stderr');
  const files = filesOf(own);

  const planText = readIfExists(`${PLANS}/${slug}/plan.md`);
  const others = inProgressIds(planText)
    .filter((other) => other !== id)
    .flatMap((other) => filesOf(cardLines(slug, other) ?? []));
  const planDir = `${PLANS}/${slug}/`;
  const ignoreCase = git(['config', '--bool', 'core.ignorecase'], { allowFail: true }).stdout.trim() === 'true';
  const ignored = (path) => path.startsWith(planDir) || matches(path, others, ignoreCase);

  const entries = changedEntries();

  if (revert) {
    const nested = { repos: nestedRepos(entries, ignoreCase), ignoreCase };
    const out = { reverted: [], left: [] };
    for (const entry of entries) revertEntry(entry, ignored, nested, out);
    const lines = [
      ...sorted(out.reverted).map((path) => `reverted: ${path}`),
      ...sorted(out.left).map((path) => `Left in place: ${path}/`),
    ];
    return { code: out.left.length > 0 ? 1 : 0, lines };
  }

  // A rename changes both its new path and its original path.
  const changed = entries
    .flatMap((entry) => (entry.source === null ? [entry.path] : [entry.path, entry.source]))
    .filter((path) => !ignored(path));
  const oracleLine = planLine(planText, 'Oracle');
  const oracle = oracleLine === null ? [] : backticked(oracleLine);
  const oracleChanged = changed.filter((path) => underAny(path, oracle));
  const lockedLine = planLine(planText, 'Tests locked');
  const locked = lockedLine === null ? null : /`([0-9a-f]{7,40})`/i.exec(lockedLine);
  if (locked !== null && oracle.length > 0) {
    const diff = git(['diff', '--name-only', '-z', locked[1], '--', ...oracle]).stdout.split('\0');
    oracleChanged.push(...diff.filter(Boolean).map(toSlash).filter((path) => !ignored(path)));
  }
  const oracleSet = new Set(oracleChanged);
  const outside = changed.filter((path) => !oracleSet.has(path) && !matches(path, files, ignoreCase));

  const lines = [
    ...sorted(oracleChanged).map((path) => `Oracle changed: ${path}`),
    ...sorted(outside).map((path) => `outside Files: ${path}`),
  ];
  return { code: lines.length > 0 ? 1 : 0, lines };
}

try {
  const result = cardCheck(process.argv.slice(2));
  if (result.lines.length > 0) process.stdout.write(`${result.lines.join('\n')}\n`);
  process.exitCode = result.code;
} catch (err) {
  if (!(err instanceof Stop)) throw err;
  const out = err.stream === 'stderr' ? process.stderr : process.stdout;
  if (err.lines.length > 0) out.write(`${err.lines.join('\n')}\n`);
  process.exitCode = err.code;
}
