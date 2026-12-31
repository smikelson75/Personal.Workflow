// Checks one Card's uncommitted changes against its Files and the plan's Oracle, or reverts them.
// Never stages, commits, or touches .workflow/ (paths under the plan's folder are always ignored).
// Check mode: `Oracle changed: <path>` lines, then `outside Files: <path>` lines, each group sorted;
//   any line exits 1, none exits 0.
// --revert: restores every changed path that is not ignored to HEAD (untracked paths are deleted),
//   prints `reverted: <path>` per path, sorted. A nested Git repository (or a path that is one, or
//   holds one) is never restored or deleted: it is only unstaged, and prints `Left in place: <path>/`
//   after the reverted lines, sorted. Exits 1 when any path is left in place, else 0. A file moved out of
//   an ignored path goes back to where it was; when that place is taken, the moved file is deleted.
//   A file moved into an ignored path stays there, and only its old path is restored.
// Exit 2: a usage line, or an unknown Card, on stderr.
// Usage: node card-check.mjs <slug> <SNN> [--revert]   (run from the repository root)
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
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
  const res = spawnSync('git', args, { encoding: 'utf8', maxBuffer: Infinity });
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

// True when HEAD holds `path` itself; a folder of HEAD at that path does not count.
function inHead(path) {
  const res = git(['cat-file', '-t', `HEAD:${path}`], { allowFail: true });
  return res.status === 0 && res.stdout.trim() !== 'tree';
}

// The lstat of `path`, or null when nothing stands there, also when a file stands at a folder above it.
function statAt(path) {
  try {
    return lstatSync(path);
  } catch (err) {
    if (err.code === 'ENOENT' || err.code === 'ENOTDIR') return null;
    throw err;
  }
}

// True when something that is not a folder stands at `path`.
const isFileAt = (path) => statAt(path)?.isDirectory() === false;

const unstagePath = (path) => git(['update-index', '--force-remove', '--', path]);

// Restores one path to HEAD: tracked paths through git restore, paths absent from HEAD are
// unstaged, and deleted unless a folder stands there.
function revertPath(path) {
  if (inHead(path)) {
    git(['restore', '--source=HEAD', '--staged', '--worktree', '--', `:(literal)${path}`]);
    return;
  }
  unstagePath(path);
  if (isFileAt(path)) rmSync(path, { force: true });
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

// Splits the status entries into what a revert does. A rename is two changed paths, each judged on its
// own; when only its original path is ignored (another running Card's file or the plan folder), it is a
// move-back, which keeps the file's content instead of deleting it. `paths` are all other paths to revert.
function revertWork(entries, ignored, { repos, ignoreCase }) {
  const moves = [];
  const paths = [];
  for (const { path, source } of entries) {
    const movesBack = source !== null && ignored(source) && !ignored(path) && !touchesNested(path, repos, ignoreCase);
    if (movesBack) moves.push({ path, source });
    else paths.push(...[path, source].filter((each) => each !== null && !ignored(each)));
  }
  return { moves, paths };
}

// Moves a file or symlink itself; copies it only when the Git folder is on another device.
function moveFile(from, to) {
  try {
    renameSync(from, to);
  } catch (err) {
    if (err.code !== 'EXDEV') throw err;
    cpSync(from, to, { verbatimSymlinks: true, preserveTimestamps: true });
    rmSync(from);
  }
}

// Takes a move-back's file away from its new path to `slot` and drops that path from the index. When no
// file stands there any more, the staged content is written below `slot` instead. `cacheInfo` is the
// index entry for the source, or null.
function takeAway({ path, source }, slot) {
  const record = git(['ls-files', '-s', '-z', '--', `:(literal)${path}`]).stdout.split('\0')[0];
  const [mode, sha] = record.split(' ');
  const cacheInfo = record === '' ? null : `${mode},${sha},${source}`;
  let file = null;
  if (isFileAt(path)) {
    file = slot;
    moveFile(path, file);
  } else if (cacheInfo !== null) {
    git(['checkout-index', `--prefix=${slot}/`, '--', path]);
    file = `${slot}/${path}`;
  }
  unstagePath(path);
  return { path, source, file, cacheInfo };
}

function holdsFile(dir) {
  return readdirSync(dir, { withFileTypes: true }).some(
    (entry) => !entry.isDirectory() || holdsFile(`${dir}/${entry.name}`),
  );
}

// True when a file can be put at `source` without a change to anything that stands on disk.
function isFree(source, { repos, ignoreCase }) {
  const places = source.split('/').map((_, i, parts) => parts.slice(0, i + 1).join('/'));
  if (touchesNested(source, repos, ignoreCase) || places.some((place) => existsSync(`${place}/.git`))) return false;
  if (places.slice(0, -1).some(isFileAt)) return false;
  const stat = statAt(source);
  return stat === null || (stat.isDirectory() && !holdsFile(source));
}

const indexPaths = () => git(['ls-files', '-z']).stdout.split('\0').filter(Boolean);

// Puts a taken file at its source. When the source is not free, the file is dropped, and the index entry
// of the source goes back to HEAD unless the index holds a path that takes its place.
function putBack({ source, file, cacheInfo }, nested) {
  if (!isFree(source, nested)) {
    const others = indexPaths().filter((path) => path !== source);
    if (!touchesNested(source, others, nested.ignoreCase)) {
      git(['reset', '-q', 'HEAD', '--', `:(literal)${source}`]);
    }
    if (file !== null) rmSync(file, { force: true });
    return;
  }
  mkdirSync(dirname(source), { recursive: true });
  // A free source holds at most empty folders.
  rmSync(source, { recursive: true, force: true });
  if (file !== null) moveFile(file, source);
  if (cacheInfo !== null && !indexPaths().includes(source)) {
    git(['update-index', '--add', '--replace', '--cacheinfo', cacheInfo]);
  }
}

// A new folder inside the Git folder for the files that are taken away.
function asideFolder() {
  const gitDir = git(['rev-parse', '--absolute-git-dir']).stdout.trim();
  return toSlash(mkdtempSync(join(gitDir, 'card-revert-')));
}

// Reverts all changes that are not ignored into `out`: first every move-back's file is taken away, then
// every path that HEAD does not hold is removed, then the taken files are put at their sources, last every
// path that HEAD holds is restored. On a file system that ignores case, a later removal or move-back of a
// case variant would take a file that was just restored. After an error, the files that are not yet put
// back stay in the folder inside the Git folder.
function revertAll(entries, ignored, nested, out) {
  const { moves, paths } = revertWork(entries, ignored, nested);
  const held = new Set(paths.filter(inHead));
  const aside = moves.length > 0 ? asideFolder() : null;
  const taken = moves.map((move, i) => takeAway(move, `${aside}/${i}`));
  for (const path of paths.filter((each) => !held.has(each))) revertOne(path, nested, out);
  for (const move of taken) {
    putBack(move, nested);
    out.reverted.push(move.path);
  }
  for (const path of held) revertOne(path, nested, out);
  if (aside !== null) rmSync(aside, { recursive: true, force: true });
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
    revertAll(entries, ignored, nested, out);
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
    oracleChanged.push(
      ...diff
        .filter(Boolean)
        .map(toSlash)
        .filter((path) => !ignored(path)),
    );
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
