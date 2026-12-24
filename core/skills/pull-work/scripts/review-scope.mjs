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
  objectsOf,
  oraclePaths,
  rawChanges,
  sameContent,
  settleOverlap,
  treeEntries,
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

// [id, data] of each named object, in order, from one `cat-file`; a missing object stops the run.
function readObjects(objects) {
  const out = mustRawGit(['cat-file', '--batch'], { input: objects.map((name) => `${name}\n`).join('') });
  return objectsOf(out).map(([id, data]) => {
    if (data === null) throw stopped(`missing object ${id}`);
    return [id, data];
  });
}

// Reads the blobs that are not yet cached.
function loadBlobs(ids) {
  const wanted = [...new Set(ids)].filter((id) => !blobById.has(id));
  if (wanted.length === 0) return;
  for (const [id, data] of readObjects(wanted)) blobById.set(id, data);
}

// { mode, data } of a `{ mode, id }` entry, or null when the path is absent.
function fileOf(entry) {
  if (entry === null) return null;
  loadBlobs([entry.id]);
  return { mode: entry.mode, data: blobById.get(entry.id) };
}

// The files of a base commit, as a Map from path to { mode, id }. A submodule is not a file.
function baseFiles(rev) {
  if (!baseFilesByRev.has(rev)) {
    const rows = mustRawGit(['ls-tree', '-r', '-z', rev]).toString().split('\0');
    const files = rows
      .map((row) => /^(\d+) blob ([0-9a-f]+)\t(.*)$/s.exec(row))
      .filter((match) => match !== null)
      .map((match) => [match[3], { mode: match[1], id: match[2] }]);
    baseFilesByRev.set(rev, new Map(files));
  }
  return baseFilesByRev.get(rev);
}

// The most revisions for one `rev-parse`, to stay within the command line limit of Windows.
const REVS_PER_CALL = 500;

// The commit sha of the first parent of a formatting commit; all of them are read at the first call.
function parentOf(sha) {
  if (!parentByKey.has(sha)) {
    const shas = headRange.commits.filter((c) => c.formatting && c.parents.length > 0).map((c) => c.sha);
    for (let i = 0; i < shas.length; i += REVS_PER_CALL) {
      const batch = shas.slice(i, i + REVS_PER_CALL);
      const rows = mustRawGit(['rev-parse', ...batch.map((id) => `${id}^`)]).toString().split(/\r?\n/);
      batch.forEach((id, n) => parentByKey.set(id, rows[n]));
    }
  }
  return parentByKey.get(sha);
}

const dataOf = (file) => (file === null ? null : file.data);

// `git merge-file`: { status, stdout }. Status 0 is clean, 1 to 127 counts the conflicts, anything else is an error.
function mergeFile(current, base, other) {
  const key = [current, base, other].map((data) => data.toString('base64')).join('\0');
  if (!mergeByContent.has(key)) {
    mergeByContent.set(key, inTempDir((dir) => {
      const inputs = [current, base, other].map((data, i) => {
        const file = join(dir, ['current', 'base', 'other'][i]);
        writeFileSync(file, data);
        return file;
      });
      return rawGit(['merge-file', '-p', '--diff3', `--marker-size=${MARKER_SIZE}`, ...inputs]);
    }));
  }
  return mergeByContent.get(key);
}

// The merge of current, start, and after by the overlap rule. Absent or binary content keeps current.
function mergeOverlap(current, start, after) {
  if (current === null || start === null) return current;
  const res = mergeFile(current.data, start.data, after.data);
  if (res.status === 0) return { mode: current.mode, data: res.stdout };
  if (!(res.status >= 1 && res.status <= 127)) return current;
  return { mode: current.mode, data: settleOverlap(res.stdout, current.data, after.data) };
}

// The commits of a range that ends at `end`, oldest first, merges included.
function logOf(end, preFix) {
  const range = preFix === null ? [`main..${end}`] : [`${preFix}..${end}`, '--not', 'main'];
  const format = '--format=%H%x09%P%x09%s';
  return mustRawGit(['log', '--no-show-signature', '--topo-order', '--reverse', format, ...range, '--'])
    .toString()
    .split(/\r?\n/)
    .filter(Boolean)
    .map((row) => {
      const [sha, parents, ...subject] = row.split('\t');
      return { sha, parents: parents.split(' ').filter(Boolean), formatting: isFormatSubject(subject.join('\t')) };
    });
}

const notMerge = (commit) => commit.parents.length < 2;

// { linear, commits } of the range that ends at HEAD: its non-merge commits, and whether it holds no merge.
function headOf(preFix) {
  if (headRange === null) {
    const all = logOf('HEAD', preFix);
    headRange = { linear: all.every(notMerge), commits: all.filter(notMerge) };
  }
  return headRange;
}

