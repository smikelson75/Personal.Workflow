// Pure core of Feature Queue changes: parses a JSON array of changes and applies it to a queue.
// No file or git access.
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const SOURCE = /^\.workflow\/(?:incubations\/[a-z0-9]+(?:-[a-z0-9]+)*|sessions\/[^/]+)\.md$/;
const SHAPES = {
  'add-feature': { required: ['name', 'products'], allowed: ['name', 'products', 'source', 'focus', 'position'] },
  'amend-feature': { required: ['name'], allowed: ['name', 'products', 'source', 'focus'] },
  'move-feature': { required: ['name', 'position'], allowed: ['name', 'position'] },
  drop: { required: ['name'], allowed: ['name'] },
  'add-relief': { required: ['name', 'product', 'route', 'focus'], allowed: ['name', 'product', 'route', 'focus'] },
  'amend-relief': { required: ['name'], allowed: ['name', 'route', 'focus', 'phases'] },
};

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const fail = (detail) => ({ ok: false, detail });

function productsFault(path, products) {
  if (!Array.isArray(products)) return `${path} is not an array`;
  if (products.length === 0) return `${path} is empty`;
  const seen = new Set();
  for (let i = 0; i < products.length; i++) {
    const slug = products[i];
    if (typeof slug !== 'string' || !SLUG.test(slug)) return `${path}[${i}] is not a Product slug`;
    if (seen.has(slug)) return `${path}[${i}] repeats ${slug}`;
    seen.add(slug);
  }
  return null;
}

// A control character or a line or paragraph separator.
const isControl = (code) => code <= 0x1f || (code >= 0x7f && code <= 0x9f) || code === 0x2028 || code === 0x2029;
const hasControl = (text) => [...text].some((char) => isControl(char.codePointAt(0)));

const isSlug = (value) => typeof value === 'string' && SLUG.test(value);
const isCount = (value) => Number.isInteger(value) && value >= 1;
const isLine = (value) => typeof value === 'string' && /\S/.test(value) && !hasControl(value);

// The fault in the name or the Products of a change, or null.
function nameFault(path, change) {
  if (!isSlug(change.name)) return `${path}.name is not lowercase kebab-case`;
  if ('products' in change) {
    const bad = productsFault(`${path}.products`, change.products);
    if (bad) return bad;
  }
  if ('product' in change && !isSlug(change.product)) return `${path}.product is not a Product slug`;
  return null;
}

// The fault in the fields that a change holds together, or null.
function comboFault(path, change) {
  const has = (key) => key in change;
  if (change.op === 'amend-relief' && !has('route') && !has('focus') && !has('phases'))
    return `${path} changes nothing`;
  if (has('route') && change.route !== 'defect' && change.route !== 'change')
    return `${path}.route is not defect or change`;
  if (change.op === 'add-feature' && has('source') === has('focus'))
    return `${path} needs exactly one of source or focus`;
  if (change.op === 'amend-feature') {
    if (has('source') && has('focus')) return `${path} needs exactly one of source or focus`;
    if (!has('products') && !has('source') && !has('focus')) return `${path} changes nothing`;
  }
  return null;
}

// The fault in the form of a source, focus, position, or phases value, or null.
function formFault(path, change) {
  const has = (key) => key in change;
  if (has('source') && !(typeof change.source === 'string' && SOURCE.test(change.source))) {
    return `${path}.source is not a path to an Incubation or a Session`;
  }
  if (has('focus') && !isLine(change.focus)) return `${path}.focus is not one non-empty line`;
  if (has('position') && !isCount(change.position)) return `${path}.position is not an integer of 1 or more`;
  if (has('phases') && !isCount(change.phases)) return `${path}.phases is not an integer of 1 or more`;
  return null;
}

const valueFault = (path, change) => nameFault(path, change) ?? comboFault(path, change) ?? formFault(path, change);

function changeFault(i, change) {
  const path = `changes[${i}]`;
  if (!isObject(change)) return `${path} is not an object`;
  if (typeof change.op !== 'string' || !Object.hasOwn(SHAPES, change.op)) return `${path}.op is not a known op`;
  const shape = SHAPES[change.op];
  for (const key of shape.required) {
    if (!(key in change)) return `${path}.${key} is missing`;
  }
  for (const key of Object.keys(change)) {
    if (key !== 'op' && !shape.allowed.includes(key)) return `${path} has extra field ${key}`;
  }
  return valueFault(path, change);
}

export function parseChanges(text) {
  let root;
  try {
    root = JSON.parse(text);
  } catch {
    return fail('not a JSON array');
  }
  if (!Array.isArray(root)) return fail('not a JSON array');
  for (let i = 0; i < root.length; i++) {
    const bad = changeFault(i, root[i]);
    if (bad) return fail(bad);
  }
  return { ok: true, changes: root };
}

