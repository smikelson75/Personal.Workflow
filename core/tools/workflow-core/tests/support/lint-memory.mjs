// In-memory Project Repo and lint script for the unit cases of the focused lint command and the formatting commit:
// files and commits in memory, a synthetic lint script given as a function, and one `port` with every member that
// lint-format-core.mjs, old-lint-step-core.mjs, and lint-command-core.mjs take. It starts no process and touches no
// file.
//
// `script(operation, files, { at })` gets the covered files, which are the given `.mjs` paths that exist, as
// `{ path, text }`. With `at`, the texts are those of that commit; without it `at` is null. It returns
// `{ errors, unformatted, exceptions, texts, cause }`, each optional: `texts` maps a path to its new text, which is
// written without `at`, also when `cause` then stops the run.
//
// Limits: nothing is staged or ignored, so the index is HEAD. Lookups of a path are case-sensitive, and only `expand`,
// `namesAt`, and the product code fold case. The add-on of a valid Lint Config is always installed, and the stack is
// always `acme-stack`. A commit is never rejected by a hook. A commit ref is `HEAD`, a sha, or a
// sha prefix. `setupStop`, which only the `ready` verb calls, throws.
import { createHash } from 'node:crypto';
import { posix } from 'node:path';

const SCRIPTS = '../../../../skills/pull-work/scripts';
const load = (name) => import(`${SCRIPTS}/${name}`).catch(() => ({}));
const lintCore = await load('lint-core.mjs');
const pathsCore = await load('lint-paths-core.mjs');

const CONFIG_FILE = 'lint.workflow.json';
const PLAN_FILE = /^\.workflow\/plans\/([^/]+)\//;

function byUnit(a, b) {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}

// A path from the root without './', '..' steps, and a slash at its end; '' is the root.
function clean(path) {
  const normal = posix.normalize(path).replace(/\/+$/, '');
  return normal === '.' ? '' : normal;
}

const differences = (from, to) =>
  [...new Set([...from.keys(), ...to.keys()])].filter((path) => from.get(path) !== to.get(path)).sort(byUnit);

