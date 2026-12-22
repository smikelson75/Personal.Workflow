// Pure core of Feature Queue changes: parses a JSON array of changes and applies it to a queue.
// No file or git access.
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const SOURCE = /^\.workflow\/(?:incubations\/[a-z0-9]+(?:-[a-z0-9]+)*|sessions\/[^/]+)\.md$/;
const CONTROL = /[\u0000-\u001F\u007F-\u009F\u2028\u2029]/;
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

function valueFault(path, change) {
  const has = (key) => key in change;
  if (typeof change.name !== 'string' || !SLUG.test(change.name)) return `${path}.name is not lowercase kebab-case`;
  if (has('products')) {
    const bad = productsFault(`${path}.products`, change.products);
    if (bad) return bad;
  }
  if (has('product') && !(typeof change.product === 'string' && SLUG.test(change.product))) {
    return `${path}.product is not a Product slug`;
  }
  if (change.op === 'amend-relief' && !has('route') && !has('focus') && !has('phases')) return `${path} changes nothing`;
  if (has('route') && change.route !== 'defect' && change.route !== 'change') return `${path}.route is not defect or change`;
  if (change.op === 'add-feature' && has('source') === has('focus')) return `${path} needs exactly one of source or focus`;
  if (change.op === 'amend-feature') {
    if (has('source') && has('focus')) return `${path} needs exactly one of source or focus`;
    if (!has('products') && !has('source') && !has('focus')) return `${path} changes nothing`;
  }
  if (has('source') && !(typeof change.source === 'string' && SOURCE.test(change.source))) {
    return `${path}.source is not a path to an Incubation or a Session`;
  }
  if (has('focus') && !(typeof change.focus === 'string' && /\S/.test(change.focus) && !CONTROL.test(change.focus))) {
    return `${path}.focus is not one non-empty line`;
  }
  if (has('position') && !(Number.isInteger(change.position) && change.position >= 1)) {
    return `${path}.position is not an integer of 1 or more`;
  }
  if (has('phases') && !(Number.isInteger(change.phases) && change.phases >= 1)) {
    return `${path}.phases is not an integer of 1 or more`;
  }
  return null;
}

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
export function isGraduated(text) {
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

// facts: { notDone: [names], inFlight: name or null, sources: { path: text or null }, reliefState: 'pending', 'active',
// 'done', or null for the Relief in `queue`, newReliefState: 'active' or 'pending' for a Relief that a change makes open,
// mainQueue: the queue that main has committed, or null, otherRelief: { name, state } of an open Relief of main that
// `queue` does not hold, or null, behind: { branch, relief } when the checked-out branch is behind main on the Relief, with
// main's Relief (open or done) or null, else null }.
export function applyChanges(queue, changes, facts) {
  const features = queue.features.map((f) => ({ ...f }));
  let relief = queue.relief === null ? null : { ...queue.relief };
  let state = facts.reliefState ?? null;
  // The `phases` of the Relief before the changes; an amend can raise it by 1 only.
  let phasesBefore = relief?.phases;
  const live = new Set(facts.notDone);
  const inFlight = facts.inFlight ?? null;
  const line = (kind, name) => ({ ok: false, line: `queue: ${kind}: ${name}` });
  const indexOf = (name) => features.findIndex((f) => f.name === name);
  const behind = facts.behind ?? null;
  // True while `relief` is one that an add-relief of `changes` added.
  let added = false;
  // The failing result for a drop or amend of a Relief that the branch or main holds, on a branch that is behind, or null.
  const behindFault = (name) => {
    if (behind === null) return null;
    if (queue.features.some((f) => f.name === name) || indexOf(name) >= 0) return null;
    if (queue.relief?.name !== name && behind.relief?.name !== name) return null;
    if (added && relief?.name === name) return null;
    return { ok: false, line: `queue: relief-behind-main: ${name}: merge main into ${behind.branch}, then rerun.` };
  };
  // The queue before the changes and main's committed queue; a name that either holds is used again.
  const earlier = [queue, facts.mainQueue ?? null].filter((q) => q !== null);
  const featureAgain = (name) => nextAgain(earlier.map((q) => q.features.find((f) => f.name === name)));
  const reliefAgain = (name) => nextAgain(earlier.map((q) => (q.relief?.name === name ? q.relief : undefined)));
  const flightFault = () => {
    if (inFlight === null || indexOf(inFlight) < 0) return null;
    const first = features.find((f) => live.has(f.name));
    if (first?.name === inFlight) return null;
    return { ok: false, line: `queue: feature-in-flight: ${inFlight} is in progress; add a Relief, or drop it first.` };
  };
  for (const [i, change] of changes.entries()) {
    const { name } = change;
    if (change.op === 'add-relief') {
      const open = facts.otherRelief ?? (relief !== null && state !== 'done' ? { name: relief.name, state } : null);
      if (open !== null) {
        return { ok: false, line: `queue: relief-exists: ${open.name} is ${open.state}; finish or drop it first.` };
      }
      // On a branch behind main on the Relief, the old copy of the Relief in the file is free: main decides it is gone.
      const taken = behind === null ? relief?.name === name : behind.relief?.name === name;
      if (indexOf(name) >= 0 || taken) return line('duplicate-name', name);
      relief = { name, product: change.product, route: change.route, focus: change.focus, phases: 1, ...againKey(reliefAgain(name)) };
      state = facts.newReliefState;
      phasesBefore = relief.phases;
      added = true;
    } else if (change.op === 'amend-relief') {
      const stale = behindFault(name);
      if (stale !== null) return stale;
      if (relief?.name !== name) return line('unknown-entry', name);
      const { op, ...updates } = change;
      if ('phases' in updates) {
        const next = phasesBefore + 1;
        if (updates.phases !== next) {
          return { ok: false, line: `queue: invalid-change: changes[${i}].phases is not ${next}, one more than now` };
        }
        // One more Phase opens a done Relief again.
        if (state === 'done') state = facts.newReliefState;
      }
      relief = { ...relief, ...updates };
    } else if (change.op === 'add-feature') {
      if (indexOf(name) >= 0 || relief?.name === name || behind?.relief?.name === name) return line('duplicate-name', name);
      const fault = 'source' in change ? sourceFault(change.source, facts.sources) : null;
      if (fault !== null) return { ok: false, line: fault };
      const origin = 'source' in change ? { source: change.source } : { focus: change.focus };
      insert(features, live, build(name, change.products, origin, featureAgain(name)), change.position);
    } else if (change.op === 'drop') {
      const stale = behindFault(name);
      if (stale !== null) return stale;
      const at = indexOf(name);
      if (at >= 0) {
        features.splice(at, 1);
        live.delete(name);
      } else if (relief?.name === name) {
        relief = null;
      } else {
        return line('unknown-entry', name);
      }
    } else {
      const at = indexOf(name);
      if (at < 0) return line('unknown-entry', name);
      if (change.op === 'amend-feature') {
        const fault = 'source' in change ? sourceFault(change.source, facts.sources) : null;
        if (fault !== null) return { ok: false, line: fault };
        const old = features[at];
        const origin = 'source' in change ? { source: change.source }
          : 'focus' in change ? { focus: change.focus }
            : 'source' in old ? { source: old.source } : { focus: old.focus };
        features[at] = build(name, change.products ?? old.products, origin, old.again);
      } else {
        const [moved] = features.splice(at, 1);
        live.delete(name);
        insert(features, live, moved, change.position);
      }
    }
    const blocked = flightFault();
    if (blocked !== null) return blocked;
  }
  return { ok: true, queue: { features, relief } };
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