// A Feature with keys in the order name, products, source or focus, then `again` when it has one.
function build(name, products, origin, again) {
  return { name, products, ...origin, ...againKey(again) };
}

const againKey = (again) => (again === undefined ? {} : { again });

// `again` for a new Entry that takes the name of the Entries in `held` (undefined where none holds it), else undefined.
function nextAgain(held) {
  const counts = held.filter((entry) => entry !== undefined && entry !== null).map((entry) => entry.again ?? 0);
  return counts.length === 0 ? undefined : Math.max(...counts) + 1;
}

// Inserts `feature` before the Feature at `position` among the live ones, or at the end.
function insert(features, live, feature, position) {
  let at = features.length;
  if (position !== undefined) {
    let seen = 0;
    for (let i = 0; i < features.length; i++) {
      if (!live.has(features[i].name)) continue;
      seen++;
      if (seen === position) {
        at = i;
        break;
      }
    }
  }
  features.splice(at, 0, feature);
  live.add(feature.name);
}

// True when the first line of an Incubation that starts `Status:` holds text that starts with `graduated`.
function isGraduated(text) {
  const line = text.split(/\r?\n/).find((l) => l.startsWith('Status:'));
  return line !== undefined && /^Status:\s*graduated/.test(line);
}

// The failing line for the `source` of a change, or null. `sources` maps a path to its text, or null when missing.
function sourceFault(source, sources) {
  const text = sources?.[source] ?? null;
  if (text === null) return `queue: source-missing: ${source}`;
  if (source.startsWith('.workflow/incubations/') && !isGraduated(text)) {
    return `queue: not-graduated: ${source}: finish it with /incubate, or add the work with a focus.`;
  }
  return null;
}

const failLine = (text) => ({ ok: false, line: text });
const entryFault = (kind, name) => failLine(`queue: ${kind}: ${name}`);
const indexOf = (draft, name) => draft.features.findIndex((f) => f.name === name);

// The queue that the changes build up, with what the checks read.
function draftOf(queue, facts) {
  const relief = queue.relief === null ? null : { ...queue.relief };
  return {
    queue,
    facts,
    features: queue.features.map((f) => ({ ...f })),
    relief,
    state: facts.reliefState ?? null,
    // The `phases` of the Relief before the changes; an amend can raise it by 1 only.
    phasesBefore: relief?.phases,
    live: new Set(facts.notDone),
    // True while `relief` is one that an add-relief of the changes added.
    added: false,
  };
}

// The failing result for a drop or amend of a Relief that the branch or main holds, on a branch that is behind, or null.
function behindFault(draft, name) {
  const { queue } = draft;
  const behind = draft.facts.behind ?? null;
  if (behind === null) return null;
  if (queue.features.some((f) => f.name === name) || indexOf(draft, name) >= 0) return null;
  if (queue.relief?.name !== name && behind.relief?.name !== name) return null;
  if (draft.added && draft.relief?.name === name) return null;
  return failLine(`queue: relief-behind-main: ${name}: merge main into ${behind.branch}, then rerun.`);
}

// The queue before the changes and main's committed queue; a name that either holds is used again.
const earlierQueues = ({ queue, facts }) => [queue, facts.mainQueue ?? null].filter((q) => q !== null);
const featureAgain = (draft, name) =>
  nextAgain(earlierQueues(draft).map((q) => q.features.find((f) => f.name === name)));
const reliefAgain = (draft, name) =>
  nextAgain(earlierQueues(draft).map((q) => (q.relief?.name === name ? q.relief : undefined)));

function flightFault(draft) {
  const inFlight = draft.facts.inFlight ?? null;
  if (inFlight === null || indexOf(draft, inFlight) < 0) return null;
  const first = draft.features.find((f) => draft.live.has(f.name));
  if (first?.name === inFlight) return null;
  return failLine(`queue: feature-in-flight: ${inFlight} is in progress; add a Relief, or drop it first.`);
}

// The open Relief that stops another one, or null.
function openRelief({ facts, relief, state }) {
  return facts.otherRelief ?? (relief !== null && state !== 'done' ? { name: relief.name, state } : null);
}

// Each step below changes `draft` and returns null, or returns the failing result.
function addRelief(draft, change) {
  const { name } = change;
  const open = openRelief(draft);
  if (open !== null) return failLine(`queue: relief-exists: ${open.name} is ${open.state}; finish or drop it first.`);
  // On a branch behind main on the Relief, the old copy of the Relief in the file is free: main decides it is gone.
  const behind = draft.facts.behind ?? null;
  const taken = behind === null ? draft.relief?.name === name : behind.relief?.name === name;
  if (indexOf(draft, name) >= 0 || taken) return entryFault('duplicate-name', name);
  draft.relief = {
    name,
    product: change.product,
    route: change.route,
    focus: change.focus,
    phases: 1,
    ...againKey(reliefAgain(draft, name)),
  };
  draft.state = draft.facts.newReliefState;
  draft.phasesBefore = draft.relief.phases;
  draft.added = true;
  return null;
}