function localDate(now) {
  const two = (value) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

// The working tree and the commits of one branch.
function memoryFiles() {
  const work = new Map();
  const commits = new Map();
  let head = null;

  const shaOf = (ref) => {
    if (ref === 'HEAD') return head;
    return [...commits.keys()].find((sha) => sha.startsWith(ref)) ?? null;
  };
  // The files of the commit that `ref` names; none without that commit.
  const treeOf = (ref) => commits.get(shaOf(ref))?.tree ?? new Map();

  const read = (path) => work.get(clean(path)) ?? null;
  const write = (path, text) => {
    work.set(clean(path), text);
  };
  const remove = (path) => {
    work.delete(clean(path));
  };

  function addCommit(message, tree) {
    const sha = createHash('sha1').update(`commit ${commits.size}`).digest('hex');
    commits.set(sha, { message, parent: head, tree });
    head = sha;
    return sha;
  }

  // The paths that differ between HEAD and the working tree, untracked ones included.
  const changed = () => differences(treeOf('HEAD'), work);

  return {
    read,
    write,
    remove,
    treeOf,
    changed,
    head: () => head,
    parent: () => commits.get(head)?.parent ?? null,
    isCommit: (ref) => shaOf(ref) !== null,
    names: () => [...work.keys()].sort(byUnit),
    // Commits every file of the working tree and returns the commit sha.
    commit: (message = 'fixture') => addCommit(message, new Map(work)),
    // Commits the working state of `paths` on top of HEAD, as `git commit -- <paths>` does.
    commitPaths(message, paths) {
      const own = paths.map(clean);
      const moved = changed().filter((path) => own.includes(path));
      if (moved.length === 0) return { status: 1, stdout: 'nothing to commit\n', stderr: '' };
      const tree = new Map(treeOf('HEAD'));
      for (const path of moved) {
        if (work.has(path)) tree.set(path, work.get(path));
        else tree.delete(path);
      }
      addCommit(message, tree);
      return { status: 0, stdout: '', stderr: '' };
    },
    restore(paths) {
      const tree = treeOf('HEAD');
      for (const path of paths.map(clean)) {
        if (tree.has(path)) work.set(path, tree.get(path));
        else work.delete(path);
      }
    },
    subject: () => commits.get(head)?.message.split('\n')[0] ?? null,
    // The paths that the HEAD commit changed.
    committed: () => differences(treeOf(commits.get(head)?.parent), treeOf('HEAD')),
  };
}

// The lint work of the repository: the setup, and one run of the synthetic lint script.
function memoryScript(files, script) {
  const log = [];

  // What `lintSetup` returns.
  function setup() {
    const text = files.read(CONFIG_FILE);
    if (text === null) return null;
    const config = lintCore.readConfigText(text);
    const { addon } = config;
    if (config.kind === 'invalid') return { stopped: `Lint Config is invalid - ${config.detail}`, addon };
    return { addon, args: config.args, dir: `.github/skills/${addon}` };
  }

  // What `runLint` returns.
  function lint(operation, paths, { at } = {}) {
    const found = setup();
    if (found === null || found.stopped !== undefined) return found;
    const { addon, args } = found;
    const ref = at === undefined ? [] : ['--at', at];
    log.push([operation, ...args, ...ref, '--', ...paths]);

    const tree = at === undefined ? null : files.treeOf(at);
    const textOf = (path) => (tree === null ? files.read(path) : (tree.get(clean(path)) ?? null));
    const covered = paths
      .filter((path) => path.endsWith('.mjs') && textOf(path) !== null)
      .map((path) => ({ path, text: textOf(path) }));
    const run = script(operation, covered, { at: at ?? null });
    const { errors = [], unformatted = [], exceptions = [], texts = {}, cause = null } = run;
    if (at === undefined) {
      for (const [path, text] of Object.entries(texts)) files.write(path, text);
    }
    if (cause !== null) return { stopped: cause, addon };
    const names = covered.map(({ path }) => path);
    return { result: { files: names, errors, unformatted, exceptions, settings: [], cause: null }, addon };
  }

  return {
    setup,
    lint,
    calls: () => log.map((words) => [...words]),
  };
}

// What the lint script and the lock see of the files.
function pathMembers(files) {
  const isFolder = (path) => {
    const folder = clean(path);
    return files.names().some((name) => folder === '' || name.startsWith(`${folder}/`));
  };
  const disk = {
    kind: (path) => {
      if (files.read(path) !== null) return 'other';
      return isFolder(path) ? 'folder' : null;
    },
    filesUnder: (folder) => {
      const own = clean(folder);
      return files.names().filter((name) => own === '' || name.startsWith(`${own}/`));
    },
  };
  return {
    isFolder,
    exists: (path) => files.read(path) !== null || isFolder(path),
    spelled: clean,
    expand: (entries, ignoreCase) => pathsCore.expandEntries(entries, ignoreCase, disk),
    namesAt: (ref, paths, ignoreCase) => pathsCore.heldNames([...files.treeOf(ref).keys()], paths, ignoreCase),
    planSlugs: () => {
      const slugs = files.names().flatMap((name) => PLAN_FILE.exec(name)?.[1] ?? []);
      return [...new Set(slugs)];
    },
  };
}

// The result of `run()`, after which each of `paths` has the text it had before.
function keeping(files, paths, run) {
  const kept = paths.map((path) => [path, files.read(path)]);
  try {
    return run();
  } finally {
    for (const [path, text] of kept) files.write(path, text);
  }
}

// A repository with no commit whose only file is the Lint Config with the text `config`; null leaves it out.
// `ignoreCase` is the Git setting `core.ignorecase`.
export function memoryLint({ config = '{"addon": "acme-lint"}\n', script, ignoreCase = false } = {}) {
  const files = memoryFiles();
  if (config !== null) files.write(CONFIG_FILE, config);
  const runs = memoryScript(files, script);

  const port = {
    ...pathMembers(files),
    read: files.read,
    write: files.write,
    keeping: (paths, run) => keeping(files, paths, run),
    stacks: () => ['acme-stack'],
    setup: runs.setup,
    setupStop: () => {
      throw new Error('the lint memory has no setupStop: a copy of its lines would prove nothing');
    },
    lint: runs.lint,
    ignoresCase: () => ignoreCase,
    isCommit: files.isCommit,
    changedPaths: files.changed,
    trackedFiles: () => [...files.treeOf('HEAD').keys()].sort(byUnit),
    differing: () => files.changed().filter((path) => files.treeOf('HEAD').has(path)),
    restore: files.restore,
    commit: files.commitPaths,
    head: files.head,
    today: () => localDate(new Date()),
  };

  return {
    port,
    write: files.write,
    remove: files.remove,
    // The text of a file of the working tree, or null.
    text: files.read,
    commit: files.commit,
    head: files.head,
    // The sha of the first parent of HEAD, or null.
    parent: files.parent,
    subject: files.subject,
    committed: files.committed,
    changed: files.changed,
    // The words of each lint call: the operation, the config's args, `--at <ref>`, `--`, and the paths.
    calls: runs.calls,
  };
}
