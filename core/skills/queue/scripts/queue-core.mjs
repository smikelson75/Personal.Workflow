import { partsOf, planningDueReason } from '../../pull-work/scripts/plan-next-core.mjs';

// Pure text builders for `queue.mjs status`. No file or git access.
function byUnit(a, b) {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}
// A Product slug reads its map only as an own key, so the name `constructor` finds no spec and no Plan.
const own = (map, slug) => (Object.hasOwn(map, slug) ? map[slug] : undefined);

// `files` maps a file name in .workflow/incubations/ to its text. Returns the parked entries, sorted by name.
export function parkedIncubations(files) {
  const parked = [];
  for (const [file, text] of Object.entries(files)) {
    if (!file.endsWith('.md')) continue;
    const name = file.slice(0, -3);
    const line = text.split(/\r?\n/).find((l) => l.startsWith('Status:'));
    if (line === undefined) parked.push({ name, label: `${name} (no Status)` });
    else if (/^Status:\s*incubating/.test(line)) parked.push({ name, label: name });
  }
  return parked.sort((a, b) => byUnit(a.name, b.name)).map((p) => p.label);
}

const SESSION_PATH = '.workflow/sessions/';
const STAGES = [
  'draft session',
  'needs session',
  'needs spec',
  'needs plan',
  'planning',
  'ready to land',
  'building',
  'landed',
];
const NEXT_GREEN = /^(done|plan P\d+|carry-forward)$/;

