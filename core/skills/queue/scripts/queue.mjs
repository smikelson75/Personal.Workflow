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
import { featureStatus, isGreen, mismatchLines, openBranchNext, parkedIncubations, renderStatus } from './queue-core.mjs';
import { applyChanges, formatQueue, parseChanges, removeDone } from './queue-change-core.mjs';
import { parseQueue } from './queue-file-core.mjs';
import { QUEUE_FILE as QUEUE_PATH, isRelevant, parseLog, reconciledRequests, refKey, replay } from './queue-history-core.mjs';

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
  for (const [name, text] of Object.entries(readFolder(SESSIONS, /^context-.*\.md$/))) files[`${SESSIONS}/${name}`] = text;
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
  return Object.fromEntries(paths.map((path) => [path, blobs.get(`${rev}:${path}`)]).filter(([, text]) => text !== null && text !== undefined));
}

// The replay of main's history, the steps not on main, and the final texts (the working tree, or the commit `lead`):
// [{ feature, done, owned, landed }].
function history(lead = null, queueText = null) {
  const log = (rev, onMain) => parseLog(gitBytes(['log', '--first-parent', '-m', '--reverse', '--no-renames', '--name-status', '-z', '--format=%x01%H', rev, '--', QUEUE_FILE, SESSIONS, PLANS, SPECS]).toString('utf8'))
    .map((commit) => ({ ...commit, onMain, changes: commit.changes.filter((c) => isRelevant(c.path)) }));
  const commits = [...log('refs/heads/main', true), ...log(lead === null ? 'refs/heads/main..HEAD' : `refs/heads/main..${lead}`, false)];
  const wanted = commits.flatMap((c) => c.changes.filter((x) => x.status !== 'D').map((x) => `${c.hash}:${x.path}`));
  const blobs = readObjects([...new Set(wanted)]);
  const steps = commits.map((c) => ({
    hash: c.hash,
    onMain: c.onMain,
    files: Object.fromEntries(c.changes.map((x) => [x.path, x.status === 'D' ? null : blobs.get(`${c.hash}:${x.path}`)])),
  }));
  steps.push({ hash: null, onMain: false, full: true, files: lead === null ? currentFiles(queueText) : commitFiles(lead) });
  const refs = reconciledRequests(steps);
  const texts = readObjects([...new Set(refs.map((r) => `${r.ref}:${SPECS}/${r.slug}-spec.md`))]);
  const refSpecs = Object.fromEntries(refs.map((r) => [refKey(r.ref, r.slug), texts.get(`${r.ref}:${SPECS}/${r.slug}-spec.md`)]));
  return replay({ steps, refSpecs }).entries;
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
  return { features, sessions: source.list(SESSIONS, /^context-.*\.md$/), owned: entry.owned, landed: entry.landed, specs, plans };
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

// The slugs of the Products that `branch` changes against main, sorted.
function changedProducts(branch) {
  const res = gitRun(['diff', '--name-only', '-z', `main...${branch}`]);
  if (res.status !== 0) throw new Error(`git diff failed: ${res.stderr.split(/\r?\n/)[0]}`);
  const slugs = new Set();
  for (const path of res.stdout.split('\0')) {
    const slug = /^\.workflow\/plans\/([^/]+)\//.exec(path)?.[1] ?? /^\.workflow\/specs\/(.+)-spec\.md$/.exec(path)?.[1];
    if (slug !== undefined) slugs.add(slug);
  }
  return [...slugs].sort();
}

const RETIRE = 'workflow/retire-';
const RETIRE_COMMAND = ['/retire', 'product'].join('-');

// The open Working Branches as [{ name, products }], sorted by name.
function openBranches(branch, detached) {
  if (detached) return [];
  const names = branch === 'main' ? (() => {
    const res = gitRun(['for-each-ref', '--format=%(refname:short)', 'refs/heads/workflow/']);
    if (res.status !== 0) throw new Error(`git for-each-ref failed: ${res.stderr.split(/\r?\n/)[0]}`);
    return res.stdout.split(/\r?\n/).filter((name) => name !== '');
  })() : [branch];
  return [...new Set(names)].sort().map((name) => ({ name, products: changedProducts(name) }))
    .filter((b) => b.name.startsWith(RETIRE) || (b.name !== 'main' && b.products.length > 0));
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

const malformed = (detail) => result(1, [
  `queue: malformed: ${detail}`,
  `Repair ${QUEUE_FILE} by hand or restore it from git, then rerun.`,
]);

function status({ queueText } = {}) {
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
  let branches;
  try {
    if (parsed.queue.features.length > 0) open = history(null, queueText).filter((entry) => !entry.done);
    branches = openBranches(branch, detached);
  } catch (err) {
    return result(1, [`queue: git-failed: ${err.message.split(/\r?\n/)[0]}`]);
  }
  let lead = null;
  if (branches.length > 0) {
    const wanted = open[0]?.feature.products ?? [];
    lead = branch === 'main' ? branches.find((b) => b.products.some((slug) => wanted.includes(slug))) ?? branches[0] : branches[0];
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
      open = leadParsed.queue.features.length > 0 ? history(rev).filter((entry) => !entry.done) : [];
      allDone = open.length === 0 && leadParsed.queue.features.length > 0;
    } catch (err) {
      return result(1, [`queue: git-failed: ${err.message.split(/\r?\n/)[0]}`]);
    }
  }
  const source = lead !== null && branch === 'main' ? commitSource(lead.name) : treeSource;
  const modified = lead === null ? [] : lead.products;
  let next = null;
  if (lead !== null && lead.name.startsWith(RETIRE)) {
    next = `${RETIRE_COMMAND} ${lead.name.slice(RETIRE.length)}`;
  } else if (lead !== null) {
    const declared = open[0]?.feature.products ?? [];
    const order = [...declared.filter((slug) => modified.includes(slug)), ...modified.filter((slug) => !declared.includes(slug))];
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
  return result(0, renderStatus({
    branch: lead === null ? branch : lead.name,
    open: open.length,
    parked: parkedIncubations(source.list(INCUBATIONS, /./)),
    live: open.length === 0 ? null : featureStatus(liveFacts(source, open.map((entry) => entry.feature), open[0], modified)),
    allDone,
    warning: branches.map((b) => b.name),
    next,
    blocked,
    mismatch: mismatchesOf(source, open),
  }));
}

const crlfToLf = (text) => text.replace(/\r\n/g, '\n');

// The object id of the first line of `git ls-files -s` or `git ls-tree` output, or null when empty.
const objectId = (text) => /^\d+ (?:blob )?([0-9a-f]+)/.exec(text)?.[1] ?? null;

// The first failing check of the Git state that preview and apply share, or null.
function gitStop(current) {
  const head = gitRun(['symbolic-ref', '-q', '--short', 'HEAD']);
  if (head.status > 1 || head.status < 0) return result(1, [`queue: git-failed: ${head.stderr.split(/\r?\n/)[0]}`]);
  if (head.status !== 0) return result(3, ['queue: detached-head']);
  if (gitRun(['rev-parse', '-q', '--verify', 'MERGE_HEAD']).status === 0) return result(3, ['queue: merge-in-progress']);
  const branch = head.stdout.trim();
  if (branch === 'main') {
    let branches;
    try {
      branches = openBranches(branch, false);
    } catch (err) {
      return result(1, [`queue: git-failed: ${err.message.split(/\r?\n/)[0]}`]);
    }
    if (branches.length > 0) {
      let wanted = [];
      try {
        const parsed = parseQueue(current);
        if (parsed.ok && parsed.queue.features.length > 0) wanted = history(null, current).find((entry) => !entry.done)?.feature.products ?? [];
      } catch (err) {
        return result(1, [`queue: git-failed: ${err.message.split(/\r?\n/)[0]}`]);
      }
      const lead = branches.find((b) => b.products.some((slug) => wanted.includes(slug))) ?? branches[0];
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
    if (headText !== null && headText.status !== 0) return result(1, [`queue: git-failed: ${headText.stderr.split(/\r?\n/)[0]}`]);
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
  let notDone = [];
  let inFlight = null;
  try {
    if (parsed.queue.features.length > 0) {
      const open = history().filter((entry) => !entry.done);
      notDone = open.map((entry) => entry.feature.name);
      if (open.length > 0) {
        const live = featureStatus(liveFacts(treeSource, open.map((entry) => entry.feature), open[0], []));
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
  const applied = applyChanges(parsed.queue, changes.changes, { notDone, inFlight, sources });
  if (!applied.ok) return result(3, [applied.line]);
  let queue = applied.queue;
  if (queue.features.length > 0) {
    let after;
    try {
      after = history(null, formatQueue(queue));
    } catch (err) {
      return result(1, [`queue: git-failed: ${err.message.split(/\r?\n/)[0]}`]);
    }
    const doneNames = new Set(after.filter((entry) => entry.done).map((entry) => entry.feature.name));
    const landed = changes.changes.find((c) => (c.op === 'add-feature' || c.op === 'amend-feature') && doneNames.has(c.name));
    if (landed !== undefined) return result(3, [`queue: already-landed: ${landed.name}`]);
    queue = removeDone(queue, doneNames);
  }
  return { ok: true, newText: formatQueue(queue), current, empty: queue.features.length === 0 };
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
    return result(1, ['queue: commit-failed', ...(commit.stdout + '\n' + commit.stderr).split(/\r?\n/).filter((line) => line.trim() !== '')]);
  }
  const sha = gitRun(['rev-parse', '--short', 'HEAD']);
  const branch = gitRun(['symbolic-ref', '-q', '--short', 'HEAD']);
  if (sha.status !== 0 || branch.status !== 0) return result(1, [`queue: git-failed: ${(sha.status !== 0 ? sha : branch).stderr.split(/\r?\n/)[0]}`]);
  const shown = status();
  return shown.code === 0 ? result(0, [`Committed ${sha.stdout.trim()} on ${branch.stdout.trim()}.`, ...shown.lines]) : shown;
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
