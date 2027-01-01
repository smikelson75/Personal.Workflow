// In-memory Project Repo for the landing unit cases: the builders of `memoryRepo()` plus the `port` object that
// `landingPort(command)` of `landing-port.mjs` builds. No process and no file access. Two limits beside those of
// `memoryRepo()`: no hook rejects a commit, and a squash without a change still makes a commit.
import { BranchStop } from '../../../../skills/pull-work/scripts/branch-core.mjs';
import { memoryRepo } from './queue-memory.mjs';
import { QUEUE_FILE } from './queue-repo.mjs';

const byUnit = (a, b) => {
  if (a < b) return -1;
  return a > b ? 1 : 0;
};
const committed = () => ({ status: 0, stdout: '', stderr: '' });

// The path that each writer of `memoryRepo()` writes; they do not write through its `write`.
const WRITTEN = {
  queue: () => QUEUE_FILE,
  incubation: (slug) => `.workflow/incubations/${slug}.md`,
  session: (file) => `.workflow/sessions/${file}`,
  spec: (slug) => `.workflow/specs/${slug}-spec.md`,
  plan: (slug) => `.workflow/plans/${slug}/plan.md`,
  phase: (slug, phase) => `.workflow/plans/${slug}/phase-${phase.slice(1)}.md`,
};

// The builders of `memoryRepo()`, wrapped to record each commit's parents and message and each path ever written.
function recorder() {
  const repo = memoryRepo();
  const commits = new Map();
  const paths = new Set(['.workflow/language.md', 'src/app.mjs']);
  let mergeHead = null;
  let unmerged = [];

  const record = (hash, parents, message) => {
    commits.set(hash, { hash, parents: parents.filter((parent) => parent !== null), message });
    return hash;
  };
  record(repo.hash(), [], 'docs: start');

  const write = (path, text) => {
    paths.add(path);
    repo.write(path, text);
  };
  const commit = (message) => {
    const parents = [repo.hash(), mergeHead];
    mergeHead = null;
    return record(repo.commit(message), parents, message);
  };
  const merge = (name, message = `Merge branch '${name}'`) => {
    const before = repo.hash();
    const other = repo.hash(name);
    const result = repo.merge(name, message);
    if (result.conflicts.length > 0) {
      mergeHead = other;
      unmerged = [...result.conflicts].sort(byUnit);
    } else if (repo.hash() !== before) record(repo.hash(), [before, other], message);
    return result;
  };
  const squash = (name, message) => {
    const before = repo.hash();
    const hash = repo.squash(name, message);
    return hash === null ? null : record(hash, [before], message);
  };

  const writers = Object.fromEntries(
    Object.entries(WRITTEN).map(([name, pathOf]) => [
      name,
      (...args) => {
        paths.add(pathOf(...args));
        repo[name](...args);
      },
    ]),
  );

  return {
    repo,
    commits,
    paths,
    writers,
    write,
    commit,
    merge,
    squash,
    mergeHead: () => mergeHead,
    unmerged: () => unmerged,
  };
}

// Reading the recorded commits and the files of a revision.
function readers({ repo, commits, paths }) {
  // The hashes of a revision and of all its ancestors; empty when the revision is unknown.
  const ancestors = (rev) => {
    const seen = new Set();
    const todo = [repo.hash(rev)].filter((hash) => hash !== null);
    while (todo.length > 0) {
      const next = todo.pop();
      if (seen.has(next)) continue;
      seen.add(next);
      todo.push(...commits.get(next).parents);
    }
    return seen;
  };
  const textOf = (rev, path) => (rev === null ? repo.port.read(path) : repo.show(rev, path));
  // The paths whose text differs between two revisions; null stands for the working tree.
  const differing = (from, to) => [...paths].filter((path) => textOf(from, path) !== textOf(to, path)).sort(byUnit);

  return {
    ancestors,
    differing,
    // The paths of the files at a revision, or of the working tree with no revision, sorted.
    files: (rev = null) => [...paths].filter((path) => textOf(rev, path) !== null).sort(byUnit),
    // The commits from a revision along the first parents, newest first, as [{ hash, parents, message }].
    log(rev = 'HEAD') {
      const out = [];
      for (let at = repo.hash(rev); at !== null && at !== undefined; at = commits.get(at).parents[0]) {
        out.push(commits.get(at));
      }
      return out;
    },
  };
}

// As `checkHead` of branch.mjs.
function headOf({ repo, mergeHead, unmerged }, command, slug) {
  const branch = repo.branchName();
  if (branch === 'HEAD') {
    throw new BranchStop([`Detached HEAD stops /${command}: switch to main or a Working Branch and rerun.`]);
  }
  if (repo.hash('main') === null) {
    throw new BranchStop([`Branch 'main' not found: /${command} requires a local 'main' branch.`]);
  }
  if (mergeHead() !== null) {
    throw new BranchStop([
      `Merge in progress stops /${command} on ${branch}:`,
      ...unmerged().map((file) => `- ${file}`),
      `Resolve the conflicts, commit the merge, then rerun /${command}${slug === null ? '' : ` ${slug}`}.`,
    ]);
  }
  if (['work-planner', 'pull-work'].includes(command) && branch.startsWith('workflow/retire-')) {
    throw new BranchStop([
      `retire-branch: /${command} does not run on ${branch}.`,
      `Continue: run /retire-product ${branch.slice('workflow/retire-'.length)}.`,
    ]);
  }
  return branch;
}

