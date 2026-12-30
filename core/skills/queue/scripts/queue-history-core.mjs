// Pure replay of the Git history of the Feature Queue: which Features are done, and which Entry owns each Session.
// No file or git access. A step is { hash, onMain, files: { path: text | null }, full? }; steps come oldest first and
// `files` holds the text of each changed path after the step (null when removed). A `full` step lists every path.
// `shared` is false on an `onMain` step that some open Working Branch was cut before; a missing value reads as true.
import { nextOf } from '../../pull-work/scripts/plan-next-core.mjs';
import { activeSessions, assignSessions, completedPhases, sessionFacts } from './queue-core.mjs';
import { parseQueue } from './queue-file-core.mjs';

export const QUEUE_FILE = '.workflow/feature-queue.json';
const SESSION_DIR = '.workflow/sessions/';
const SESSION = /^\.workflow\/sessions\/(context-[^/]*\.md)$/;
const SPEC = /^\.workflow\/specs\/([^/]+)-spec\.md$/;
const PLAN = /^\.workflow\/plans\/([^/]+)\/plan\.md$/;
const INCUBATION = /^\.workflow\/incubations\//;

function byUnit(a, b) {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}
const unixText = (text) => text.replace(/\r\n/g, '\n');
const goodNext = (next) => next === 'done' || next === 'carry-forward';
// An Entry is its name and `again`: a name that is used again is a new Entry.
const identity = ({ name, again = 0 }) => `${name} ${again}`;

// Whether two versions of the file hold the same Relief in every key; both may be null.
export function sameRelief(a, b) {
  if (a === null || b === null) return a === b;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => Object.hasOwn(b, key) && a[key] === b[key]);
}

// Whether two versions are one Relief: the same name, `again`, and Product.
export const isSameRelief = (a, b) => identity(a) === identity(b) && a.product === b.product;

// True for the paths that the replay reads.
export const isRelevant = (path) => path === QUEUE_FILE || SESSION.test(path) || SPEC.test(path) || PLAN.test(path);

// The commits of `git log --name-status -z --format=%x01%H` as [{ hash, changes: [{ status, path }] }].
export function parseLog(text) {
  const commits = [];
  for (const chunk of text.split('\u0001')) {
    if (chunk === '') continue;
    const fields = chunk.split('\0');
    const changes = [];
    for (let i = 1; i + 1 < fields.length; i += 2) changes.push({ status: fields[i].trim()[0], path: fields[i + 1] });
    commits.push({ hash: fields[0].trim(), changes });
  }
  return commits;
}

