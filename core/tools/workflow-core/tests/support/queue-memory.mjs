// In-memory Project Repo for the /queue unit cases: the builders of `queueRepo()` plus branches, and the `repo` object
// that queue-live-core.mjs takes (`port`). It keeps files and commits in memory: no process and no file access.
// `port` answers as the Git repo object of queue.mjs does. Two limits: a file that both sides of a merge changed is
// always a conflict (no line merge), and a renamed file counts as one removed and one added path.
import { createHash } from 'node:crypto';
import { QUEUE_FILE, planText, phaseText, queueText, sessionText, specText } from './queue-repo.mjs';

const PLANS = '.workflow/plans';
// The paths that the history log of queue.mjs is limited to, and those that `filesAt` returns.
const LOGGED = [QUEUE_FILE, '.workflow/sessions/', `${PLANS}/`, '.workflow/specs/'];
const RELEVANT = [
  /^\.workflow\/feature-queue\.json$/,
  /^\.workflow\/sessions\/context-[^/]*\.md$/,
  /^\.workflow\/specs\/[^/]+-spec\.md$/,
  /^\.workflow\/plans\/[^/]+\/plan\.md$/,
];

const isLogged = (path) => LOGGED.some((entry) => (entry.endsWith('/') ? path.startsWith(entry) : path === entry));

function byUnit(a, b) {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}

// The Git status letter of a path that differs between two trees.
function statusOf(from, to, path) {
  if (!from.has(path)) return 'A';
  return to.has(path) ? 'M' : 'D';
}

// The paths that differ between two trees, sorted, as [{ status, path }].
function diff(from, to) {
  const paths = [...new Set([...from.keys(), ...to.keys()])].sort(byUnit);
  return paths
    .filter((path) => from.get(path) !== to.get(path))
    .map((path) => ({ status: statusOf(from, to, path), path }));
}

// `tree` with the paths that differ between `from` and `to` set as `to` has them.
function withChanges(tree, from, to) {
  const out = new Map(tree);
  for (const { path } of diff(from, to)) {
    if (to.has(path)) out.set(path, to.get(path));
    else out.delete(path);
  }
  return out;
}

// The files directly in `dir` whose name matches `pattern`, as { name: text }.
function folderOf(tree, dir, pattern) {
  const files = {};
  for (const path of [...tree.keys()].sort(byUnit)) {
    if (!path.startsWith(`${dir}/`)) continue;
    const name = path.slice(dir.length + 1);
    if (!name.includes('/') && pattern.test(name)) files[name] = tree.get(path);
  }
  return files;
}

// The commits, branches, HEAD, and working tree of one repository on `main`.
function store() {
  const commits = new Map();
  const branches = new Map();
  let made = 0;
  const state = { branch: 'main', detachedAt: null, mergeHead: null, work: new Map() };

  const headHash = () => (state.branch === null ? state.detachedAt : (branches.get(state.branch) ?? null));
  const treeOf = (hash) => commits.get(hash)?.tree ?? new Map();

  // The commit hash of a full or abbreviated hash, `HEAD`, a branch name, or `refs/heads/<name>`; else null.
  function resolve(rev) {
    if (rev === 'HEAD') return headHash();
    const name = rev.startsWith('refs/heads/') ? rev.slice('refs/heads/'.length) : rev;
    if (branches.has(name)) return branches.get(name);
    if (!/^[0-9a-f]{7,40}$/.test(rev)) return null;
    const hits = [...commits.keys()].filter((hash) => hash.startsWith(rev));
    return hits.length === 1 ? hits[0] : null;
  }

  function mustResolve(rev) {
    const hash = resolve(rev);
    if (hash === null) throw new Error(`fatal: bad revision '${rev}'`);
    return hash;
  }

  function addCommit(parents, tree, message) {
    made += 1;
    const hash = createHash('sha1').update(`commit ${made}`).digest('hex');
    commits.set(hash, { hash, parents, tree: new Map(tree), message });
    if (state.branch === null) state.detachedAt = hash;
    else branches.set(state.branch, hash);
    return hash;
  }

  // The hash and the hashes of all its ancestors.
  function ancestors(hash) {
    const seen = new Set();
    const todo = hash === null ? [] : [hash];
    while (todo.length > 0) {
      const next = todo.pop();
      if (seen.has(next)) continue;
      seen.add(next);
      todo.push(...commits.get(next).parents);
    }
    return seen;
  }

  // The hashes from `hash` along the first parents, newest first.
  function firstLine(hash) {
    const out = [];
    for (let at = hash; at !== undefined && at !== null; at = commits.get(at).parents[0]) out.push(at);
    return out;
  }

  // The newest common ancestor that no other common ancestor holds, or null.
  function baseOf(a, b) {
    const ofB = ancestors(b);
    const common = [...ancestors(a)].filter((hash) => ofB.has(hash));
    const best = common.filter((hash) => !common.some((other) => other !== hash && ancestors(other).has(hash)));
    const order = [...commits.keys()];
    return best.sort((x, y) => order.indexOf(y) - order.indexOf(x))[0] ?? null;
  }

  return { commits, branches, state, headHash, treeOf, resolve, mustResolve, addCommit, ancestors, firstLine, baseOf };
}

