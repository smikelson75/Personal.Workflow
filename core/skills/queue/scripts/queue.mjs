// Prints the status of the Feature Queue: first line, parked Incubations, and the Next: line. Read-only.
// Exit 0: printed. Exit 1: malformed Feature Queue or a failed Git command. Exit 2: usage. Exit 3: missing precondition.
// For 1, 2, and 3 every line goes to stderr and stdout stays empty.
// Usage: node queue.mjs status|preview|apply   (preview and apply read a JSON array of changes from stdin; run from the repository root)
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { git } from '../../pull-work/scripts/branch.mjs';
import { nextOf } from '../../pull-work/scripts/plan-next-core.mjs';
import {
  activeSessions,
  featureStatus,
  isGreen,
  leadingBranch,
  mismatchLines,
  openBranchNext,
  parkedIncubations,
  reliefState,
  reliefStatus,
  renderStatus,
  sessionFacts,
} from './queue-core.mjs';
import { applyChanges, formatQueue, parseChanges, removeDone } from './queue-change-core.mjs';
import { parseQueue } from './queue-file-core.mjs';
import {
  QUEUE_FILE as QUEUE_PATH,
  isRelevant,
  isSameRelief,
  parseLog,
  reconciledRequests,
  refKey,
  replay,
  sameRelief,
} from './queue-history-core.mjs';

const USAGE = 'usage: node queue.mjs <status|preview|apply>';
const QUEUE_FILE = QUEUE_PATH;
const COMMIT_SUBJECT = 'docs(workflow): update feature queue';
const INCUBATIONS = '.workflow/incubations';
const SESSIONS = '.workflow/sessions';
const SPECS = '.workflow/specs';
const PLANS = '.workflow/plans';

const result = (code, lines) => ({ code, lines });

function gitRun(args) {
  try {
    return git(args);
  } catch (err) {
    return { status: -1, stdout: '', stderr: err.message };
  }
}

const readIfExists = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : null);

// The text of every file of a folder that matches `pattern`, by file name.
function readFolder(dir, pattern) {
  const files = {};
  if (!existsSync(dir)) return files;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isFile() && pattern.test(entry.name)) files[entry.name] = readFileSync(`${dir}/${entry.name}`, 'utf8');
  }
  return files;
}

// Where `.workflow/` texts are read from: the working tree, or one commit.
const treeSource = { read: readIfExists, list: readFolder };

function commitSource(rev) {
  return {
    read(path) {
      const res = gitRun(['show', `${rev}:${path}`]);
      return res.status === 0 ? res.stdout : null;
    },
    list(dir, pattern) {
      const files = {};
      const res = gitRun(['ls-tree', '-z', rev, `${dir}/`]);
      if (res.status !== 0) return files;
      for (const entry of res.stdout.split('\0')) {
        const name = /^\d+ blob \w+\t(.*)$/s.exec(entry)?.[1]?.slice(dir.length + 1);
        const text = name !== undefined && pattern.test(name) ? this.read(`${dir}/${name}`) : null;
        if (text !== null) files[name] = text;
      }
      return files;
    },
  };
}

