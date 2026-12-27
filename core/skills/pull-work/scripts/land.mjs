// Branch Landing library: reports whether the Working Branch is ready to land and merges a moved main.
// Writes only through `git merge` (sync).
// Exit 0: lines on stdout. Exit 2: usage on stderr. Exit 3: stop lines on stdout. Exit 4: nothing to land.
// Usage: node land.mjs <status|sync <slug>|land <slug> [--subject <text>]>   (run from the repository root)
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BranchStop, changedPaths, checkHead, folderLines, git, syncMain } from './branch.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const USAGE = 'usage: node land.mjs <status|sync <slug>|land <slug> [--subject <text>]>';
const NEXT_GREEN = /^(done|plan P\d+|carry-forward)$/;

const planPathOf = (slug) => `.workflow/plans/${slug}/plan.md`;
const nonEmpty = (text) => text.split(/\r?\n/).filter((line) => line !== '');

const completedText = (p) => (p.completed.length > 0 ? p.completed.join(', ') : 'none');

// A stop with exit 4: nothing to land.
export class NothingToLand extends Error {
  constructor(line) {
    super(line);
    this.lines = [line];
    this.code = 4;
  }
}

// Sorted unique slugs of the Products the branch changes against main.
export function modifiedProducts() {
  const res = git(['diff', '--name-only', '-z', 'main...HEAD']);
  if (res.status !== 0) throw new Error(`git diff failed: ${res.stderr.trim()}`);
  const slugs = new Set();
  // With `-z` each name is NUL-ended and unquoted.
  for (const path of res.stdout.split('\0').filter((name) => name !== '')) {
    const plan = /^\.workflow\/plans\/([^/]+)\//.exec(path);
    const spec = /^\.workflow\/specs\/(.+)-spec\.md$/.exec(path);
    if (plan) slugs.add(plan[1]);
    else if (spec) slugs.add(spec[1]);
  }
  return [...slugs].sort();
}