// The `repo` object that queue-live-core.mjs takes. It has no method that writes.
function portOf(db) {
  const { commits, branches, state, treeOf, resolve, mustResolve, ancestors, firstLine, baseOf } = db;
  const readAt = (rev, path) => {
    const hash = resolve(rev);
    return hash === null ? null : (treeOf(hash).get(path) ?? null);
  };
  // The commits of the hashes (newest first) that change a logged path, oldest first, against their first parent.
  const logOf = (hashes) =>
    [...hashes]
      .reverse()
      .map((hash) => {
        const { parents, tree } = commits.get(hash);
        const before = parents.length === 0 ? new Map() : treeOf(parents[0]);
        return { hash, changes: diff(before, tree).filter((change) => isLogged(change.path)) };
      })
      .filter((commit) => commit.changes.length > 0);

  return Object.freeze({
    read: (path) => state.work.get(path) ?? null,
    list: (dir, pattern) => folderOf(state.work, dir, pattern),
    planSlugs() {
      const slugs = new Set();
      for (const path of state.work.keys()) {
        const parts = path.startsWith(`${PLANS}/`) ? path.slice(PLANS.length + 1).split('/') : [];
        if (parts.length > 1) slugs.add(parts[0]);
      }
      return [...slugs].sort(byUnit);
    },
    readAt,
    listAt(rev, dir, pattern) {
      const hash = resolve(rev);
      return hash === null ? {} : folderOf(treeOf(hash), dir, pattern);
    },
    filesAt(rev) {
      const tree = treeOf(mustResolve(rev));
      const paths = [...tree.keys()].filter((path) => RELEVANT.some((re) => re.test(path))).sort(byUnit);
      return Object.fromEntries(paths.map((path) => [path, tree.get(path)]));
    },
    texts(names) {
      return new Map(
        names.map((name) => {
          const at = name.indexOf(':');
          return [name, readAt(name.slice(0, at), name.slice(at + 1))];
        }),
      );
    },
    head: () => ({ branch: state.branch ?? '', detached: state.branch === null }),
    merging: () => state.mergeHead !== null,
    workflowBranches: () => [...branches.keys()].filter((name) => name.startsWith('workflow/')).sort(byUnit),
    changedPaths(branch) {
      const tip = mustResolve(branch);
      const base = baseOf(mustResolve('refs/heads/main'), tip);
      if (base === null) throw new Error(`git diff failed: fatal: main...${branch}: no merge base`);
      return diff(treeOf(base), treeOf(tip)).map((change) => change.path);
    },
    firstParents: (branch) => firstLine(mustResolve(`refs/heads/${branch}`)),
    mergeBase: (rev) => baseOf(mustResolve('refs/heads/main'), mustResolve(rev)),
    mainCommits: () => logOf(firstLine(mustResolve('refs/heads/main'))),
    commitsSinceMain(rev) {
      const onMain = ancestors(mustResolve('refs/heads/main'));
      return logOf(firstLine(mustResolve(rev)).filter((hash) => !onMain.has(hash)));
    },
  });
}

