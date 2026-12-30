// Every decision of `queue.mjs`: the status, the Relief facts, and the checks of a change to the Feature Queue.
// No file, Git, or process access: the repository is read only through the `repo` object that the caller passes.
// The working tree: read(path) -> text or null; list(dir, pattern) -> { name: text }; planSlugs() -> [folder name].
// One commit: readAt(rev, path) -> text or null; listAt(rev, dir, pattern) -> { name: text };
// filesAt(rev) -> { path: text } of the paths that `isRelevant` accepts; texts(names) -> Map of `<commit>:<path>`.
// Git: head() -> { branch, detached }; merging(); workflowBranches(); changedPaths(branch); firstParents(branch);
// mergeBase(rev); mainCommits() and commitsSinceMain(rev) -> what `parseLog` returns, oldest first.
// read, list, planSlugs, readAt, listAt, and merging never throw for a missing path or commit; the others throw.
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
  QUEUE_FILE,
  isRelevant,
  isSameRelief,
  reconciledRequests,
  refKey,
  replay,
  sameRelief,
} from './queue-history-core.mjs';

const INCUBATIONS = '.workflow/incubations';
const SESSIONS = '.workflow/sessions';
const SPECS = '.workflow/specs';
const PLANS = '.workflow/plans';

const result = (code, lines) => ({ code, lines });

const gitFailed = (err) => result(1, [`queue: git-failed: ${err.message.split(/\r?\n/)[0]}`]);

// Where `.workflow/` texts are read from: the working tree, or one commit.
const treeSource = (repo) => ({
  repo,
  read: (path) => repo.read(path),
  list: (dir, pattern) => repo.list(dir, pattern),
});

const commitSource = (repo, rev) => ({
  repo,
  read: (path) => repo.readAt(rev, path),
  list: (dir, pattern) => repo.listAt(rev, dir, pattern),
});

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
  const atRef = source.repo.readAt(ref, `${SPECS}/${slug}-spec.md`);
  if (atRef === null) return true;
  return atRef.replace(/\r\n/g, '\n') !== spec.replace(/\r\n/g, '\n');
}

// The current text of every path that the history replay reads, as { path: text }.
function currentFiles(repo, queueText) {
  const files = {};
  const queue = queueText ?? repo.read(QUEUE_FILE);
  if (queue !== null) files[QUEUE_FILE] = queue;
  for (const [name, text] of Object.entries(repo.list(SESSIONS, /^context-.*\.md$/)))
    files[`${SESSIONS}/${name}`] = text;
  for (const [name, text] of Object.entries(repo.list(SPECS, /-spec\.md$/))) files[`${SPECS}/${name}`] = text;
  for (const slug of repo.planSlugs()) {
    const text = repo.read(`${PLANS}/${slug}/plan.md`);
    if (text !== null) files[`${PLANS}/${slug}/plan.md`] = text;
  }
  return files;
}

// The queue that `rev` has committed, or null with no file or a malformed one.
function committedQueue(repo, rev) {
  const text = repo.readAt(rev, QUEUE_FILE);
  const parsed = text === null ? null : parseQueue(text);
  return parsed?.ok ? parsed.queue : null;
}

const mainQueue = (repo) => committedQueue(repo, 'refs/heads/main');
const mainRelief = (repo) => mainQueue(repo)?.relief ?? null;

// The replay is needed for a queue with an Entry, and for a Relief that only main holds.
const needsReplay = (repo, queue) => hasEntry(queue) || mainRelief(repo) !== null;

// Whether main's Relief counts for the queue `text` that is read from `rev`: the queue holds the Relief that it held at the
// merge base with main, so it did not change it. A merge base is right here, because merging main brings its queue along.
function mainDecides(repo, rev, text) {
  const read = parseQueue(text);
  if (!read.ok || (read.queue.relief === null && mainRelief(repo) === null)) return false;
  const base = repo.mergeBase(rev);
  const baseQueue = base === null ? null : committedQueue(repo, base);
  return sameRelief(read.queue.relief, baseQueue?.relief ?? null);
}