// The Card kinds of one phase file as { 'NN/SNN': kind }.
function kindsOf(source, slug, phase) {
  const text = source.read(`${PLANS}/${slug}/phase-${phase}.md`);
  const kinds = {};
  if (text === null) return kinds;
  let id = null;
  for (const line of text.split(/\r?\n/)) {
    if (/^## /.test(line)) id = /^## (S\d+)\b/.exec(line)?.[1] ?? null;
    else if (id !== null) {
      const kind = /^- \*\*Kind:\*\*\s*(\S+)/.exec(line)?.[1];
      if (kind !== undefined && kinds[`${phase}/${id}`] === undefined) kinds[`${phase}/${id}`] = kind;
    }
  }
  return kinds;
}

// True when the spec differs from the spec at the Plan's Reconciled commit, or that is missing.
function specChanged(source, slug, planText) {
  const spec = source.read(`${SPECS}/${slug}-spec.md`);
  const ref = /^- Reconciled:\s*`([0-9a-f]{7,40})/m.exec(planText)?.[1];
  if (spec === null || ref === undefined) return true;
  const atRef = gitRun(['show', `${ref}:${SPECS}/${slug}-spec.md`]);
  if (atRef.status !== 0) return true;
  return atRef.stdout.replace(/\r\n/g, '\n') !== spec.replace(/\r\n/g, '\n');
}

// The output of a Git command as bytes, with no output limit. Throws when the command fails.
function gitBytes(args, input) {
  const res = spawnSync('git', args, { input, maxBuffer: Infinity });
  if (res.error) throw res.error;
  if (res.status !== 0) throw new Error(res.stderr.toString('utf8').split(/\r?\n/)[0] || `git ${args[0]} failed`);
  return res.stdout;
}

// The text of each object spec (`<commit>:<path>`) as a Map; one `git cat-file --batch` process reads them all.
function readObjects(specs) {
  const texts = new Map();
  if (specs.length === 0) return texts;
  const out = gitBytes(['cat-file', '--batch'], `${specs.join('\n')}\n`);
  let pos = 0;
  for (const spec of specs) {
    const end = out.indexOf(10, pos);
    const header = out.subarray(pos, end).toString('utf8').split(' ');
    const size = Number(header[header.length - 1]);
    if (header.length === 3 && header[1] !== 'missing' && header[1] !== 'ambiguous' && Number.isInteger(size)) {
      texts.set(spec, out.subarray(end + 1, end + 1 + size).toString('utf8'));
      pos = end + 1 + size + 1;
    } else {
      texts.set(spec, null);
      pos = end + 1;
    }
  }
  return texts;
}

// The current text of every path that the history replay reads, as { path: text }.
function currentFiles(queueText) {
  const files = {};
  const queue = queueText ?? readIfExists(QUEUE_FILE);
  if (queue !== null) files[QUEUE_FILE] = queue;
  for (const [name, text] of Object.entries(readFolder(SESSIONS, /^context-.*\.md$/)))
    files[`${SESSIONS}/${name}`] = text;
  for (const [name, text] of Object.entries(readFolder(SPECS, /-spec\.md$/))) files[`${SPECS}/${name}`] = text;
  if (existsSync(PLANS)) {
    for (const entry of readdirSync(PLANS, { withFileTypes: true })) {
      const text = entry.isDirectory() ? readIfExists(`${PLANS}/${entry.name}/plan.md`) : null;
      if (text !== null) files[`${PLANS}/${entry.name}/plan.md`] = text;
    }
  }
  return files;
}

// The text of every path that the history replay reads at one commit, as { path: text }.
function commitFiles(rev) {
  const res = gitRun(['ls-tree', '-r', '-z', '--name-only', rev, '--', '.workflow']);
  if (res.status !== 0) throw new Error(`git ls-tree failed: ${res.stderr.split(/\r?\n/)[0]}`);
  const paths = res.stdout.split('\0').filter((path) => path !== '' && isRelevant(path));
  const blobs = readObjects(paths.map((path) => `${rev}:${path}`));
  return Object.fromEntries(
    paths.map((path) => [path, blobs.get(`${rev}:${path}`)]).filter(([, text]) => text !== null && text !== undefined),
  );
}

// The queue that `rev` has committed, or null with no file or a malformed one.
function committedQueue(rev) {
  const text = commitSource(rev).read(QUEUE_FILE);
  const parsed = text === null ? null : parseQueue(text);
  return parsed?.ok ? parsed.queue : null;
}

const mainQueue = () => committedQueue('refs/heads/main');
const mainRelief = () => mainQueue()?.relief ?? null;

// The replay is needed for a queue with an Entry, and for a Relief that only main holds.
const needsReplay = (queue) => hasEntry(queue) || mainRelief() !== null;

// Whether main's Relief counts for the queue `text` that is read from `rev`: the queue holds the Relief that it held at the
// merge base with main, so it did not change it. A merge base is right here, because merging main brings its queue along.
function mainDecides(rev, text) {
  const read = parseQueue(text);
  if (!read.ok || (read.queue.relief === null && mainRelief() === null)) return false;
  const base = gitRun(['merge-base', 'refs/heads/main', rev]);
  if (base.status !== 0 && base.status !== 1)
    throw new Error(`git merge-base failed: ${base.stderr.split(/\r?\n/)[0]}`);
  const baseQueue = base.status === 0 ? committedQueue(base.stdout.trim()) : null;
  return sameRelief(read.queue.relief, baseQueue?.relief ?? null);
}

// The replay of main's history, the steps not on main, and the final texts (the working tree, or the commit `lead`):
// { entries: [{ feature, done, owned, landed }], relief, mainDecides }. `mainCheckedOut` lets the working tree count as main's.
// `facts` is what cutFacts gives for the open Working Branches.
function history(lead = null, queueText = null, mainCheckedOut = false, facts = { mainLine: [], cuts: [] }) {
  const log = (rev, onMain) =>
    parseLog(
      gitBytes([
        'log',
        '--no-show-signature',
        '--first-parent',
        '-m',
        '--diff-merges=first-parent',
        '--root',
        '--reverse',
        '--no-renames',
        '--name-status',
        '-z',
        '--format=%x01%H',
        rev,
        '--',
        QUEUE_FILE,
        SESSIONS,
        PLANS,
        SPECS,
      ]).toString('utf8'),
    ).map((commit) => ({ ...commit, onMain, changes: commit.changes.filter((c) => isRelevant(c.path)) }));
  const commits = [
    ...log('refs/heads/main', true),
    ...log(lead === null ? 'refs/heads/main..HEAD' : `refs/heads/main..${lead}`, false),
  ];
  const wanted = commits.flatMap((c) => c.changes.filter((x) => x.status !== 'D').map((x) => `${c.hash}:${x.path}`));
  const blobs = readObjects([...new Set(wanted)]);
  // main's first-parent hashes are newest first, so a commit is shared when it is no newer than the oldest cut.
  const position = new Map(facts.mainLine.map((hash, i) => [hash, i]));
  const oldestCut = Math.max(-1, ...facts.cuts.map(({ cut }) => position.get(cut) ?? Infinity));
  const steps = commits.map((c) => ({
    hash: c.hash,
    onMain: c.onMain,
    shared: !c.onMain || facts.cuts.length === 0 || position.get(c.hash) >= oldestCut,
    files: Object.fromEntries(
      c.changes.map((x) => [x.path, x.status === 'D' ? null : blobs.get(`${c.hash}:${x.path}`)]),
    ),
  }));
  const final = lead === null ? currentFiles(queueText) : commitFiles(lead);
  steps.push({ hash: null, onMain: false, full: true, tip: mainCheckedOut && lead === null, files: final });
  const refs = reconciledRequests(steps);
  const texts = readObjects([...new Set(refs.map((r) => `${r.ref}:${SPECS}/${r.slug}-spec.md`))]);
  const refSpecs = Object.fromEntries(
    refs.map((r) => [refKey(r.ref, r.slug), texts.get(`${r.ref}:${SPECS}/${r.slug}-spec.md`)]),
  );
  const decides = mainDecides(lead ?? 'HEAD', final[QUEUE_FILE] ?? null);
  return { ...replay({ steps, refSpecs, mainDecides: decides }), mainDecides: decides };
}

const hasEntry = (queue) => queue.features.length > 0 || queue.relief !== null;

// A done Relief is shown nowhere and pauses nothing.
const openRelief = (relief) => (relief?.done ? null : relief);

// The Relief part of the status: the replayed Relief with its state, Product line, and command, or null.
function liveRelief(source, held, branch, modified, facts) {
  if (held === null) return null;
  const { relief, heldAt, owned, landed } = held;
  const spec = source.read(`${SPECS}/${relief.product}-spec.md`);
  const plan = planFacts(source, relief.product, modified.includes(relief.product));
  return {
    ...relief,
    ...reliefState({ heldAt, branch, ...facts }),
    ...reliefStatus({ relief, sessions: source.list(SESSIONS, /^context-.*\.md$/), owned, landed, spec, plan }),
  };
}

// The facts of one Plan from `source`, or undefined when it has none. `changed` is true when the leading branch changes the Product.
function planFacts(source, slug, changed) {
  const planText = source.read(`${PLANS}/${slug}/plan.md`);
  const next = nextOf(planText);
  if (planText === null || next === null) return undefined;
  let kinds = {};
  for (const part of next.split(';')) {
    const phase = /^P(\d+)\s+S\d/.exec(part.trim())?.[1];
    if (phase !== undefined) kinds = { ...kinds, ...kindsOf(source, slug, phase) };
  }
  const changedSpec = specChanged(source, slug, planText);
  return { next, specChanged: changedSpec, kinds, green: isGreen(planText, next, changedSpec), changed };
}

// The facts of the first Feature's Products, read from `source`. `modified` holds the slugs the leading branch changes.
function liveFacts(source, features, entry, modified) {
  const specs = {};
  const plans = {};
  for (const slug of features[0].products) {
    const spec = source.read(`${SPECS}/${slug}-spec.md`);
    if (spec !== null) specs[slug] = spec;
    const facts = planFacts(source, slug, modified.includes(slug));
    if (facts !== undefined) plans[slug] = facts;
  }
  return {
    features,
    sessions: source.list(SESSIONS, /^context-.*\.md$/),
    owned: entry.owned,
    landed: entry.landed,
    specs,
    plans,
  };
}

// The Mismatch lines of every open Entry, in file order, read from `source`.
function mismatchesOf(source, open) {
  if (open.length === 0) return [];
  const sessions = source.list(SESSIONS, /^context-.*\.md$/);
  return open.flatMap((entry) => {
    const specs = {};
    for (const slug of entry.feature.products) {
      const spec = source.read(`${SPECS}/${slug}-spec.md`);
      if (spec !== null) specs[slug] = spec;
    }
    const sourceMissing = entry.feature.source !== undefined && source.read(entry.feature.source) === null;
    return mismatchLines({ feature: entry.feature, sessions, owned: entry.owned, specs, sourceMissing });
  });
}

// The replayed Relief in the shape of an Entry, for its Mismatch lines.
const reliefEntry = ({ relief, owned }) => ({ feature: { name: relief.name, products: [relief.product] }, owned });

// The slugs of the Products that `branch` changes against main, sorted.
function changedProducts(branch) {
  const res = gitRun(['diff', '--name-only', '-z', `main...${branch}`]);
  if (res.status !== 0) throw new Error(`git diff failed: ${res.stderr.split(/\r?\n/)[0]}`);
  const slugs = new Set();
  for (const path of res.stdout.split('\0')) {
    const slug =
      /^\.workflow\/plans\/([^/]+)\//.exec(path)?.[1] ?? /^\.workflow\/specs\/(.+)-spec\.md$/.exec(path)?.[1];
    if (slug !== undefined) slugs.add(slug);
  }
  return [...slugs].sort();
}

const RETIRE = 'workflow/retire-';
const RETIRE_COMMAND = ['/retire', 'product'].join('-');

// The open Working Branches as [{ name, products }], sorted by name.
function openBranches(branch, detached) {
  if (detached) return [];
  const names =
    branch === 'main'
      ? (() => {
          const res = gitRun(['for-each-ref', '--format=%(refname:short)', 'refs/heads/workflow/']);
          if (res.status !== 0) throw new Error(`git for-each-ref failed: ${res.stderr.split(/\r?\n/)[0]}`);
          return res.stdout.split(/\r?\n/).filter((name) => name !== '');
        })()
      : [branch];
  return [...new Set(names)]
    .sort()
    .map((name) => ({ name, products: changedProducts(name) }))
    .filter((b) => b.name.startsWith(RETIRE) || (b.name !== 'main' && b.products.length > 0));
}

// main's first-parent hashes and the commit of it that each open branch was cut from, as reliefState reads them. Git is
// asked only when a branch is open and the queue or main holds a Relief. A merge base is no cut commit: merging main moves it.
function cutFacts(queue, branches) {
  if (branches.length === 0 || (queue.relief === null && mainRelief() === null)) return { mainLine: [], cuts: [] };
  const firstParents = (name) =>
    gitBytes(['rev-list', '--first-parent', `refs/heads/${name}`])
      .toString('utf8')
      .split('\n')
      .filter((hash) => hash !== '');
  const mainLine = firstParents('main');
  const onMain = new Set(mainLine);
  return {
    mainLine,
    cuts: branches.map(({ name }) => ({ name, cut: firstParents(name).find((hash) => onMain.has(hash)) ?? null })),
  };
}

// The cutFacts of the branch that is checked out.
function currentCuts(queue) {
  const head = gitRun(['symbolic-ref', '-q', '--short', 'HEAD']);
  return cutFacts(queue, openBranches(head.stdout.trim(), head.status !== 0));
}

// The first failing check of the repository, or null.
function precheck() {
  if (!existsSync('.workflow')) return result(3, ['queue: no-workflow-folder: run /brain-storm to start.']);
  if (gitRun(['rev-parse', '--is-inside-work-tree']).status !== 0) return result(3, ['queue: not-a-git-repository']);
  const main = gitRun(['show-ref', '--verify', '--quiet', 'refs/heads/main']);
  if (main.status === 1) return result(3, ["queue: missing-main: /queue requires a local 'main' branch."]);
  if (main.status !== 0) return result(1, [`queue: git-failed: ${main.stderr.split(/\r?\n/)[0]}`]);
  return null;
}

const malformed = (detail) =>
  result(1, [`queue: malformed: ${detail}`, `Repair ${QUEUE_FILE} by hand or restore it from git, then rerun.`]);

// The repository facts behind the status: the replayed Entries and Relief, read from the leading open Working Branch on
// main and else from the working tree. Returns a { code, lines } stop when a check or a Git command fails.
function gather(queueText) {
  const failed = precheck();
  if (failed) return failed;
  const head = gitRun(['symbolic-ref', '-q', '--short', 'HEAD']);
  if (head.status > 1 || head.status < 0) return result(1, [`queue: git-failed: ${head.stderr.split(/\r?\n/)[0]}`]);
  const detached = head.status !== 0;
  const branch = detached ? 'detached HEAD' : head.stdout.trim();
  const merging = gitRun(['rev-parse', '-q', '--verify', 'MERGE_HEAD']).status === 0;
  const parsed = parseQueue(queueText ?? (existsSync(QUEUE_FILE) ? readFileSync(QUEUE_FILE, 'utf8') : null));
  if (!parsed.ok) return malformed(parsed.detail);
  let open = [];
  let held = null;
  let branches;
  let facts;
  try {
    branches = openBranches(branch, detached);
    facts = cutFacts(parsed.queue, branches);
    if (needsReplay(parsed.queue)) {
      const replayed = history(null, queueText, branch === 'main', facts);
      open = replayed.entries.filter((entry) => !entry.done);
      held = openRelief(replayed.relief);
    }
  } catch (err) {
    return result(1, [`queue: git-failed: ${err.message.split(/\r?\n/)[0]}`]);
  }
  let lead = null;
  if (branches.length > 0) {
    lead = branch === 'main' ? leadingBranch({ branches, held, feature: open[0]?.feature, ...facts }) : branches[0];
  }
  let allDone = open.length === 0 && parsed.queue.features.length > 0;
  if (lead !== null && branch === 'main') {
    const rev = `refs/heads/${lead.name}`;
    try {
      const leadParsed = parseQueue(commitSource(rev).read(QUEUE_FILE));
      if (!leadParsed.ok) {
        return result(1, [
          `queue: malformed: ${leadParsed.detail}`,
          `Repair ${QUEUE_FILE} by hand or restore it from git, then rerun.`,
        ]);
      }
      const replayed = needsReplay(leadParsed.queue) ? history(rev, null, false, facts) : { entries: [], relief: null };
      open = replayed.entries.filter((entry) => !entry.done);
      held = openRelief(replayed.relief);
      allDone = open.length === 0 && leadParsed.queue.features.length > 0;
    } catch (err) {
      return result(1, [`queue: git-failed: ${err.message.split(/\r?\n/)[0]}`]);
    }
  }
  const source = lead !== null && branch === 'main' ? commitSource(lead.name) : treeSource;
  const modified = lead === null ? [] : lead.products;
  const readBranch = lead === null ? branch : lead.name;
  return { branch, detached, merging, branches, facts, lead, open, held, allDone, source, modified, readBranch };
}

// The Relief facts that status() computes, for another script: null with no Relief that is open, a { code, lines } stop,
// or { state, name, product, route, sessions }. `sessions` holds the paths of the Relief's final Sessions that no other
// Session supersedes, sorted by name.
export function reliefFacts() {
  const gathered = gather();
  if (gathered.code !== undefined) return gathered;
  const { held, source, readBranch, facts } = gathered;
  if (held === null) return null;
  const { relief, heldAt, owned } = held;
  const texts = source.list(SESSIONS, /^context-.*\.md$/);
  const belonging = owned
    .filter((file) => texts[file] !== undefined)
    .map((file) => ({ file, ...sessionFacts(texts[file]) }));
  return {
    state: reliefState({ heldAt, branch: readBranch, ...facts }).state,
    name: relief.name,
    product: relief.product,
    route: relief.route,
    sessions: activeSessions(belonging)
      .filter((x) => x.status === 'final')
      .map((x) => x.file)
      .sort()
      .map((file) => `${SESSIONS}/${file}`),
  };
}

function status({ queueText } = {}) {
  const gathered = gather(queueText);
  if (gathered.code !== undefined) return gathered;
  const { branch, detached, merging, branches, facts, lead, open, held, allDone, source, modified, readBranch } =
    gathered;
  const relief = liveRelief(source, held, readBranch, modified, facts);
  let next = null;
  if (lead !== null && lead.name.startsWith(RETIRE)) {
    next = `${RETIRE_COMMAND} ${lead.name.slice(RETIRE.length)}`;
  } else if (lead !== null) {
    // A Feature that an active Relief pauses is not active, so its declared order does not count.
    const declared = relief?.state === 'active' ? [] : (open[0]?.feature.products ?? []);
    const order = [
      ...declared.filter((slug) => modified.includes(slug)),
      ...modified.filter((slug) => !declared.includes(slug)),
    ];
    const plans = {};
    for (const slug of order) {
      const facts = planFacts(source, slug, true);
      if (facts !== undefined) plans[slug] = facts;
    }
    next = openBranchNext(order, plans);
  }
  let blocked = null;
  if (detached) blocked = 'HEAD is detached: switch to main or a Working Branch.';
  else if (merging) blocked = 'a merge is in progress: resolve the conflicts and commit the merge.';
  return result(
    0,
    renderStatus({
      branch: readBranch,
      open: open.length,
      parked: parkedIncubations(source.list(INCUBATIONS, /./)),
      live:
        open.length === 0
          ? null
          : featureStatus(
              liveFacts(
                source,
                open.map((entry) => entry.feature),
                open[0],
                modified,
              ),
            ),
      relief,
      allDone,
      warning: branches.map((b) => b.name),
      next,
      blocked,
      mismatch: mismatchesOf(source, relief?.state === 'active' ? [...open, reliefEntry(held)] : open),
    }),
  );
}

const crlfToLf = (text) => text.replace(/\r\n/g, '\n');

// The object id of the first line of `git ls-files -s` or `git ls-tree` output, or null when empty.
const objectId = (text) => /^\d+ (?:blob )?([0-9a-f]+)/.exec(text)?.[1] ?? null;

// The first failing check of the Git state that preview and apply share, or null.
function gitStop(current) {
  const head = gitRun(['symbolic-ref', '-q', '--short', 'HEAD']);
  if (head.status > 1 || head.status < 0) return result(1, [`queue: git-failed: ${head.stderr.split(/\r?\n/)[0]}`]);
  if (head.status !== 0) return result(3, ['queue: detached-head']);
  if (gitRun(['rev-parse', '-q', '--verify', 'MERGE_HEAD']).status === 0)
    return result(3, ['queue: merge-in-progress']);
  const branch = head.stdout.trim();
  if (branch === 'main') {
    let branches;
    try {
      branches = openBranches(branch, false);
    } catch (err) {
      return result(1, [`queue: git-failed: ${err.message.split(/\r?\n/)[0]}`]);
    }
    if (branches.length > 0) {
      let lead = branches[0];
      try {
        const parsed = parseQueue(current);
        if (parsed.ok && needsReplay(parsed.queue)) {
          const facts = cutFacts(parsed.queue, branches);
          const replayed = history(null, current, true, facts);
          const feature = replayed.entries.find((entry) => !entry.done)?.feature;
          lead = leadingBranch({ branches, held: openRelief(replayed.relief), feature, ...facts });
        }
      } catch (err) {
        return result(1, [`queue: git-failed: ${err.message.split(/\r?\n/)[0]}`]);
      }
      return result(3, [`queue: open-working-branch: switch to ${lead.name}, then rerun.`]);
    }
  }
  const indexed = gitRun(['ls-files', '-s', '--', QUEUE_FILE]);
  const committed = gitRun(['ls-tree', 'HEAD', '--', QUEUE_FILE]);
  if (indexed.status !== 0 || committed.status !== 0) {
    return result(1, [`queue: git-failed: ${(indexed.status !== 0 ? indexed : committed).stderr.split(/\r?\n/)[0]}`]);
  }
  const headId = objectId(committed.stdout);
  let dirty = objectId(indexed.stdout) !== headId;
  if (!dirty) {
    const headText = headId === null ? null : gitRun(['cat-file', 'blob', `HEAD:${QUEUE_FILE}`]);
    if (headText !== null && headText.status !== 0)
      return result(1, [`queue: git-failed: ${headText.stderr.split(/\r?\n/)[0]}`]);
    const headBody = headText === null ? null : crlfToLf(headText.stdout);
    const workBody = current === null ? null : crlfToLf(current);
    dirty = headBody !== workBody;
  }
  if (dirty) return result(3, ['queue: queue-uncommitted: commit or restore .workflow/feature-queue.json first.']);
  return null;
}

// Runs the checks that preview and apply share: { code, lines } on a refusal, else { ok: true, newText, current, empty }.
function checkChanges() {
  const failed = precheck();
  if (failed) return failed;
  const current = readIfExists(QUEUE_FILE);
  const stopped = gitStop(current);
  if (stopped) return stopped;
  const parsed = parseQueue(current);
  if (!parsed.ok) return malformed(parsed.detail);
  const changes = parseChanges(readFileSync(0, 'utf8'));
  if (!changes.ok) return result(3, [`queue: invalid-change: ${changes.detail}`]);
  let facts;
  let notDone = [];
  let inFlight = null;
  let fileReliefState = null;
  let otherRelief = null;
  let behind = null;
  // gitStop has refused a detached HEAD.
  const branch = gitRun(['symbolic-ref', '-q', '--short', 'HEAD']).stdout.trim();
  try {
    if (needsReplay(parsed.queue)) {
      facts = currentCuts(parsed.queue);
      const replayed = history(null, null, false, facts);
      const held = replayed.relief;
      if (held !== null) fileReliefState = held.done ? 'done' : reliefState({ heldAt: held.heldAt, ...facts }).state;
      const own = parsed.queue.relief;
      if (replayed.mainDecides && !(own !== null && held !== null && isSameRelief(own, held.relief))) {
        // The file does not hold main's Relief; one that it still holds, main has dropped or removed.
        if (held !== null && !held.done) otherRelief = { name: held.relief.name, state: fileReliefState };
        fileReliefState = own === null ? null : 'done';
      }
      // The file holds the merge base's Relief, and main has since changed it.
      const onMainNow = mainRelief();
      if (replayed.mainDecides && !sameRelief(own, onMainNow)) behind = { branch, relief: onMainNow };
      const open = replayed.entries.filter((entry) => !entry.done);
      notDone = open.map((entry) => entry.feature.name);
      if (open.length > 0) {
        const live = featureStatus(
          liveFacts(
            treeSource,
            open.map((entry) => entry.feature),
            open[0],
            [],
          ),
        );
        const stages = live.products.map((line) => /^- \S+: ([a-z ]+?)(?: \(|$)/.exec(line)?.[1]);
        if (stages.some((stage) => stage !== 'needs session')) inFlight = live.active;
      }
    }
  } catch (err) {
    return result(1, [`queue: git-failed: ${err.message.split(/\r?\n/)[0]}`]);
  }
  const sources = {};
  for (const change of changes.changes) {
    if ('source' in change) sources[change.source] = readIfExists(change.source);
  }
  const applied = applyChanges(parsed.queue, changes.changes, {
    notDone,
    inFlight,
    sources,
    reliefState: fileReliefState,
    newReliefState: branch === 'main' ? 'active' : 'pending',
    mainQueue: mainQueue(),
    otherRelief,
    behind,
  });
  if (!applied.ok) return result(3, [applied.line]);
  let queue = applied.queue;
  if (hasEntry(queue)) {
    let after;
    try {
      after = history(null, formatQueue(queue), false, facts ?? currentCuts(parsed.queue));
    } catch (err) {
      return result(1, [`queue: git-failed: ${err.message.split(/\r?\n/)[0]}`]);
    }
    const doneNames = new Set(after.entries.filter((entry) => entry.done).map((entry) => entry.feature.name));
    const landed = changes.changes.find(
      (c) => (c.op === 'add-feature' || c.op === 'amend-feature') && doneNames.has(c.name),
    );
    if (landed !== undefined) return result(3, [`queue: already-landed: ${landed.name}`]);
    // main's done Relief can have another name than the file's, and a Feature can have taken that name.
    if (after.relief?.done && queue.relief?.name === after.relief.relief.name) doneNames.add(after.relief.relief.name);
    queue = removeDone(queue, doneNames);
  }
  return { ok: true, newText: formatQueue(queue), current, empty: !hasEntry(queue) };
}

function preview() {
  const checked = checkChanges();
  if (!checked.ok) return checked;
  const shown = status({ queueText: checked.newText });
  return shown.code === 0 ? result(0, ['Preview: nothing is written.', ...shown.lines]) : shown;
}

function apply() {
  const checked = checkChanges();
  if (!checked.ok) return checked;
  const { newText, current } = checked;
  const unchanged = current === null ? checked.empty : newText === current.replace(/\r\n/g, '\n');
  if (unchanged) return status();
  const reparsed = parseQueue(newText);
  if (!reparsed.ok) return malformed(reparsed.detail);
  const indexPath = gitRun(['rev-parse', '--git-path', 'index']);
  if (indexPath.status !== 0) return result(1, [`queue: git-failed: ${indexPath.stderr.split(/\r?\n/)[0]}`]);
  const indexFile = resolve(indexPath.stdout.trim());
  const indexBefore = readFileSync(indexFile);
  const fileBefore = existsSync(QUEUE_FILE) ? readFileSync(QUEUE_FILE) : null;
  writeFileSync(QUEUE_FILE, newText);
  const add = gitRun(['add', '--', QUEUE_FILE]);
  const commit = add.status === 0 ? gitRun(['commit', '-q', '-m', COMMIT_SUBJECT, '--', QUEUE_FILE]) : add;
  if (commit.status !== 0) {
    writeFileSync(indexFile, indexBefore);
    if (fileBefore === null) rmSync(QUEUE_FILE, { force: true });
    else writeFileSync(QUEUE_FILE, fileBefore);
    return result(1, [
      'queue: commit-failed',
      ...(commit.stdout + '\n' + commit.stderr).split(/\r?\n/).filter((line) => line.trim() !== ''),
    ]);
  }
  const sha = gitRun(['rev-parse', '--short', 'HEAD']);
  const branch = gitRun(['symbolic-ref', '-q', '--short', 'HEAD']);
  if (sha.status !== 0 || branch.status !== 0)
    return result(1, [`queue: git-failed: ${(sha.status !== 0 ? sha : branch).stderr.split(/\r?\n/)[0]}`]);
  const shown = status();
  return shown.code === 0
    ? result(0, [`Committed ${sha.stdout.trim()} on ${branch.stdout.trim()}.`, ...shown.lines])
    : shown;
}

function runCli(argv) {
  if (argv.length === 1 && argv[0] === 'status') return status();
  if (argv.length === 1 && argv[0] === 'preview') return preview();
  if (argv.length === 1 && argv[0] === 'apply') return apply();
  return result(2, [USAGE]);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { code, lines } = runCli(process.argv.slice(2));
  process[code === 0 ? 'stdout' : 'stderr'].write(`${lines.join('\n')}\n`);
  process.exitCode = code;
}