// The branch, checkout, merge, and squash builders.
function branchBuilders(db) {
  const { branches, state, headHash, treeOf, resolve, mustResolve, addCommit, ancestors, baseOf } = db;

  // Moves HEAD and keeps the uncommitted changes of the working tree.
  function moveHead(branch, detachedAt, hash) {
    state.work = withChanges(treeOf(hash), treeOf(headHash()), state.work);
    state.branch = branch;
    state.detachedAt = detachedAt;
  }

  // The working tree with the changes of `other` since the merge base, and the paths that both sides changed.
  function mergedWork(other) {
    const base = treeOf(baseOf(headHash(), other));
    const theirs = treeOf(other);
    const conflicts = diff(base, theirs)
      .map((change) => change.path)
      .filter((path) => state.work.get(path) !== base.get(path) && state.work.get(path) !== theirs.get(path));
    const work = withChanges(state.work, base, theirs);
    for (const path of conflicts) work.set(path, `<<<<<<< ours\n=======\n>>>>>>> theirs\n`);
    return { work, conflicts };
  }

  return {
    // Cuts a branch from a branch or commit; HEAD stays.
    branch(name, from = 'HEAD') {
      if (branches.has(name)) throw new Error(`a branch named '${name}' already exists`);
      branches.set(name, mustResolve(from));
    },
    // Checks out a branch; a commit hash detaches HEAD.
    checkout(rev) {
      const hash = mustResolve(rev);
      if (branches.has(rev)) moveHead(rev, null, hash);
      else moveHead(null, hash, hash);
    },
    detach() {
      moveHead(null, headHash(), headHash());
    },
    deleteBranch(name) {
      if (name === state.branch) throw new Error(`cannot delete the checked-out branch '${name}'`);
      if (!branches.delete(name)) throw new Error(`branch '${name}' not found`);
    },
    // Merges a branch into the checked-out one with a merge commit. On a conflict no commit is made, `merging()` is true,
    // and the next `commit()` ends the merge. Returns { conflicts: [path] }.
    merge(name, message = `Merge branch '${name}'`) {
      const other = mustResolve(name);
      if (ancestors(headHash()).has(other)) return { conflicts: [] };
      const { work, conflicts } = mergedWork(other);
      state.work = work;
      if (conflicts.length > 0) state.mergeHead = other;
      else addCommit([headHash(), other], work, message);
      return { conflicts };
    },
    // Puts the changes of `name` in the working tree of `main`; with a message it commits them as one commit.
    squash(name, message) {
      if (state.branch !== 'main') throw new Error('squash: check out main first');
      const { work, conflicts } = mergedWork(mustResolve(name));
      if (conflicts.length > 0) throw new Error(`squash: conflict in ${conflicts.join(', ')}`);
      state.work = work;
      return message === undefined ? null : addCommit([resolve('HEAD')], work, message);
    },
  };
}

// A repository on `main` with one commit that holds `.workflow/language.md` and `src/app.mjs`.
export function memoryRepo() {
  const db = store();
  const { commits, state, headHash, treeOf, resolve, addCommit } = db;
  const port = portOf(db);
  const specPath = (slug) => `.workflow/specs/${slug}-spec.md`;

  const write = (path, text) => {
    state.work.set(path, text);
  };

  // Commits every file of the working tree, as `git add -A` and `git commit` do. Returns the commit hash.
  function commit(message) {
    const parents = [headHash(), state.mergeHead].filter((hash) => hash !== null);
    state.mergeHead = null;
    return addCommit(parents, state.work, message);
  }

  // The newest commit of HEAD that changed `path`, as `git log -1 -- <path>` names it, or null.
  function lastChange(path) {
    let at = headHash();
    while (at !== null) {
      const { parents, tree } = commits.get(at);
      const same = parents.find((parent) => treeOf(parent).get(path) === tree.get(path));
      if (same === undefined) return parents.length > 0 || tree.has(path) ? at : null;
      at = same;
    }
    return null;
  }

  write('.workflow/language.md', '# Language\n');
  write('src/app.mjs', 'export const app = 1;\n');
  commit('docs: start');

  const builders = {
    port,
    write,
    commit,
    ...branchBuilders(db),
    remove(path) {
      state.work.delete(path);
    },
    // The hash of HEAD or of another revision, or null.
    hash: (rev = 'HEAD') => resolve(rev),
    // The name of the checked-out branch, or 'HEAD' when detached.
    branchName: () => state.branch ?? 'HEAD',
    // The text of a file at a branch or commit, or null.
    show: (rev, path) => port.readAt(rev, path),
    queue(content) {
      write(QUEUE_FILE, queueText(content));
    },
    incubation(slug, status) {
      write(`.workflow/incubations/${slug}.md`, `# Incubation - ${slug}\n\nStatus: ${status}\n`);
    },
    session(file, opts) {
      write(`.workflow/sessions/${file}`, sessionText(file, opts));
    },
    spec(slug, sessions, opts) {
      write(specPath(slug), specText(slug, sessions, opts));
    },
    // Writes the Plan. With no `reconciled`, its line names the commit that last changed the committed spec.
    plan(slug, opts) {
      const point = opts.reconciled === undefined ? lastChange(specPath(slug)) : opts.reconciled;
      write(`${PLANS}/${slug}/plan.md`, planText(slug, { ...opts, reconciled: point }));
    },
    phase(slug, phase, cards) {
      write(`${PLANS}/${slug}/phase-${phase.slice(1)}.md`, phaseText(phase, cards));
    },
    // Commits a spec that names the Sessions, then a Plan reconciled with it. Returns the Plan's commit.
    land(slug, sessions, { next = 'done', rows, note } = {}) {
      write(specPath(slug), specText(slug, sessions, { note }));
      commit(`docs(${slug}): spec`);
      builders.plan(slug, { next, rows });
      return commit(`docs(${slug}): plan`);
    },
  };
  return builders;
}