// The replay of main's history, the steps not on main, and the final texts (the working tree, or the commit `lead`):
// { entries: [{ feature, done, owned, landed }], relief, mainDecides }. `mainCheckedOut` lets the working tree count as main's.
// `facts` is what cutFacts gives for the open Working Branches.
function history(repo, { lead = null, queueText = null, mainCheckedOut = false, facts = { mainLine: [], cuts: [] } }) {
  const marked = (log, onMain) =>
    log.map((commit) => ({ ...commit, onMain, changes: commit.changes.filter((c) => isRelevant(c.path)) }));
  const commits = [...marked(repo.mainCommits(), true), ...marked(repo.commitsSinceMain(lead ?? 'HEAD'), false)];
  const wanted = commits.flatMap((c) => c.changes.filter((x) => x.status !== 'D').map((x) => `${c.hash}:${x.path}`));
  const blobs = repo.texts([...new Set(wanted)]);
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
  const final = lead === null ? currentFiles(repo, queueText) : repo.filesAt(lead);
  steps.push({ hash: null, onMain: false, full: true, tip: mainCheckedOut && lead === null, files: final });
  const refs = reconciledRequests(steps);
  const texts = repo.texts([...new Set(refs.map((r) => `${r.ref}:${SPECS}/${r.slug}-spec.md`))]);
  const refSpecs = Object.fromEntries(
    refs.map((r) => [refKey(r.ref, r.slug), texts.get(`${r.ref}:${SPECS}/${r.slug}-spec.md`)]),
  );
  const decides = mainDecides(repo, lead ?? 'HEAD', final[QUEUE_FILE] ?? null);
  return { ...replay({ steps, refSpecs, mainDecides: decides }), mainDecides: decides };
}

const hasEntry = (queue) => queue.features.length > 0 || queue.relief !== null;

// A done Relief is shown nowhere and pauses nothing.
const openRelief = (relief) => (relief?.done ? null : relief);