// As `reconcile-check.mjs status <slug>` printing `unchanged`: the spec at the commit of the Plan's Reconciled line is
// the spec at HEAD.
function reconciledIn(repo, slug) {
  const spec = `.workflow/specs/${slug}-spec.md`;
  const head = repo.show('HEAD', spec);
  const plan = repo.port.read(`.workflow/plans/${slug}/plan.md`);
  const point = /^- Reconciled:\s*`([0-9a-f]{7,40})/m.exec(plan ?? '');
  return head !== null && point !== null && repo.show(point[1], spec) === head;
}

// The members that only read.
function readingPort(state, read, command) {
  const { repo } = state;
  const mainMoved = () => !read.ancestors('HEAD').has(repo.hash('main'));
  return {
    head: (slug) => headOf(state, command, slug),
    branchName: () => (repo.branchName() === 'HEAD' ? null : repo.branchName()),
    ahead() {
      const onMain = read.ancestors('main');
      return [...read.ancestors('HEAD')].filter((hash) => !onMain.has(hash)).length;
    },
    changed: () => read.differing('HEAD', null),
    mainMoved,
    branchPaths: () => repo.port.changedPaths(repo.hash()),
    read: (path) => repo.port.read(path),
    textAt: (ref, path) => repo.show(ref, path),
    reconciled: (slug) => reconciledIn(repo, slug),
    isAncestor: (sha, of) => read.ancestors(of).has(repo.hash(sha)),
    shaOf(ref) {
      const hash = repo.hash(ref);
      if (hash === null) throw new Error(`git rev-parse failed: ${ref}`);
      return hash;
    },
    shortOf(ref) {
      return this.shaOf(ref).slice(0, 7);
    },
    pathsBetween: (from, to) => read.differing(from, to),
  };
}

// Sets the working tree of each path to its text; null removes it.
function restore(state, texts) {
  for (const [path, text] of texts) {
    if (text === null) state.repo.remove(path);
    else state.write(path, text);
  }
}

// Commits only the given paths; every other uncommitted change stays uncommitted.
function commitOnly(state, read, only, message) {
  const { repo } = state;
  const others = read.differing('HEAD', null).filter((path) => !only.includes(path));
  const kept = others.map((path) => [path, repo.port.read(path)]);
  restore(
    state,
    others.map((path) => [path, repo.show('HEAD', path)]),
  );
  state.commit(message);
  restore(state, kept);
  return committed();
}

// The members that change the repository.
function writingPort(state, read, command) {
  const { repo, write, merge, squash } = state;
  return {
    write,
    syncMain(slug, branch) {
      const clean = read.differing('HEAD', null).length === 0;
      if (branch === 'main' || !clean || read.ancestors('HEAD').has(repo.hash('main'))) return null;
      const { conflicts } = merge('main', `chore: merge main into ${branch}`);
      if (conflicts.length === 0) return repo.hash();
      throw new BranchStop([
        `Merge conflict stops /${command}: main did not merge cleanly into ${branch}.`,
        ...conflicts.map((file) => `- ${file}`),
        `Resolve the conflicts, commit the merge, then rerun /${command}${slug === null ? '' : ` ${slug}`}.`,
      ]);
    },
    squash(branch, subject) {
      repo.checkout('main');
      squash(branch, subject);
      return committed();
    },
    commitPlans: (paths, message) => commitOnly(state, read, paths, message),
    // A landing starts from a clean tree, so every change here comes from the squash.
    undoSquash(branch) {
      restore(
        state,
        read.differing('HEAD', null).map((path) => [path, repo.show('HEAD', path)]),
      );
      repo.checkout(branch);
    },
    deleteBranch: (branch) => repo.deleteBranch(branch),
  };
}

// A repository on `main`, as `memoryRepo()` makes it. The result has every builder of `memoryRepo()` (`write`, `remove`,
// `commit`, `branch`, `checkout`, `detach`, `deleteBranch`, `merge`, `squash`, `hash`, `branchName`, `show`, and the
// Queue, Session, spec, and Plan writers), plus `files(rev)`, `log(rev)`, and the landing `port`. `command` is the one
// that `landingPort(command)` takes.
export function memoryLanding(command = 'pull-work') {
  const state = recorder();
  const { repo, write, commit, merge, squash } = state;
  const read = readers(state);
  const builders = {
    ...repo,
    ...state.writers,
    write,
    commit,
    merge,
    squash,
    files: read.files,
    log: read.log,
    port: { ...readingPort(state, read, command), ...writingPort(state, read, command) },
    land(slug, sessions, { next = 'done', rows, note } = {}) {
      builders.spec(slug, sessions, { note });
      commit(`docs(${slug}): spec`);
      builders.plan(slug, { next, rows });
      return commit(`docs(${slug}): plan`);
    },
  };
  return builders;
}
