// Every decision of the three verbs of `land.mjs`. No file, Git, or process access: the repository is read and written
// only through the `port` object that the caller passes, as `landing-port.mjs` builds it.
import { BranchStop, folderLines } from './branch-core.mjs';
import { squashLanding } from './land-squash-core.mjs';
import { phaseRows } from './plan-rows-core.mjs';

const USAGE = 'usage: node land.mjs <status|sync <slug>|land <slug> [--subject <text>]>';
const NEXT_GREEN = /^(done|plan P\d+|carry-forward)$/;

const planPathOf = (slug) => `.workflow/plans/${slug}/plan.md`;

const completedText = (p) => (p.completed.length > 0 ? p.completed.join(', ') : 'none');

// A stop with exit 4: nothing to land.
class NothingToLand extends Error {
  constructor(line) {
    super(line);
    this.lines = [line];
    this.code = 4;
  }
}

// Sorted unique slugs of the Products the branch changes against main.
export function changedProducts(port) {
  const slugs = new Set();
  for (const path of port.branchPaths()) {
    const plan = /^\.workflow\/plans\/([^/]+)\//.exec(path);
    const spec = /^\.workflow\/specs\/(.+)-spec\.md$/.exec(path);
    if (plan) slugs.add(plan[1]);
    else if (spec) slugs.add(spec[1]);
  }
  return [...slugs].sort();
}

const idNumber = (id) => Number(id.slice(1));

// The Product's landing facts at HEAD.
export function productFacts(slug, port) {
  const text = port.read(planPathOf(slug));
  if (text === null) {
    return { slug, hasPlan: false, next: null, green: true, completed: [] };
  }
  const nextLine = text.split(/\r?\n/).find((line) => /^- Next:/.test(line));
  const next = nextLine === undefined ? null : nextLine.replace(/^- Next:/, '').trim();
  const rows = phaseRows(text);
  const open = [...rows.values()].some((status) => status === 'in progress' || status === 'gating');
  const onMain = port.textAt('main', planPathOf(slug));
  const mainRows = onMain === null ? new Map() : phaseRows(onMain);
  const completed = [...rows]
    .filter(([id, status]) => status === 'completed' && mainRows.get(id) !== 'completed')
    .map(([id]) => id)
    .sort((a, b) => idNumber(a) - idNumber(b));
  const green = !open && next !== null && NEXT_GREEN.test(next) && port.reconciled(slug);
  return { slug, hasPlan: true, next, green, completed };
}

const productsOf = (port) => changedProducts(port).map((slug) => productFacts(slug, port));

const range = (completed) =>
  completed.length === 1 ? completed[0] : `${completed[0]}-${completed[completed.length - 1]}`;

// The squash commit subject for the landed Products.
function landSubject(products, branch) {
  const done = products.filter((product) => product.completed.length > 0).sort((a, b) => a.slug.localeCompare(b.slug));
  let subject = `feat: land ${branch}`;
  if (done.length === 1) subject = `feat(${done[0].slug}): land ${range(done[0].completed)}`;
  else if (done.length > 1) subject = `feat: land ${done.map((p) => `${p.slug} ${range(p.completed)}`).join(', ')}`;
  return subject.length > 100 ? `feat: land ${branch}` : subject;
}

// The branch that has commits to land; `slug` is only for the text of a branch stop.
function aheadBranch(port, slug) {
  const branch = port.head(slug);
  if (branch === 'main') throw new NothingToLand('Nothing to land: HEAD is on main.');
  const ahead = port.ahead();
  if (ahead === 0) throw new NothingToLand(`Nothing to land: ${branch} has no commits ahead of main.`);
  return branch;
}

// Branch, Product states, readiness, and the held Products.
function landingState(port) {
  const branch = aheadBranch(port, null);
  const products = productsOf(port);
  const held = products.filter((product) => !product.green);
  return { branch, products, ready: products.length > 0 && held.length === 0, held };
}

export function isLandingReady(port) {
  const branch = port.branchName();
  if (branch === null || branch === 'main') return false;
  if (port.ahead() === 0) return false;
  const products = productsOf(port);
  return products.length > 0 && products.every((product) => product.green);
}

function statusLines(port) {
  const state = landingState(port);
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
      `main moved ahead: ${port.mainMoved() ? 'yes' : 'no'}`,
      `On approve: squash-merge onto main as "${landSubject(state.products, state.branch)}", delete ${state.branch}, then commit plan ref updates when a Plan needs them.`,
    ],
  };
}

function stopWhenDirty(port, branch, slug) {
  const changed = port.changed();
  if (changed.length > 0) {
    throw new BranchStop([
      `Uncommitted changes stop Branch Landing on ${branch}:`,
      ...folderLines(changed),
      `Commit finished work with /conventional-commit, or set experiments aside with git stash, then rerun /pull-work ${slug}.`,
    ]);
  }
}

function syncLines(port, slug) {
  const branch = aheadBranch(port, slug);
  stopWhenDirty(port, branch, slug);
  if (!port.mainMoved()) return { code: 0, lines: ['main not moved: no merge needed.'] };
  const sha = port.syncMain(slug, branch);
  return { code: 0, lines: [`Merged main into ${branch} (${sha === null ? 'no commit' : sha.slice(0, 7)}).`] };
}

function landLines(port, slug, subjectArg) {
  const branch = aheadBranch(port, null);
  stopWhenDirty(port, branch, slug);
  if (port.mainMoved()) {
    throw new BranchStop([
      `Landing stopped (main-moved-during-landing): main moved ahead of ${branch}.`,
      `Rerun /pull-work ${slug} to re-sync main and re-offer Branch Landing.`,
    ]);
  }
  const state = landingState(port);
  if (!state.ready) return { code: 3, lines: statusLines(port).lines };
  const subject = subjectArg ?? landSubject(state.products, branch);
  const slugs = state.products.map((p) => p.slug);
  return squashLanding({ branch, subject, slugs }, port);
}

// The verb to run for the words, or null for a wrong argument list.
function verbOf(args, port) {
  const [verb, slug, flag, subjectText] = args;
  const argc = args.length;
  const slugOk = /^[a-z0-9][a-z0-9-]*$/.test(slug ?? '');
  if (verb === 'status' && argc === 1) return () => statusLines(port);
  if (verb === 'sync' && argc === 2 && slugOk) return () => syncLines(port, slug);
  if (verb !== 'land' || !slugOk) return null;
  if (argc === 2) return () => landLines(port, slug, null);
  if (argc === 4 && flag === '--subject' && subjectText) return () => landLines(port, slug, subjectText);
  return null;
}

const printed = (code, lines) => ({ code, stdout: `${lines.join('\n')}\n`, stderr: '' });

// Runs one command line of `land.mjs` (the words after the script name) against `port`, and returns the exit code and
// the whole stdout and stderr text.
export function landCommand(args, port) {
  const run = verbOf(args, port);
  if (run === null) return { code: 2, stdout: '', stderr: `${USAGE}\n` };
  try {
    const out = run();
    return printed(out.code, out.lines);
  } catch (err) {
    if (!(err instanceof BranchStop || err instanceof NothingToLand)) throw err;
    return printed(err.code, err.lines);
  }
}