// The non-merge commits of a range that ends at `end`. In a range with no merge they are one chain, so the range of
// an earlier commit is the start of that chain.
function commitsOf(end, preFix) {
  const { linear, commits } = headOf(preFix);
  if (end === 'HEAD') return commits;
  if (linear) return commits.slice(0, commits.findIndex((commit) => commit.sha === end) + 1);
  return logOf(end, preFix).filter(notMerge);
}

// Per-run caches, cleared at the start of each scope run: the formatting commits by end, and comparisonFile by
// (base, end, path). Without them the recursion in comparisonFile repeats the same Git calls about 2^k times.
// The HEAD range, its changes and parents, the base files, and the blobs are cached too, so each Git read runs once.
const formattingByEnd = new Map();
const comparisonByKey = new Map();
const baseFilesByRev = new Map();
const blobById = new Map();
const parentByKey = new Map();
const mergeBaseByEnd = new Map();
const mergeByContent = new Map();
let headRange = null;
let changesBySha = null;

// The changes of a commit of the HEAD range; all of them are read at the first call.
function changedBy(sha) {
  if (changesBySha === null) {
    const input = headRange.commits.map((commit) => `${commit.sha}\n`).join('');
    const out = mustRawGit(['diff-tree', '--stdin', '-r', '-z', '--raw'], { input });
    changesBySha = new Map(rawChanges(out.toString()));
  }
  return changesBySha.get(sha) ?? [];
}

const pathsOf = (sha) => changedBy(sha).map((change) => change.path);
const modifiedBy = (sha) => changedBy(sha).filter((change) => change.status === 'M');