// The Relief part of the status: the replayed Relief with its state, Product line, and command, or null.
function liveRelief({ source, held, branch, modified, facts }) {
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
function changedProducts(repo, branch) {
  const slugs = new Set();
  for (const path of repo.changedPaths(branch)) {
    const slug =
      /^\.workflow\/plans\/([^/]+)\//.exec(path)?.[1] ?? /^\.workflow\/specs\/(.+)-spec\.md$/.exec(path)?.[1];
    if (slug !== undefined) slugs.add(slug);
  }
  return [...slugs].sort();
}

const RETIRE = 'workflow/retire-';
const RETIRE_COMMAND = ['/retire', 'product'].join('-');

// The open Working Branches as [{ name, products }], sorted by name.
function openBranches(repo, branch, detached) {
  if (detached) return [];
  const names = branch === 'main' ? repo.workflowBranches() : [branch];
  return [...new Set(names)]
    .sort()
    .map((name) => ({ name, products: changedProducts(repo, name) }))
    .filter((b) => b.name.startsWith(RETIRE) || (b.name !== 'main' && b.products.length > 0));
}

// main's first-parent hashes and the commit of it that each open branch was cut from, as reliefState reads them. Git is
// asked only when a branch is open and the queue or main holds a Relief. A merge base is no cut commit: merging main moves it.
function cutFacts(repo, queue, branches) {
  if (branches.length === 0 || (queue.relief === null && mainRelief(repo) === null)) return { mainLine: [], cuts: [] };
  const mainLine = repo.firstParents('main');
  const onMain = new Set(mainLine);
  return {
    mainLine,
    cuts: branches.map(({ name }) => ({ name, cut: repo.firstParents(name).find((hash) => onMain.has(hash)) ?? null })),
  };
}

// The cutFacts of the branch that is checked out.
function currentCuts(repo, queue) {
  const { branch, detached } = repo.head();
  return cutFacts(repo, queue, openBranches(repo, branch, detached));
}

const malformed = (detail) =>
  result(1, [`queue: malformed: ${detail}`, `Repair ${QUEUE_FILE} by hand or restore it from git, then rerun.`]);

// The open Entries and the open Relief of one replay.
const openOf = (replayed) => ({
  open: replayed.entries.filter((entry) => !entry.done),
  held: openRelief(replayed.relief),
});

// The open branches, their cuts, and what the working tree replays.
function treeFacts(repo, { queue, queueText, branch, detached }) {
  const branches = openBranches(repo, branch, detached);
  const facts = cutFacts(repo, queue, branches);
  if (!needsReplay(repo, queue)) return { branches, facts, open: [], held: null };
  const replayed = history(repo, { queueText, mainCheckedOut: branch === 'main', facts });
  return { branches, facts, ...openOf(replayed) };
}

// What the leading branch `lead` replays, or a { code, lines } stop.
function leadFacts(repo, lead, facts) {
  const rev = `refs/heads/${lead.name}`;
  try {
    const parsed = parseQueue(repo.readAt(rev, QUEUE_FILE));
    if (!parsed.ok) return malformed(parsed.detail);
    const replayed = needsReplay(repo, parsed.queue)
      ? history(repo, { lead: rev, facts })
      : { entries: [], relief: null };
    const { open, held } = openOf(replayed);
    return { open, held, allDone: open.length === 0 && parsed.queue.features.length > 0 };
  } catch (err) {
    return gitFailed(err);
  }
}

const leadOf = ({ branch, branches, held, open, facts }) => {
  if (branches.length === 0) return null;
  return branch === 'main' ? leadingBranch({ branches, held, feature: open[0]?.feature, ...facts }) : branches[0];
};

// The repository facts behind the status: the replayed Entries and Relief, read from the leading open Working Branch on
// main and else from the working tree. Returns a { code, lines } stop when the queue is malformed or a Git command fails.
function gather(repo, queueText) {
  let head;
  try {
    head = repo.head();
  } catch (err) {
    return gitFailed(err);
  }
  const { detached } = head;
  const branch = detached ? 'detached HEAD' : head.branch;
  const merging = repo.merging();
  const parsed = parseQueue(queueText ?? repo.read(QUEUE_FILE));
  if (!parsed.ok) return malformed(parsed.detail);
  let tree;
  try {
    tree = treeFacts(repo, { queue: parsed.queue, queueText, branch, detached });
  } catch (err) {
    return gitFailed(err);
  }
  const { branches, facts } = tree;
  const lead = leadOf({ branch, ...tree });
  const fromLead = lead !== null && branch === 'main';
  let entries = {
    open: tree.open,
    held: tree.held,
    allDone: tree.open.length === 0 && parsed.queue.features.length > 0,
  };
  if (fromLead) {
    entries = leadFacts(repo, lead, facts);
    if (entries.code !== undefined) return entries;
  }
  const source = fromLead ? commitSource(repo, lead.name) : treeSource(repo);
  const modified = lead === null ? [] : lead.products;
  const readBranch = lead === null ? branch : lead.name;
  return { detached, merging, branches, facts, lead, ...entries, source, modified, readBranch };
}

// The Relief facts that the status computes: null with no Relief that is open, a { code, lines } stop, or
// { state, name, product, route, sessions }. `sessions` holds the paths of the Relief's final Sessions that no other
// Session supersedes, sorted by name.
export function reliefResult(repo) {
  const gathered = gather(repo);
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

// The next command of the leading branch, or null with none.
function nextCommand({ lead, relief, open, source, modified }) {
  if (lead === null) return null;
  if (lead.name.startsWith(RETIRE)) return `${RETIRE_COMMAND} ${lead.name.slice(RETIRE.length)}`;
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
  return openBranchNext(order, plans);
}

function blockedLine(detached, merging) {
  if (detached) return 'HEAD is detached: switch to main or a Working Branch.';
  if (merging) return 'a merge is in progress: resolve the conflicts and commit the merge.';
  return null;
}

// The status of the queue `queueText`, or of the working tree's queue with none.
export function statusResult(repo, { queueText }) {
  const gathered = gather(repo, queueText);
  if (gathered.code !== undefined) return gathered;
  const { detached, merging, branches, facts, lead, open, held, allDone, source, modified, readBranch } = gathered;
  const relief = liveRelief({ source, held, branch: readBranch, modified, facts });
  const next = nextCommand({ lead, relief, open, source, modified });
  const blocked = blockedLine(detached, merging);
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

// The branch that leads on main for the queue `current`, among the open `branches`.
function mainLead(repo, current, branches) {
  const parsed = parseQueue(current);
  if (!parsed.ok || !needsReplay(repo, parsed.queue)) return branches[0];
  const facts = cutFacts(repo, parsed.queue, branches);
  const replayed = history(repo, { queueText: current, mainCheckedOut: true, facts });
  const feature = replayed.entries.find((entry) => !entry.done)?.feature;
  return leadingBranch({ branches, held: openRelief(replayed.relief), feature, ...facts });
}

// The stop for an open Working Branch while main is checked out, or null.
function openBranchStop(repo, current) {
  try {
    const branches = openBranches(repo, 'main', false);
    if (branches.length === 0) return null;
    const lead = mainLead(repo, current, branches);
    return result(3, [`queue: open-working-branch: switch to ${lead.name}, then rerun.`]);
  } catch (err) {
    return gitFailed(err);
  }
}

// The first failing check of HEAD, a merge, and the open Working Branches that preview and apply share, or null.
export function branchStop(repo, current) {
  let head;
  try {
    head = repo.head();
  } catch (err) {
    return gitFailed(err);
  }
  if (head.detached) return result(3, ['queue: detached-head']);
  if (repo.merging()) return result(3, ['queue: merge-in-progress']);
  return head.branch === 'main' ? openBranchStop(repo, current) : null;
}

// The state of the file's Relief, and main's Relief when the file does not hold it.
function reliefView(repo, own, replayed, facts) {
  const held = replayed.relief;
  let fileReliefState = null;
  let otherRelief = null;
  if (held !== null) fileReliefState = held.done ? 'done' : reliefState({ heldAt: held.heldAt, ...facts }).state;
  if (replayed.mainDecides && !(own !== null && held !== null && isSameRelief(own, held.relief))) {
    // The file does not hold main's Relief; one that it still holds, main has dropped or removed.
    if (held !== null && !held.done) otherRelief = { name: held.relief.name, state: fileReliefState };
    fileReliefState = own === null ? null : 'done';
  }
  return { fileReliefState, otherRelief };
}

// The active Feature when one of its Products is past `needs session`, or null.
function inFlightOf(repo, open) {
  if (open.length === 0) return null;
  const live = featureStatus(
    liveFacts(
      treeSource(repo),
      open.map((entry) => entry.feature),
      open[0],
      [],
    ),
  );
  const stages = live.products.map((line) => /^- \S+: ([a-z ]+?)(?: \(|$)/.exec(line)?.[1]);
  return stages.some((stage) => stage !== 'needs session') ? live.active : null;
}

// What the history says about the queue that a change is applied to.
function triage(repo, queue, branch) {
  if (!needsReplay(repo, queue)) {
    return { notDone: [], inFlight: null, fileReliefState: null, otherRelief: null, behind: null };
  }
  const facts = currentCuts(repo, queue);
  const replayed = history(repo, { facts });
  const own = queue.relief;
  const view = reliefView(repo, own, replayed, facts);
  // The file holds the merge base's Relief, and main has since changed it.
  const onMainNow = mainRelief(repo);
  const behind = replayed.mainDecides && !sameRelief(own, onMainNow) ? { branch, relief: onMainNow } : null;
  const open = replayed.entries.filter((entry) => !entry.done);
  return {
    facts,
    notDone: open.map((entry) => entry.feature.name),
    inFlight: inFlightOf(repo, open),
    ...view,
    behind,
  };
}

// The changed queue without its done Entries, as { queue }, or a { code, lines } refusal.
function withoutDone(repo, { queue, changes, facts, before }) {
  if (!hasEntry(queue)) return { queue };
  let after;
  try {
    after = history(repo, { queueText: formatQueue(queue), facts: facts ?? currentCuts(repo, before) });
  } catch (err) {
    return gitFailed(err);
  }
  const doneNames = new Set(after.entries.filter((entry) => entry.done).map((entry) => entry.feature.name));
  const landed = changes.find((c) => (c.op === 'add-feature' || c.op === 'amend-feature') && doneNames.has(c.name));
  if (landed !== undefined) return result(3, [`queue: already-landed: ${landed.name}`]);
  // main's done Relief can have another name than the file's, and a Feature can have taken that name.
  if (after.relief?.done && queue.relief?.name === after.relief.relief.name) doneNames.add(after.relief.relief.name);
  return { queue: removeDone(queue, doneNames) };
}

// Applies the changes of `readInput()` to the queue text `current`: { code, lines } on a refusal, else
// { ok: true, newText, current, empty }.
export function checkedChanges(repo, current, readInput) {
  const parsed = parseQueue(current);
  if (!parsed.ok) return malformed(parsed.detail);
  const changes = parseChanges(readInput());
  if (!changes.ok) return result(3, [`queue: invalid-change: ${changes.detail}`]);
  let branch;
  let seen;
  try {
    // The caller has refused a detached HEAD.
    branch = repo.head().branch;
    seen = triage(repo, parsed.queue, branch);
  } catch (err) {
    return gitFailed(err);
  }
  const sources = {};
  for (const change of changes.changes) {
    if ('source' in change) sources[change.source] = repo.read(change.source);
  }
  const applied = applyChanges(parsed.queue, changes.changes, {
    notDone: seen.notDone,
    inFlight: seen.inFlight,
    sources,
    reliefState: seen.fileReliefState,
    newReliefState: branch === 'main' ? 'active' : 'pending',
    mainQueue: mainQueue(repo),
    otherRelief: seen.otherRelief,
    behind: seen.behind,
  });
  if (!applied.ok) return result(3, [applied.line]);
  const kept = withoutDone(repo, {
    queue: applied.queue,
    changes: changes.changes,
    facts: seen.facts,
    before: parsed.queue,
  });
  if (kept.code !== undefined) return kept;
  return { ok: true, newText: formatQueue(kept.queue), current, empty: !hasEntry(kept.queue) };
}
