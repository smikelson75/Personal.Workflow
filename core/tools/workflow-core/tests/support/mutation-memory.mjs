// In-memory Project Repo and gate script for the unit cases of the mutation step: files and commits in memory, a gate
// whose answer is set, and the `port` that mutation-step-core.mjs takes. It starts no process and touches no file.
// Limits: nothing is staged and nothing is ignored, so `unstage` does nothing and `changed()` names every path that
// differs from HEAD. A nested repository is untracked: `changed()` names it as `<path>/`.
const SCRIPTS = '../../../../skills/pull-work/scripts';
const load = (name) => import(`${SCRIPTS}/${name}`).catch(() => ({}));
const resultCore = await load('mutation-result-core.mjs');
const recordCore = await load('phase-record-core.mjs');

const WAIVER_FILE = '.workflow/mutation-waivers.json';
const CONFIG_FILE = 'mutation.workflow.json';
const PLAN_PATH = /^\.workflow\/plans\/[^/]+\/plan\.md$/;

function byUnit(a, b) {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}

// The lines of a text without the empty one after its last line break.
function linesIn(text) {
  const lines = text.split('\n');
  if (lines.at(-1) === '') lines.pop();
  return lines;
}

// The changed [first, count] ranges of the new text: each run of differing lines when both texts have the same number
// of lines, else the one range between their common first and last lines.
function rangesOf(before, after) {
  if (before.length === after.length) {
    const ranges = [];
    after.forEach((line, i) => {
      if (line === before[i]) return;
      const last = ranges.at(-1);
      if (last !== undefined && last[0] + last[1] === i + 1) last[1] += 1;
      else ranges.push([i + 1, 1]);
    });
    return ranges;
  }
  const shared = Math.min(before.length, after.length);
  let head = 0;
  while (head < shared && before[head] === after[head]) head += 1;
  let tail = 0;
  while (tail < shared - head && before.at(-1 - tail) === after.at(-1 - tail)) tail += 1;
  return [[head + 1, after.length - head - tail]];
}

// The section of `git diff -U0` for one new or changed file, or '' for an unchanged or deleted one.
function sectionOf(path, before, after) {
  if (after === undefined || before === after) return '';
  const lines = linesIn(after);
  const old = before === undefined ? [] : linesIn(before);
  const hunks = rangesOf(old, lines).flatMap(([first, count]) => [
    `@@ -0,0 +${first},${count} @@`,
    ...lines.slice(first - 1, first - 1 + count).map((line) => `+${line}`),
  ]);
  const from = before === undefined ? '/dev/null' : `a/${path}`;
  return [`diff --git a/${path} b/${path}`, `--- ${from}`, `+++ b/${path}`, ...hunks, ''].join('\n');
}