// The cells of every `## Phases` table row that starts with a Phase ID: [id, name, status, ...].
function phaseRows(planText) {
  const rows = [];
  let inPhases = false;
  for (const line of planText.split(/\r?\n/)) {
    if (/^## /.test(line)) inPhases = /^## Phases\b/.test(line);
    else if (inPhases && line.startsWith('|')) {
      const cells = line
        .split('|')
        .slice(1, -1)
        .map((cell) => cell.trim());
      if (cells.length >= 3 && /^P\d+$/.test(cells[0])) rows.push(cells);
    }
  }
  return rows;
}

// The IDs of the `completed` Phases of a Plan; none when there is no Plan.
export const completedPhases = (planText) =>
  planText === null
    ? []
    : phaseRows(planText)
        .filter((cells) => cells[2] === 'completed')
        .map((cells) => cells[0]);

// Whether a Plan is green: no `## Phases` row `in progress` or `gating`, a finished `Next`, and an unchanged spec.
export function isGreen(planText, next, specChanged) {
  if (specChanged || next === null || !NEXT_GREEN.test(next)) return false;
  return !phaseRows(planText).some((cells) => cells[2] === 'in progress' || cells[2] === 'gating');
}

const planningDue = (plan) =>
  planningDueReason(
    { hasPlan: true, spec: plan.specChanged ? 'changed' : 'unchanged', parts: partsOf(plan.next) },
    (phase, id) => plan.kinds[`${phase}/${id}`] ?? null,
  ) !== null;

// The command that finishes the leading open Working Branch. `modified` is its Product slugs in order;
// `plans` is { slug: { next, specChanged, kinds, green } } for those that have a Plan.
export function openBranchNext(modified, plans) {
  const mid = modified.find((slug) => own(plans, slug) !== undefined && !own(plans, slug).green);
  if (mid !== undefined) return `${planningDue(own(plans, mid)) ? '/work-planner' : '/pull-work'} ${mid}`;
  const withPlan = modified.find((slug) => own(plans, slug) !== undefined);
  if (withPlan !== undefined) return `/pull-work ${withPlan}`;
  return `/work-planner ${modified[0]}`;
}

// The header of a Session: the text before the first `## ` heading.
function headerOf(text) {
  const lines = text.split(/\r?\n/);
  const end = lines.findIndex((l) => /^## /.test(l));
  return (end < 0 ? lines : lines.slice(0, end)).join('\n');
}

// The facts of one Session text: status, the Session names it supersedes, and its tags.
export function sessionFacts(text) {
  const header = headerOf(text);
  const status = /^[-*\s]*Status:\s*(\w+)/m.exec(header)?.[1] ?? null;
  const line = header.split('\n').find((l) => /Supersedes:/.test(l)) ?? '';
  const supersedes = line.includes('Supersedes:')
    ? (line.slice(line.indexOf('Supersedes:')).match(/context-[^\s`,;]*\.md/g) ?? [])
    : [];
  const tags = [];
  for (const l of text.split(/\r?\n/)) {
    const m = /^- R\d+ - `([^`]+)`:/.exec(l);
    if (m) tags.push(m[1]);
  }
  return { status, supersedes, tags };
}

// Whether the text between `## Sources` and the next `## ` heading holds the file name.
function namesSession(specText, file) {
  let inSources = false;
  for (const line of specText.split(/\r?\n/)) {
    if (/^## /.test(line)) inSources = /^## Sources\b/.test(line);
    else if (inSources && line.includes(file)) return true;
  }
  return false;
}

// The Sessions that count: final or draft, and not superseded by a final one. `belongs` is [{ file, status, supersedes, tags }].
export function activeSessions(belongs) {
  const superseded = new Set(belongs.filter((x) => x.status === 'final').flatMap((x) => x.supersedes));
  return belongs.filter((x) => (x.status === 'final' || x.status === 'draft') && !superseded.has(x.file));
}

// Which Products each Session counts for: { slug: [session] } in file name order.
export function assignSessions(products, sessions, specs) {
  const byProduct = Object.fromEntries(products.map((slug) => [slug, []]));
  const loose = [];
  for (const session of sessions) {
    const tagged = products.filter((slug) => session.tags.includes(slug));
    const named = products.filter(
      (slug) => own(specs, slug) !== undefined && namesSession(own(specs, slug), session.file),
    );
    const targets = tagged.length > 0 ? tagged : named;
    if (targets.length === 0 && session.tags.length === 0) loose.push(session);
    for (const slug of targets) byProduct[slug].push(session);
  }
  for (const session of loose) {
    const slug = products.find((p) => byProduct[p].length === 0) ?? products[0];
    byProduct[slug].push(session);
  }
  for (const slug of products) byProduct[slug].sort((a, b) => byUnit(a.file, b.file));
  return byProduct;
}

// The facts of the owned Session files that exist, in file name order.
const belongingSessions = (sessions, owned) =>
  owned
    .filter((file) => sessions[file] !== undefined)
    .sort(byUnit)
    .map((file) => ({ file, ...sessionFacts(sessions[file]) }));

const finishDraft = (assigned) => `finish the draft ${SESSION_PATH}${assigned.at(-1).file}`;

// The stage of one Product from its Sessions, spec text, and Plan facts.
function stageOf(sessions, spec, plan, landed) {
  if (landed) return 'landed';
  if (sessions.length === 0) return 'needs session';
  if (sessions[sessions.length - 1].status === 'draft') return 'draft session';
  const finals = sessions.filter((x) => x.status === 'final');
  if (spec === undefined || !finals.every((x) => namesSession(spec, x.file))) return 'needs spec';
  if (plan === undefined || plan.specChanged) return 'needs plan';
  if (plan.changed && plan.green) return 'ready to land';
  return planningDue({ ...plan, specChanged: false }) ? 'planning' : 'building';
}

const COMMAND = {
  'needs spec': '/behavior-spec',
  'needs plan': '/work-planner',
  planning: '/work-planner',
  'ready to land': '/pull-work',
  building: '/pull-work',
};

const productLine = (slug, stage, spec, plan) =>
  `- ${slug}: ${stage}${plan === undefined ? '' : ` (Next: ${plan.next})`}${spec === undefined || spec === null ? ' (new Product)' : ''}`;

// Whether the Relief is active. `heldAt` comes from the replay; `branch` is the branch that the status reads.
// `mainLine` is main's first-parent hashes, newest first; `cuts` is [{ name, cut }] for the open Working Branches, sorted by
// name, where `cut` is the commit of `mainLine` that the branch was cut from, or null when none is found.
export function reliefState({ heldAt, branch, mainLine = [], cuts = [] }) {
  if (heldAt === null) return { state: 'pending', until: branch };
  if (heldAt === 'tip') return { state: 'active' };
  const held = mainLine.indexOf(heldAt);
  const older = cuts.find(({ cut }) => cut === null || mainLine.indexOf(cut) > held);
  return older === undefined ? { state: 'active' } : { state: 'pending', until: older.name };
}

// The leading open Working Branch on main: the first of `branches` ([{ name, products }], sorted by name) that changes a
// Product of the current Entry, else the first. The current Entry is the active Relief, else `feature`, the first Feature
// that is not done. `held` is the replayed Relief ({ relief, heldAt }) or null.
export function leadingBranch({ branches, held, feature, mainLine, cuts }) {
  const active = held !== null && reliefState({ heldAt: held.heldAt, mainLine, cuts }).state === 'active';
  const wanted = active ? [held.relief.product] : (feature?.products ?? []);
  return branches.find((b) => b.products.some((slug) => wanted.includes(slug))) ?? branches[0];
}

// The Product line and the Next: command of a Relief. `sessions` is { file: text } and `owned` the Relief's Session files;
// `landed` holds its Product once that landed. A defect Relief with no Session goes to the Plan as a bug.
export function reliefStatus({ relief, sessions = {}, owned = [], landed = [], spec = null, plan }) {
  const { name, product, route, focus } = relief;
  const active = activeSessions(belongingSessions(sessions, owned));
  const specs = spec === null ? {} : { [product]: spec };
  const assigned = assignSessions([product], active, specs)[product];
  const stage = stageOf(assigned, own(specs, product), plan, landed.includes(product));
  let next;
  if (route === 'defect' && active.length === 0) {
    next = `/work-planner ${product} bug: ${focus}`;
  } else if (stage === 'draft session' || stage === 'needs session' || stage === 'landed') {
    const lead = stage === 'draft session' ? finishDraft(assigned) : focus;
    next = `/brain-storm ${lead} - Relief ${name}, Product: ${product}, one Phase only`;
  } else {
    next = `${COMMAND[stage]} ${product}`;
  }
  return { line: productLine(product, stage, spec, plan), next };
}

// The start of a `/brain-storm` command for the first Feature. `assigned` is read only for a draft Session.
function leadOf(stage, feature, assigned) {
  if (stage === 'draft session') return finishDraft(assigned);
  if (feature.source !== undefined) return `from ${feature.source}`;
  return feature.focus;
}

// facts: { features (the Features that are not done), sessions: {file: text}, owned (the Session files of the first
// Feature), landed (its Products that landed), specs: {slug: text}, plans: {slug: { next, specChanged, kinds }} }.
// Returns { active, products: [line], queued: [line], next } for the first Feature, or null with no Feature.
export function featureStatus({ features, sessions, owned = [], landed = [], specs, plans }) {
  if (features.length === 0) return null;
  const feature = features[0];
  const belongs = belongingSessions(sessions, owned);
  const byProduct = assignSessions(feature.products, activeSessions(belongs), specs);
  const rows = feature.products.map((slug) => {
    const plan = own(plans, slug);
    const stage = stageOf(byProduct[slug], own(specs, slug), plan, landed.includes(slug));
    return { slug, stage, line: productLine(slug, stage, own(specs, slug), plan) };
  });
  const first = STAGES.find((stage) => rows.some((row) => row.stage === stage));
  const slugs = rows.filter((row) => row.stage === first).map((row) => row.slug);
  let next;
  if (first === 'draft session' || first === 'needs session') {
    const lead = leadOf(first, feature, byProduct[slugs[0]]);
    next = `/brain-storm ${lead} - Feature ${feature.name}, Products: ${slugs.join(', ')}`;
  } else {
    next = `${COMMAND[first]} ${slugs[0]}`;
  }
  const queued = features.slice(1).map((f, i) => `${i + 2}. ${f.name} - ${f.products.join(', ')}`);
  return { active: feature.name, products: rows.map((row) => row.line), queued, next };
}

// The Mismatch lines of one Entry. `sessions` is { file: text } and `owned` the Entry's Session files; `specs` is
// { slug: text } for the Entry's Products; `sourceMissing` is true when the Entry's source file does not exist.
// Lines: `names` per tag the Entry does not list (by Session, then slug), `lists` per declared Product that no Session
// covers (when a final tagged Session exists), then `source`.
export function mismatchLines({ feature, sessions, owned = [], specs = {}, sourceMissing = false }) {
  const active = activeSessions(belongingSessions(sessions, owned));
  const lines = [];
  for (const session of active) {
    for (const slug of [...new Set(session.tags)].sort(byUnit)) {
      if (!feature.products.includes(slug))
        lines.push(`Mismatch: ${session.file} names ${slug}, which ${feature.name} does not list.`);
    }
  }
  const newest = active.filter((x) => x.status === 'final' && x.tags.length > 0).at(-1);
  if (newest !== undefined) {
    const byProduct = assignSessions(feature.products, active, specs);
    for (const slug of feature.products) {
      if (byProduct[slug].length === 0)
        lines.push(`Mismatch: ${feature.name} lists ${slug}, but ${newest.file} has no requirement for it.`);
    }
  }
  if (sourceMissing) lines.push(`Mismatch: ${feature.name} source ${feature.source} is missing.`);
  return lines;
}

// The Relief lines: its state and, when it is active, its Product line.
function reliefLines(relief) {
  if (relief === null) return [];
  if (relief.state !== 'active') {
    const state = `pending until ${relief.until} lands on main`;
    return [`Relief: ${relief.name} on ${relief.product} (${relief.route}) - ${state}`];
  }
  return [`Relief: ${relief.name} on ${relief.product} (${relief.route}) - active`, relief.line];
}

// The lines of the first Feature and the queued ones; an active Relief pauses it.
function liveLines(live, paused) {
  if (live === null) return [];
  const lines = [`${paused ? 'Paused' : 'Active'}: ${live.active}`, ...live.products];
  if (live.queued.length > 0) lines.push('Queued:', ...live.queued);
  return lines;
}

// The Next: line that the queue gives, when nothing replaces it.
function queueNext({ open, live, relief, allDone }) {
  if (relief?.state === 'active') return `Next: ${relief.next}`;
  if (live !== null) return `Next: ${live.next}`;
  if (relief !== null) return `Next: none - Relief ${relief.name} waits until ${relief.until} lands on main.`;
  if (open > 0) return `Next: ${open} open - pending.`;
  return `Next: none - ${allDone ? 'every Feature is done' : 'the Feature Queue is empty'}. Add work with /queue <idea>.`;
}

function lastLine({ blocked, next, ...queue }) {
  if (blocked !== null) return `Next: none - ${blocked}`;
  if (next !== null) return `Next: ${next}`;
  return queueNext(queue);
}

// facts: { branch, open (count of Features not done), parked (labels), live (featureStatus result, optional),
// relief ({ name, product, route, state, until, line, next }, optional), allDone (the file holds Entries and every one is
// done), warning (open Working Branch names), next (a command that replaces the Next: text), blocked (a reason;
// `Next: none - <reason>` replaces it), mismatch (Mismatch: lines, printed before the Warning: line) }.
// Returns the output lines.
export function renderStatus({
  branch,
  open,
  parked,
  live = null,
  relief = null,
  allDone = false,
  warning = [],
  next = null,
  blocked = null,
  mismatch = [],
}) {
  const lines = [`Feature Queue: ${branch}${open === 0 && relief === null ? ' - empty' : ''}`];
  lines.push(...reliefLines(relief), ...liveLines(live, relief?.state === 'active'));
  if (parked.length > 0) lines.push(`Parked Incubations: ${parked.join(', ')}`);
  lines.push(...mismatch);
  if (warning.length > 1) lines.push(`Warning: open Working Branches: ${warning.join(', ')}`);
  lines.push(lastLine({ blocked, next, open, live, relief, allDone }));
  return lines;
}