// Called only without a pre-fix. In a range with no merge, every end has the merge base of HEAD.
function mergeBase(end) {
  const at = headOf(null).linear ? 'HEAD' : end;
  if (!mergeBaseByEnd.has(at)) mergeBaseByEnd.set(at, mustGit(['merge-base', 'main', at]).trim());
  return mergeBaseByEnd.get(at);
}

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
  let current = fileOf(baseFiles(base).get(path) ?? null);
  const parts = [];
  const formatting = formattingOf(end, ctx.preFix);
  for (const { sha } of formatting) {
    const change = modifiedBy(sha).find((entry) => entry.path === path);
    if (change === undefined) continue;
    const parent = parentOf(sha);
    const before = fileOf(change.before);
    const after = fileOf(change.after);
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

// Writes each content as a blob with one `hash-object`; returns the IDs in the same order.
function writeBlobs(contents) {
  if (contents.length === 0) return [];
  return inTempDir((dir) => {
    const rows = contents.map((data, i) => {
      const file = join(dir, String(i));
      writeFileSync(file, data);
      return `${file}\n`;
    });
    const out = mustRawGit(['hash-object', '-w', '--no-filters', '--stdin-paths'], { input: rows.join('') });
    return out.toString().split(/\r?\n/).filter(Boolean);
  });
}

// Applies the edits of a folder node that name its own entries: `id` is null for a removal, which leaves a folder.
function editEntries({ entries, edits }) {
  for (const { names: [name, ...rest], path, mode, id } of edits) {
    if (rest.length > 0) continue;
    const isFolder = entries.get(name)?.type === 'tree';
    if (id === null) {
      if (!isFolder) entries.delete(name);
    } else if (isFolder) throw stopped(`a folder stands where a file is needed: ${path}`);
    else entries.set(name, { mode, type: 'blob', id });
  }
}

// The folder nodes below `folder` that its other edits reach.
function subFolders(folder) {
  const deeper = new Map();
  for (const edit of folder.edits) {
    const [name, ...rest] = edit.names;
    if (rest.length === 0) continue;
    if (!deeper.has(name)) deeper.set(name, []);
    deeper.get(name).push({ ...edit, names: rest });
  }
  return [...deeper].flatMap(([name, edits]) => {
    const entry = folder.entries.get(name);
    if (entry?.type === 'tree') return [{ parent: folder, name, source: entry.id, edits }];
    const added = edits.find((edit) => edit.id !== null);
    if (added === undefined) return [];
    if (entry !== undefined) throw stopped(`a file stands where a folder is needed: ${added.path}`);
    return [{ parent: folder, name, source: null, edits }];
  });
}

// Reads the entries of the folder nodes of one level from their `source` trees, with one `cat-file`.
function readLevel(folders) {
  const sources = [...new Set(folders.map((folder) => folder.source).filter((source) => source !== null))];
  const trees = new Map();
  if (sources.length > 0) readObjects(sources).forEach((tree, i) => trees.set(sources[i], tree));
  for (const folder of folders) {
    if (folder.source === null) folder.entries = new Map();
    else {
      const [id, data] = trees.get(folder.source);
      folder.entries = treeEntries(data, id.length / 2);
    }
    editEntries(folder);
  }
}

// The mode that Git writes for a tree entry: a file is 100644 or 100755.
function treeMode({ mode, type }) {
  if (type !== 'blob' || mode === '120000') return mode;
  return Number.parseInt(mode, 8) & 0o100 ? '100755' : '100644';
}

// Writes the trees of one level with one `mktree` and puts each into its parent; an empty folder is left out.
function writeLevel(folders) {
  const rows = folders.map((folder) => {
    const lines = [...folder.entries].map(([name, e]) => `${treeMode(e)} ${e.type} ${e.id}\t${name}\0`);
    return `${lines.join('')}\0`;
  });
  const input = Buffer.from(rows.join(''), 'latin1');
  const ids = mustRawGit(['mktree', '-z', '--batch'], { input }).toString().split(/\r?\n/);
  folders.forEach((folder, i) => {
    const { parent, name } = folder;
    if (parent === null) folder.id = ids[i];
    else if (folder.entries.size === 0) parent.entries.delete(name);
    else parent.entries.set(name, { mode: '40000', type: 'tree', id: ids[i] });
  });
}

// Writes, for each job { base, files }, the tree of `base` with the files replaced (null removes a path), and
// returns the tree IDs. All jobs share the Git calls, whose number grows only with the depth of the paths.
function writeTrees(jobs) {
  if (jobs.length === 0) return [];
  const added = jobs.flatMap((job) => job.files.map(([, file]) => file)).filter((file) => file !== null);
  const blobIds = writeBlobs(added.map((file) => file.data));
  const idOf = new Map(added.map((file, i) => [file, blobIds[i]]));
  const roots = jobs.map(({ base, files }) => ({
    parent: null,
    source: `${base}^{tree}`,
    edits: files.map(([path, file]) => ({
      // Tree entry names are bytes, held as latin1.
      names: Buffer.from(path).toString('latin1').split('/'),
      path,
      mode: file?.mode,
      id: file === null ? null : idOf.get(file),
    })),
  }));
  const levels = [];
  for (let level = roots; level.length > 0; level = level.flatMap(subFolders)) {
    readLevel(level);
    levels.push(level);
  }
  levels.reverse().forEach(writeLevel);
  return roots.map((root) => root.id);
}

// The comparison base of a range without its formatting commits: { tree, parts }, or null when no formatting
// commit changes a path that is not excluded. Then nothing is written and the plain range stands.
function formattedBase(ctx, commits, base) {
  const formatting = commits.filter((commit) => commit.formatting);
  const own = (path) => !excluded(path, ctx.oracle);
  if (!formatting.some(({ sha }) => pathsOf(sha).some(own))) return null;
  const changes = formatting.flatMap(({ sha }) => modifiedBy(sha)).filter((change) => own(change.path));
  const paths = [...new Set(changes.map((change) => change.path))].sort();
  const rev = base();
  const entries = [...changes.flatMap(({ before, after }) => [before, after]), ...paths.map((p) => baseFiles(rev).get(p))];
  loadBlobs(entries.filter(Boolean).map((entry) => entry.id));
  const results = paths.map((path) => ({ path, ...comparisonFile(ctx, rev, 'HEAD', path) }));
  const [tree] = writeTrees([{ base: rev, files: results.map(({ path, file }) => [path, file]) }]);
  const order = formatting.map((commit) => commit.sha);
  // Paths are already sorted, and the sort is stable: commit order, then path order.
  const parts = results.flatMap((result) => result.parts).sort((a, b) => order.indexOf(a.sha) - order.indexOf(b.sha));
  return { tree, parts };
}

// The `Review part:` lines of the parts: `<from>` is the parent's tree with `start` at the path.
function partLines(parts) {
  const froms = writeTrees(parts.map(({ parent, path, start }) => ({ base: parent, files: [[path, start]] })));
  return parts.map(({ parent, path }, i) => `Review part: ${froms[i]}..${parent} -- ${path}`);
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
  const paths = commits.filter((commit) => !commit.formatting).flatMap((commit) => pathsOf(commit.sha));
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
  baseFilesByRev.clear();
  blobById.clear();
  parentByKey.clear();
  mergeBaseByEnd.clear();
  mergeByContent.clear();
  headRange = null;
  changesBySha = null;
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
    ...partLines(parts),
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
