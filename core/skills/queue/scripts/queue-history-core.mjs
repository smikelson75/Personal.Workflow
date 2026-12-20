// Pure replay of the Git history of the Feature Queue: which Features are done, and which Entry owns each Session.
// No file or git access. A step is { hash, onMain, files: { path: text | null }, full? }; steps come oldest first and
// `files` holds the text of each changed path after the step (null when removed). A `full` step lists every path.
import { nextOf } from '../../pull-work/scripts/plan-next-core.mjs';
import { activeSessions, assignSessions, sessionFacts } from './queue-core.mjs';
import { parseQueue } from './queue-file-core.mjs';

export const QUEUE_FILE = '.workflow/feature-queue.json';
const SESSION_DIR = '.workflow/sessions/';
const SESSION = /^\.workflow\/sessions\/(context-[^/]*\.md)$/;
const SPEC = /^\.workflow\/specs\/([^/]+)-spec\.md$/;
const PLAN = /^\.workflow\/plans\/([^/]+)\/plan\.md$/;
const INCUBATION = /^\.workflow\/incubations\//;

const byUnit = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const unixText = (text) => text.replace(/\r\n/g, '\n');
const goodNext = (next) => next === 'done' || next === 'carry-forward';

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
export const reconciledOf = (planText) => /^- Reconciled:\s*`([0-9a-f]{7,40})/m.exec(planText)?.[1] ?? null;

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

// The [{ ref, slug }] pairs whose spec text at the Reconciled commit a replay of the steps needs.
export function reconciledRequests(steps) {
  const plans = new Map();
  const seen = new Set();
  const out = [];
  for (const step of steps) {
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
    if (!step.onMain) continue;
    for (const slug of slugs) {
      const text = plans.get(slug) ?? null;
      const ref = text === null ? null : reconciledOf(text);
      if (ref === null || !goodNext(nextOf(text)) || seen.has(refKey(ref, slug))) continue;
      seen.add(refKey(ref, slug));
      out.push({ ref, slug });
    }
  }
  return out;
}

// Replays the steps. `refSpecs` maps refKey(ref, slug) to the spec text at that commit (or null).
// Returns { entries: [{ feature, done, owned: [Session file], landed: [slug] }] } for the Entries in the last version of the file;
// `owned` and `landed` are set for an Entry that is not done.
export function replay({ steps, refSpecs = {} }) {
  const state = new Map();
  const entries = [];
  let inFile = [];
  const sessions = new Map();
  const good = new Map();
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
    const names = new Set(features.map((f) => f.name));
    for (const e of inFile) {
      if (names.has(e.name)) continue;
      e.dropped = e.done === null;
    }
    const kept = new Map(inFile.filter((e) => names.has(e.name)).map((e) => [e.name, e]));
    inFile = features.map((feature) => {
      let e = kept.get(feature.name);
      if (e === undefined) {
        e = { name: feature.name, created: t, done: null, dropped: false, last: null };
        entries.push(e);
      }
      e.feature = feature;
      return e;
    });
  };

  const ownerOf = (file, first) => {
    const text = state.get(`${SESSION_DIR}${file}`);
    const candidates = entries.filter((e) => !e.dropped && (e.done === null || e.done >= first.step));
    const own = candidates.find((e) => e.feature.source === `${SESSION_DIR}${file}`);
    if (own !== undefined) return own;
    const named = candidates.filter((e) => e.feature.source !== undefined && INCUBATION.test(e.feature.source) && text.includes(e.feature.source));
    if (named.length === 1) return named[0];
    return first.rule3 !== null && !first.rule3.dropped ? first.rule3 : null;
  };

  const recordGood = (touched, t) => {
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
    const owned = [...owners].filter(([, owner]) => owner === e).map(([file]) => file).sort(byUnit);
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

  steps.forEach((step, t) => {
    const touched = apply(step);
    if (touched.has(QUEUE_FILE)) {
      const parsed = parseQueue(state.get(QUEUE_FILE) ?? null);
      if (parsed.ok) updateEntries(parsed.queue.features, t);
    }
    for (const path of touched) {
      const hit = SESSION.exec(path);
      if (hit && state.has(path) && !sessions.has(hit[1])) {
        sessions.set(hit[1], { step: t, rule3: inFile.find((e) => e.done === null) ?? null });
      }
    }
    if (step.onMain) recordGood(touched, t);
    const open = inFile.filter((e) => e.done === null);
    if (open.length === 0) return;
    const owners = new Map();
    for (const [file, first] of sessions) if (state.has(`${SESSION_DIR}${file}`)) owners.set(file, ownerOf(file, first));
    for (const e of open) {
      e.last = evaluate(e, owners);
      if (e.last.landed.length === e.feature.products.length) e.done = t;
    }
  });

  return {
    entries: inFile.map((e) => ({
      feature: e.feature,
      done: e.done !== null,
      owned: e.done === null ? e.last.owned : [],
      landed: e.done === null ? e.last.landed : [],
    })),
  };
}