// The commit hash that a Plan's `Reconciled:` line names, or null.
const reconciledOf = (planText) => /^- Reconciled:\s*`([0-9a-f]{7,40})/m.exec(planText)?.[1] ?? null;

export const refKey = (ref, slug) => `${ref}:${slug}`;

// The Session files in the `## Sources` section of a spec.
function sourcesOf(spec) {
  const names = new Set();
  let inSources = false;
  for (const line of spec.split(/\r?\n/)) {
    if (/^## /.test(line)) inSources = /^## Sources\b/.test(line);
    else if (inSources) for (const name of line.match(/context-[^\s`,;()]*\.md/g) ?? []) names.add(name);
  }
  return names;
}

// The Product slugs whose Plan or spec a step changes; keeps the text of each changed Plan in `plans`.
function changedSlugs(step, plans) {
  const slugs = new Set();
  for (const [path, text] of Object.entries(step.files)) {
    const plan = PLAN.exec(path);
    if (plan) {
      plans.set(plan[1], text);
      slugs.add(plan[1]);
    }
    const spec = SPEC.exec(path);
    if (spec) slugs.add(spec[1]);
  }
  return slugs;
}

// The Reconciled commit of a Plan whose `Next` is finished, or null.
function landedRef(planText) {
  const ref = planText === null ? null : reconciledOf(planText);
  return ref === null || !goodNext(nextOf(planText)) ? null : ref;
}

// The [{ ref, slug }] pairs whose spec text at the Reconciled commit a replay of the steps needs.
export function reconciledRequests(steps) {
  const plans = new Map();
  const seen = new Set();
  const out = [];
  for (const step of steps) {
    const slugs = changedSlugs(step, plans);
    if (!step.onMain) continue;
    for (const slug of slugs) {
      const ref = landedRef(plans.get(slug) ?? null);
      if (ref === null || seen.has(refKey(ref, slug))) continue;
      seen.add(refKey(ref, slug));
      out.push({ ref, slug });
    }
  }
  return out;
}

// Replays the steps. `refSpecs` maps refKey(ref, slug) to the spec text at that commit (or null). With `mainDecides`, no
// step off `main` changes the Relief: the queue that is read did not change it, so what `main` holds counts.
// Returns { entries: [{ feature, done, owned: [Session file], landed: [slug] }], relief } for the Entries in the last version
// of the file; `owned` and `landed` are set for an Entry that is not done. `relief` is null or
// { relief, heldAt, done, owned, landed }, where `heldAt` is the hash of the first `onMain` step that holds it, 'tip' when only a last step with `tip` holds it, else
// null. `done` is true when `main` holds `phases` `completed` Phases of its Product that it did not hold at `heldAt`.
export function replay({ steps, refSpecs = {}, mainDecides = false }) {
  const state = new Map();
  const entries = [];
  let inFile = [];
  let held = null;
  const sessions = new Map();
  const good = new Map();
  // The `completed` Phase IDs of each Product's Plan as of the last `onMain` step.
  const completed = new Map();
  const completedOf = (slug) => completed.get(slug) ?? [];
  const factsCache = new Map();
  const factsOf = (text) => {
    if (!factsCache.has(text)) factsCache.set(text, sessionFacts(text));
    return factsCache.get(text);
  };

  const apply = (step) => {
    const touched = new Set(Object.keys(step.files));
    if (step.full) {
      for (const path of state.keys()) touched.add(path);
      state.clear();
    }
    for (const [path, text] of Object.entries(step.files)) {
      if (text === null) state.delete(path);
      else state.set(path, text);
    }
    return touched;
  };

  const updateEntries = (features, t) => {
    const ids = new Set(features.map(identity));
    for (const e of inFile) {
      if (ids.has(identity(e.feature))) continue;
      e.dropped = e.done === null;
    }
    const kept = new Map(inFile.map((e) => [identity(e.feature), e]));
    inFile = features.map((feature) => {
      let e = kept.get(identity(feature));
      if (e === undefined) {
        e = { name: feature.name, created: t, done: null, dropped: false, last: null };
        entries.push(e);
      }
      e.feature = feature;
      return e;
    });
  };

  // A Relief stays the same one while consecutive versions of the file hold the same name, `again`, and Product.
  const updateRelief = (relief) => {
    if (relief === null) {
      held = null;
      return;
    }
    const same = held !== null && isSameRelief(held.relief, relief);
    // `owner` stands for this Relief as the Entry that owns Sessions, also after it leaves the file.
    held = same
      ? { ...held, relief }
      : {
          relief,
          heldAt: null,
          heldStep: null,
          shared: true,
          baseline: null,
          owner: { feature: { products: [relief.product] }, done: null, dropped: false },
        };
  };

  // The Phases that `main` holds as `completed` when it first holds the Relief never count for it.
  const hold = (heldAt, t, shared) => {
    held.heldAt = heldAt;
    held.heldStep = t;
    held.shared = shared;
    held.baseline = new Set(completedOf(held.relief.product));
  };

  const ownerOf = (file, first) => {
    const text = state.get(`${SESSION_DIR}${file}`);
    const candidates = entries.filter((e) => !e.dropped && (e.done === null || e.done >= first.step));
    const own = candidates.find((e) => e.feature.source === `${SESSION_DIR}${file}`);
    if (own !== undefined) return own;
    const named = candidates.filter(
      (e) => e.feature.source !== undefined && INCUBATION.test(e.feature.source) && text.includes(e.feature.source),
    );
    if (named.length === 1) return named[0];
    return first.rule3 !== null && !first.rule3.dropped ? first.rule3 : null;
  };

  const recordCompleted = (touched) => {
    for (const path of touched) {
      const slug = PLAN.exec(path)?.[1];
      if (slug !== undefined) completed.set(slug, completedPhases(state.get(path) ?? null));
    }
  };

  const reliefDone = () =>
    held.heldAt !== null &&
    completedOf(held.relief.product).filter((id) => !held.baseline.has(id)).length >= held.relief.phases;

  const recordGood = (touched) => {
    const slugs = new Set();
    for (const path of touched) {
      const hit = PLAN.exec(path) ?? SPEC.exec(path);
      if (hit) slugs.add(hit[1]);
    }
    for (const slug of slugs) {
      const plan = state.get(`.workflow/plans/${slug}/plan.md`);
      const spec = state.get(`.workflow/specs/${slug}-spec.md`);
      if (plan === undefined || spec === undefined || !goodNext(nextOf(plan))) continue;
      const ref = reconciledOf(plan);
      const atRef = ref === null ? null : refSpecs[refKey(ref, slug)];
      if (typeof atRef !== 'string' || unixText(atRef) !== unixText(spec)) continue;
      if (!good.has(slug)) good.set(slug, []);
      good.get(slug).push({ names: sourcesOf(spec) });
    }
  };

  const evaluate = (e, owners) => {
    const owned = [...owners]
      .filter(([, owner]) => owner === e)
      .map(([file]) => file)
      .sort(byUnit);
    const belongs = owned.map((file) => ({ file, ...factsOf(state.get(`${SESSION_DIR}${file}`)) }));
    const specs = {};
    for (const slug of e.feature.products) {
      const spec = state.get(`.workflow/specs/${slug}-spec.md`);
      if (spec !== undefined) specs[slug] = spec;
    }
    const byProduct = assignSessions(e.feature.products, activeSessions(belongs), specs);
    const landed = e.feature.products.filter((slug) => {
      const finals = byProduct[slug].filter((x) => x.status === 'final');
      return finals.length > 0 && (good.get(slug) ?? []).some((g) => finals.every((x) => g.names.has(x.file)));
    });
    return { owned, landed };
  };

  const ownersNow = () => {
    const owners = new Map();
    for (const [file, first] of sessions)
      if (state.has(`${SESSION_DIR}${file}`)) owners.set(file, ownerOf(file, first));
    return owners;
  };

  // The Relief that owns a Session first held at step `t`, or null. A Relief that only the last step holds is current there.
  const currentRelief = (t, wasDone) => {
    if (held === null || held.heldAt === null || !held.shared || wasDone) return null;
    return held.heldStep < t || held.heldAt === 'tip' ? held.owner : null;
  };

  const readQueue = (step, t) => {
    const parsed = parseQueue(state.get(QUEUE_FILE) ?? null);
    if (!parsed.ok) return;
    updateEntries(parsed.queue.features, t);
    if (step.onMain || !mainDecides) updateRelief(parsed.queue.relief);
  };

  const holdAt = (step, t, touched) => {
    if (held === null || held.heldAt !== null) return;
    if (step.onMain && touched.has(QUEUE_FILE)) hold(step.hash, t, step.shared !== false);
    else if (step.tip && t === steps.length - 1) hold('tip', t, true);
  };

  const recordSessions = (touched, t, wasDone) => {
    for (const path of touched) {
      const hit = SESSION.exec(path);
      if (hit && state.has(path) && !sessions.has(hit[1])) {
        sessions.set(hit[1], {
          step: t,
          rule3: currentRelief(t, wasDone) ?? inFile.find((e) => e.done === null) ?? null,
        });
      }
    }
  };

  const closeEntries = (t) => {
    const open = inFile.filter((e) => e.done === null);
    if (open.length === 0) return;
    const owners = ownersNow();
    for (const e of open) {
      e.last = evaluate(e, owners);
      if (e.last.landed.length === e.feature.products.length) e.done = t;
    }
  };

  steps.forEach((step, t) => {
    // Read before this step changes the completed Phases.
    const wasDone = held !== null && reliefDone();
    const touched = apply(step);
    if (step.onMain) recordCompleted(touched);
    if (touched.has(QUEUE_FILE)) readQueue(step, t);
    holdAt(step, t, touched);
    recordSessions(touched, t, wasDone);
    if (step.onMain) recordGood(touched);
    closeEntries(t);
  });

  return {
    relief:
      held === null
        ? null
        : { relief: held.relief, heldAt: held.heldAt, done: reliefDone(), ...evaluate(held.owner, ownersNow()) },
    entries: inFile.map((e) => ({
      feature: e.feature,
      done: e.done !== null,
      owned: e.done === null ? e.last.owned : [],
      landed: e.done === null ? e.last.landed : [],
    })),
  };
}