// A repository with no file and no commit. Until `base()` is called the gate diffs from an empty tree, so every
// committed file is new.
export function memoryStep() {
  const work = new Map();
  let head = new Map();
  const trees = new Map([['base0', new Map()]]);
  let commits = 0;
  let snapshots = 0;
  let headHash = 'base0';
  let gateBase = 'base0';
  const nestedRepos = new Set();
  const records = new Map();
  const facts = new Map();
  let gate = null;
  let runs = 0;
  let diffCause = null;

  const read = (path) => work.get(path) ?? null;
  const write = (path, text) => {
    work.set(path, text);
  };
  const remove = (path) => {
    work.delete(path);
  };

  const inNested = (path) => [...nestedRepos].some((repo) => path.startsWith(`${repo}/`));
  // The working tree without the files of nested repositories.
  const ownTree = () => new Map([...work].filter(([path]) => !inNested(path)));
  const differing = (from, to) =>
    [...new Set([...from.keys(), ...to.keys()])].filter((path) => from.get(path) !== to.get(path)).sort(byUnit);

  // The changed paths as `git status --porcelain` names them: tracked ones first, then untracked ones.
  function changedPaths() {
    const paths = differing(head, ownTree());
    const nested = [...nestedRepos].map((repo) => `${repo}/`);
    const untracked = [...paths.filter((path) => !head.has(path)), ...nested].sort(byUnit);
    return [...paths.filter((path) => head.has(path)), ...untracked];
  }

  // Puts `path` of the working tree back to what `tree` holds; a path that `tree` does not hold is removed.
  function restore(tree, path) {
    if (tree.has(path)) work.set(path, tree.get(path));
    else work.delete(path);
  }

  // Runs the set gate once, as mutation-run.mjs runs the gate script: { status, stdout, added }.
  function spawnGate() {
    if (gate === null) throw new Error('no gate is set');
    runs += 1;
    const before = new Set(changedPaths());
    for (const [path, text] of Object.entries(gate.adds)) work.set(path, text);
    return {
      status: gate.status,
      stdout: `${JSON.stringify(gate.result)}\n`,
      added: changedPaths().filter((path) => !before.has(path)),
    };
  }

  const sourceLines = () => {
    const cache = new Map();
    return (file) => {
      if (!cache.has(file)) cache.set(file, work.get(file)?.split(/\r?\n/) ?? null);
      return cache.get(file);
    };
  };
  const waivers = () => resultCore.parseWaivers(read(WAIVER_FILE));

  const recordKey = (slug, phase) => `${slug}-${phase}`;
  const factsKey = (slug, phase, name = 'facts.json') => `${slug}-${phase}/${name}`;
  const readFacts = (slug, phase, name) => {
    const text = facts.get(factsKey(slug, phase, name));
    return text === undefined ? null : JSON.parse(text);
  };

  // One run of mutation-run.mjs for the step: { status, stdout, stderr, facts }.
  function runGate(slug, phase, { name, since }) {
    facts.delete(factsKey(slug, phase, name));
    const addon = JSON.parse(read(CONFIG_FILE) ?? '{"addon": "fake-mut"}').addon;
    const request = { addon, slug, waivers: waivers(), linesOf: sourceLines(), logExists: () => true };
    const step = resultCore.gateStep(request, spawnGate);
    if (step.facts !== null) {
      const data = { addon, since: since ?? gateBase, ...step.facts };
      facts.set(factsKey(slug, phase, name), JSON.stringify(data));
    }
    return { status: step.code, stdout: `${step.lines.join('\n')}\n`, stderr: '', facts: readFacts(slug, phase, name) };
  }

  const port = {
    read,
    write,
    exists: (path) => work.has(path) || port.isDir(path),
    isDir: (path) => [...work.keys()].some((file) => file.startsWith(`${path.replace(/\/+$/, '')}/`)),
    planFiles: () => [...work.keys()].filter((path) => PLAN_PATH.test(path)).sort(byUnit),
    sourceLines,
    waivers,
    writeWaivers: (list) => write(WAIVER_FILE, resultCore.waiverFileText(list)),
    head: () => headHash,
    ignoresCase: () => false,
    readAtHead: (path) => head.get(path) ?? null,
    trackedFiles: () => [...head.keys()].sort(byUnit),
    changedPaths,
    isChanged: (path) => changedPaths().some((changed) => changed === path || changed.startsWith(`${path}/`)),
    isRepository: (path) => nestedRepos.has(path),
    snapshot() {
      snapshots += 1;
      trees.set(`t${snapshots}`, ownTree());
      return `t${snapshots}`;
    },
    changedSince: (tree) => differing(trees.get(tree), ownTree()),
    diff(since, paths) {
      if (diffCause !== null) {
        const failed = diffCause;
        diffCause = null;
        return { failed };
      }
      const tree = trees.get(since);
      return { text: paths.map((path) => sectionOf(path, tree.get(path), head.get(path))).join('') };
    },
    unstage: () => {},
    resetPath: (path) => restore(head, path),
    restorePath: (tree, path) => restore(trees.get(tree), path),
    readRecord: (slug, phase) => recordCore.parseRecord(records.get(recordKey(slug, phase)) ?? ''),
    writeRecord: (slug, phase, record) => {
      records.set(recordKey(slug, phase), JSON.stringify(record));
    },
    readFacts,
    promoteFacts(slug, phase, name) {
      facts.set(factsKey(slug, phase), facts.get(factsKey(slug, phase, name)));
      facts.delete(factsKey(slug, phase, name));
    },
    runGate,
    runCommand: (command) => {
      throw new Error(`the memory repository runs no command: ${command}`);
    },
    lateCommits: () => {
      throw new Error('the memory repository lists no Late Fix commit');
    },
    lintStop: () => null,
    formatSuites: () => ({ code: 0, lines: [] }),
    oldLintErrors: () => ({ entries: [] }),
  };

  return {
    port,
    write,
    remove,
    // The text of a file of the working tree, or null.
    text: read,
    // The text of a file at HEAD, or null.
    atHead: (path) => head.get(path) ?? null,
    // The changed paths in code unit order.
    changed: () => changedPaths().sort(byUnit),
    // Commits every file of the working tree and returns the commit hash.
    commit() {
      commits += 1;
      headHash = `c${commits}`;
      head = ownTree();
      trees.set(headHash, head);
      return headHash;
    },
    // Makes HEAD the commit that the gate diffs from: the merge base of a Working Branch, or the Phase base.
    base() {
      gateBase = headHash;
      return gateBase;
    },
    // Sets the gate script's exit status, its result, and the files that each run adds, as { path: text }.
    gate(status, result, { adds = {} } = {}) {
      gate = { status, result, adds };
    },
    // Runs the set gate once, for a case that calls `gateStep` itself.
    spawnGate,
    // The number of gate runs since the start or the last `clearRuns()`.
    runs: () => runs,
    clearRuns() {
      runs = 0;
    },
    // Makes the next diff fail with `cause`.
    failDiff(cause) {
      diffCause = cause;
    },
    // Makes `path` a nested repository that holds `files`, as { name: text }.
    nest(path, files = {}) {
      nestedRepos.add(path);
      for (const [name, text] of Object.entries(files)) work.set(`${path}/${name}`, text);
    },
  };
}