// Map of Phase ID -> status from the `## Phases` table of a plan text.
export function phaseRows(text) {
  const rows = new Map();
  let inPhases = false;
  for (const line of text.split(/\r?\n/)) {
    if (/^## /.test(line)) inPhases = /^## Phases\b/.test(line);
    else if (inPhases && line.startsWith('|')) {
      const cells = line
        .split('|')
        .slice(1, -1)
        .map((cell) => cell.trim());
      if (cells.length >= 3 && /^P\d+$/.test(cells[0])) rows.set(cells[0], cells[2]);
    }
  }
  return rows;
}

function reconcileUnchanged(slug) {
  const res = spawnSync(process.execPath, [join(HERE, 'reconcile-check.mjs'), 'status', slug], { encoding: 'utf8' });
  if (res.error) throw res.error;
  return res.status === 0 && res.stdout.trim() === 'unchanged';
}

const idNumber = (id) => Number(id.slice(1));

// The Product's landing facts at HEAD.
export function productState(slug) {
  if (!existsSync(planPathOf(slug))) {
    return { slug, hasPlan: false, next: null, green: true, completed: [] };
  }
  const text = readFileSync(planPathOf(slug), 'utf8');
  const nextLine = text.split(/\r?\n/).find((line) => /^- Next:/.test(line));
  const next = nextLine === undefined ? null : nextLine.replace(/^- Next:/, '').trim();
  const rows = phaseRows(text);
  const open = [...rows.values()].some((status) => status === 'in progress' || status === 'gating');
  const onMain = git(['show', `main:${planPathOf(slug)}`]);
  const mainRows = onMain.status === 0 ? phaseRows(onMain.stdout) : new Map();
  const completed = [...rows]
    .filter(([id, status]) => status === 'completed' && mainRows.get(id) !== 'completed')
    .map(([id]) => id)
    .sort((a, b) => idNumber(a) - idNumber(b));
  const green = !open && next !== null && NEXT_GREEN.test(next) && reconcileUnchanged(slug);
  return { slug, hasPlan: true, next, green, completed };
}

const range = (completed) =>
  completed.length === 1 ? completed[0] : `${completed[0]}-${completed[completed.length - 1]}`;

// The squash commit subject for the landed Products.
export function landSubject(products, branch) {
  const done = products.filter((product) => product.completed.length > 0).sort((a, b) => a.slug.localeCompare(b.slug));
  let subject = `feat: land ${branch}`;
  if (done.length === 1) subject = `feat(${done[0].slug}): land ${range(done[0].completed)}`;
  else if (done.length > 1) subject = `feat: land ${done.map((p) => `${p.slug} ${range(p.completed)}`).join(', ')}`;
  return subject.length > 100 ? `feat: land ${branch}` : subject;
}

function headName() {
  const head = git(['symbolic-ref', '-q', '--short', 'HEAD']);
  return head.status === 0 ? head.stdout.trim() : null;
}

function aheadCount() {
  const res = git(['rev-list', '--count', 'main..HEAD']);
  if (res.status !== 0) throw new Error(`git rev-list failed: ${res.stderr.trim()}`);
  return Number(res.stdout.trim());
}

// Branch, commits ahead of main, Product states, readiness, and the held Products.
export function landingState() {
  const branch = checkHead('pull-work', null);
  if (branch === 'main') throw new NothingToLand('Nothing to land: HEAD is on main.');
  const ahead = aheadCount();
  if (ahead === 0) throw new NothingToLand(`Nothing to land: ${branch} has no commits ahead of main.`);
  const products = modifiedProducts().map(productState);
  const held = products.filter((product) => !product.green);
  return { branch, ahead, products, ready: products.length > 0 && held.length === 0, held };
}

export function landingReady() {
  const branch = headName();
  if (branch === null || branch === 'main') return false;
  if (aheadCount() === 0) return false;
  const products = modifiedProducts().map(productState);
  return products.length > 0 && products.every((product) => product.green);
}

const mainMoved = () => git(['merge-base', '--is-ancestor', 'main', 'HEAD']).status !== 0;

function statusLines() {
  const state = landingState();
  if (!state.ready) {
    if (state.held.length === 0) {
      return { code: 3, lines: [`Landing held (no-product): ${state.branch} stays open.`] };
    }
    return {
      code: 3,
      lines: [
        `Landing held (sibling-mid-phase): ${state.branch} stays open.`,
        ...state.held.map((p) => `- ${p.slug}: Next: ${p.next}`),
      ],
    };
  }
  const lines = state.products.map((p) =>
    p.hasPlan
      ? `- ${p.slug}: completed ${completedText(p)}; green; Next: ${p.next}`
      : `- ${p.slug}: spec only; no Plan`,
  );
  return {
    code: 0,
    lines: [
      `Branch Landing ready on ${state.branch}:`,
      ...lines,
      `main moved ahead: ${mainMoved() ? 'yes' : 'no'}`,
      `On approve: squash-merge onto main as "${landSubject(state.products, state.branch)}", delete ${state.branch}, then commit plan ref updates when a Plan needs them.`,
    ],
  };
}

function syncLines(slug) {
  const branch = checkHead('pull-work', slug);
  if (branch === 'main') throw new NothingToLand('Nothing to land: HEAD is on main.');
  if (aheadCount() === 0) throw new NothingToLand(`Nothing to land: ${branch} has no commits ahead of main.`);
  const changed = changedPaths();
  if (changed.length > 0) {
    throw new BranchStop([
      `Uncommitted changes stop Branch Landing on ${branch}:`,
      ...folderLines(changed),
      `Commit finished work with /conventional-commit, or set experiments aside with git stash, then rerun /pull-work ${slug}.`,
    ]);
  }
  if (!mainMoved()) return ['main not moved: no merge needed.'];
  const sha = syncMain('pull-work', slug, branch);
  return [`Merged main into ${branch} (${sha === null ? 'no commit' : sha.slice(0, 7)}).`];
}

const short7 = (ref) => {
  const res = git(['rev-parse', '--short=7', ref]);
  if (res.status !== 0) throw new Error(`git rev-parse failed: ${res.stderr.trim()}`);
  return res.stdout.trim();
};

const mustGit = (args) => {
  const res = git(args);
  if (res.status !== 0) throw new Error(`git ${args[0]} failed: ${(res.stderr || res.stdout).trim()}`);
  return res;
};

const isAncestor = (sha, of) => git(['merge-base', '--is-ancestor', sha, of]).status === 0;

// The plan text with ref lines synced to the landed commit; same text when nothing needs it.
function syncedPlan(text, m7, specEdited, pre) {
  return text
    .split(/(\r?\n)/)
    .map((part) => {
      let m = /^(- Tests locked: `)([0-9a-f]{7,40})(`.*)$/s.exec(part);
      if (m) return `${m[1]}${m7}${m[3]}`;
      m = /^(- Reconciled: `)([0-9a-f]{7,40})(`.*)$/s.exec(part);
      if (m && (specEdited || !isAncestor(m[2], pre))) return `${m[1]}${m7}${m[3]}`;
      m = /^- Phase base: `([0-9a-f]{7,40})`/.exec(part);
      if (m && !isAncestor(m[1], pre)) return null;
      return part;
    })
    .reduce((acc, part, i, parts) => {
      if (part === null) return acc;
      // Drop the line break that followed a deleted line.
      if (i > 0 && parts[i - 1] === null && /^\r?\n$/.test(part)) return acc;
      return acc + part;
    }, '');
}

// The stop when the squash commit is rejected: main is reset and the Working Branch is kept.
function rejectedLanding(branch, pre, commit) {
  mustGit(['reset', '--hard', 'HEAD']);
  const squashMsg = git(['rev-parse', '--git-path', 'SQUASH_MSG']).stdout.trim();
  if (squashMsg !== '' && existsSync(squashMsg)) rmSync(squashMsg);
  mustGit(['switch', branch]);
  return {
    code: 5,
    lines: [
      `Landing stopped (hook-rejected): main stays at ${pre.slice(0, 7)}; ${branch} is kept.`,
      ...nonEmpty(commit.stdout),
      ...nonEmpty(commit.stderr),
    ].filter((line) => line.trim() !== ''),
  };
}

// Writes the ref lines of each Plan that changed; returns the Plans written.
function syncPlanRefs(slugs, m7, pre, m) {
  const diff = nonEmpty(mustGit(['diff', '--name-only', pre, m]).stdout);
  const updated = [];
  for (const s of slugs) {
    const path = planPathOf(s);
    if (!existsSync(path)) continue;
    const text = readFileSync(path, 'utf8');
    const next = syncedPlan(text, m7, diff.includes(`.workflow/specs/${s}-spec.md`), pre);
    if (next !== text) {
      writeFileSync(path, next);
      updated.push({ slug: s, path });
    }
  }
  return updated;
}

// Commits the synced Plan files. A hook rejection unstages them and returns the stop to report.
function commitRefSync(updated, m7) {
  const message =
    updated.length === 1
      ? `docs(${updated[0].slug}): sync plan refs after landing`
      : 'docs: sync plan refs after landing';
  mustGit(['add', ...updated.map((u) => u.path)]);
  const sync = git(['commit', '-m', message]);
  if (sync.status === 0) return { message };
  const paths = updated.map((u) => u.path);
  mustGit(['restore', '--staged', '--', ...paths]);
  return {
    stop: {
      code: 6,
      lines: [
        `Ref sync stopped (hook-rejected): ${m7} is on main; these plan files are updated but not committed:`,
        ...paths.map((p) => `- ${p}`),
        ...nonEmpty(sync.stdout)
          .concat(nonEmpty(sync.stderr))
          .filter((line) => line.trim() !== ''),
      ],
    },
  };
}

function landLines(slug, subjectArg) {
  const branch = checkHead('pull-work', null);
  if (branch === 'main') throw new NothingToLand('Nothing to land: HEAD is on main.');
  if (aheadCount() === 0) throw new NothingToLand(`Nothing to land: ${branch} has no commits ahead of main.`);
  const changed = changedPaths();
  if (changed.length > 0) {
    throw new BranchStop([
      `Uncommitted changes stop Branch Landing on ${branch}:`,
      ...folderLines(changed),
      `Commit finished work with /conventional-commit, or set experiments aside with git stash, then rerun /pull-work ${slug}.`,
    ]);
  }
  if (mainMoved()) {
    throw new BranchStop([
      `Landing stopped (main-moved-during-landing): main moved ahead of ${branch}.`,
      `Rerun /pull-work ${slug} to re-sync main and re-offer Branch Landing.`,
    ]);
  }
  const state = landingState();
  if (!state.ready) return { code: 3, lines: statusLines().lines };
  const subject = subjectArg ?? landSubject(state.products, branch);
  const slugs = state.products.map((p) => p.slug);
  const pre = mustGit(['rev-parse', 'main']).stdout.trim();
  mustGit(['switch', 'main']);
  mustGit(['merge', '--squash', branch]);
  const commit = git(['commit', '-m', subject]);
  if (commit.status !== 0) return rejectedLanding(branch, pre, commit);
  const m = mustGit(['rev-parse', 'HEAD']).stdout.trim();
  const m7 = short7(m);
  mustGit(['branch', '-D', branch]);
  const updated = syncPlanRefs(slugs, m7, pre, m);
  const lines = [`Landed: ${m7} ${subject}`];
  if (updated.length === 0) {
    lines.push('Ref sync: none');
  } else {
    const sync = commitRefSync(updated, m7);
    if (sync.stop) return sync.stop;
    lines.push(`Ref sync: ${short7('HEAD')} ${sync.message}`);
  }
  lines.push(`Deleted branch: ${branch}`);
  return { code: 0, lines };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [verb, slug, flag, subjectText] = process.argv.slice(2);
  const argc = process.argv.length - 2;
  const slugOk = /^[a-z0-9][a-z0-9-]*$/.test(slug ?? '');
  const landOk = verb === 'land' && slugOk && (argc === 2 || (argc === 4 && flag === '--subject' && subjectText));
  if (!((verb === 'status' && argc === 1) || (verb === 'sync' && argc === 2 && slugOk) || landOk)) {
    process.stderr.write(`${USAGE}\n`);
    process.exitCode = 2;
  } else {
    try {
      if (verb === 'status') {
        const out = statusLines();
        process.stdout.write(`${out.lines.join('\n')}\n`);
        process.exitCode = out.code;
      } else if (verb === 'land') {
        const out = landLines(slug, argc === 4 ? subjectText : null);
        process.stdout.write(`${out.lines.join('\n')}\n`);
        process.exitCode = out.code;
      } else {
        process.stdout.write(`${syncLines(slug).join('\n')}\n`);
      }
    } catch (err) {
      if (err instanceof BranchStop || err instanceof NothingToLand) {
        process.stdout.write(`${err.lines.join('\n')}\n`);
        process.exitCode = err.code;
      } else {
        process.stderr.write(`${err.message}\n`);
        process.exitCode = 1;
      }
    }
  }
}