function amendRelief(draft, change, i) {
  const { name } = change;
  const stale = behindFault(draft, name);
  if (stale !== null) return stale;
  if (draft.relief?.name !== name) return entryFault('unknown-entry', name);
  const updates = { ...change };
  delete updates.op;
  if ('phases' in updates) {
    const next = draft.phasesBefore + 1;
    if (updates.phases !== next) {
      return failLine(`queue: invalid-change: changes[${i}].phases is not ${next}, one more than now`);
    }
    // One more Phase opens a done Relief again.
    if (draft.state === 'done') draft.state = draft.facts.newReliefState;
  }
  draft.relief = { ...draft.relief, ...updates };
  return null;
}

function addFeature(draft, change) {
  const { name } = change;
  const behind = draft.facts.behind ?? null;
  if (indexOf(draft, name) >= 0 || draft.relief?.name === name || behind?.relief?.name === name)
    return entryFault('duplicate-name', name);
  const fault = 'source' in change ? sourceFault(change.source, draft.facts.sources) : null;
  if (fault !== null) return failLine(fault);
  const origin = 'source' in change ? { source: change.source } : { focus: change.focus };
  const feature = build(name, change.products, origin, featureAgain(draft, name));
  insert(draft.features, draft.live, feature, change.position);
  return null;
}

function dropEntry(draft, { name }) {
  const stale = behindFault(draft, name);
  if (stale !== null) return stale;
  const at = indexOf(draft, name);
  if (at >= 0) {
    draft.features.splice(at, 1);
    draft.live.delete(name);
  } else if (draft.relief?.name === name) {
    draft.relief = null;
  } else {
    return entryFault('unknown-entry', name);
  }
  return null;
}

// The source or focus of an amended Feature: the one that the change gives, else the one that `old` has.
function amendedOrigin(change, old) {
  if ('source' in change) return { source: change.source };
  if ('focus' in change) return { focus: change.focus };
  if ('source' in old) return { source: old.source };
  return { focus: old.focus };
}

function amendFeature(draft, change, at) {
  const fault = 'source' in change ? sourceFault(change.source, draft.facts.sources) : null;
  if (fault !== null) return failLine(fault);
  const old = draft.features[at];
  draft.features[at] = build(change.name, change.products ?? old.products, amendedOrigin(change, old), old.again);
  return null;
}

// An amend or a move of a Feature that the queue holds.
function changeFeature(draft, change) {
  const { name } = change;
  const at = indexOf(draft, name);
  if (at < 0) return entryFault('unknown-entry', name);
  if (change.op === 'amend-feature') return amendFeature(draft, change, at);
  const [moved] = draft.features.splice(at, 1);
  draft.live.delete(name);
  insert(draft.features, draft.live, moved, change.position);
  return null;
}

const STEPS = { 'add-relief': addRelief, 'amend-relief': amendRelief, 'add-feature': addFeature, drop: dropEntry };

// facts: { notDone: [names], inFlight: name or null, sources: { path: text or null }, reliefState: 'pending', 'active',
// 'done', or null for the Relief in `queue`, newReliefState: 'active' or 'pending' for a Relief that a change makes open,
// mainQueue: the queue that main has committed, or null, otherRelief: { name, state } of an open Relief of main that
// `queue` does not hold, or null, behind: { branch, relief } when the checked-out branch is behind main on the Relief, with
// main's Relief (open or done) or null, else null }.
export function applyChanges(queue, changes, facts) {
  const draft = draftOf(queue, facts);
  for (const [i, change] of changes.entries()) {
    const step = Object.hasOwn(STEPS, change.op) ? STEPS[change.op] : changeFeature;
    const failed = step(draft, change, i) ?? flightFault(draft);
    if (failed !== null) return failed;
  }
  return { ok: true, queue: { features: draft.features, relief: draft.relief } };
}

// A copy of the queue without the Features and the Relief whose names are in `doneNames`.
export function removeDone(queue, doneNames) {
  const done = new Set(doneNames);
  const relief = queue.relief === null || done.has(queue.relief.name) ? null : { ...queue.relief };
  return { features: queue.features.filter((f) => !done.has(f.name)).map((f) => ({ ...f })), relief };
}

export function formatQueue(queue) {
  return `${JSON.stringify(queue, null, 2)}\n`;
}
