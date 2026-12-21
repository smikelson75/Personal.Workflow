// Pure core of Feature Queue changes: parses a JSON array of changes and applies it to a queue.
// No file or git access.
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const SOURCE = /^\.workflow\/(?:incubations\/[a-z0-9]+(?:-[a-z0-9]+)*|sessions\/[^/]+)\.md$/;
const CONTROL = /[\u0000-\u001F\u007F-\u009F\u2028\u2029]/;
const NOT_YET = ['add-relief', 'amend-relief'];
const SHAPES = {
  'add-feature': { required: ['name', 'products'], allowed: ['name', 'products', 'source', 'focus', 'position'] },
  'amend-feature': { required: ['name'], allowed: ['name', 'products', 'source', 'focus'] },
  'move-feature': { required: ['name', 'position'], allowed: ['name', 'position'] },
  drop: { required: ['name'], allowed: ['name'] },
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
  return null;
}

function changeFault(i, change) {
  const path = `changes[${i}]`;
  if (!isObject(change)) return `${path} is not an object`;
  if (typeof change.op !== 'string' || !(Object.hasOwn(SHAPES, change.op) || NOT_YET.includes(change.op))) {
    return `${path}.op is not a known op`;
  }
  if (NOT_YET.includes(change.op)) return `${path}.op ${change.op} is not available yet`;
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

// A Feature with keys in the order name, products, then source or focus.
function build(name, products, origin) {
  return { name, products, ...origin };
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

// facts: { notDone: [names], inFlight: name or null, sources: { path: text or null } }.
export function applyChanges(queue, changes, facts) {
  const features = queue.features.map((f) => ({ ...f }));
  let relief = queue.relief === null ? null : { ...queue.relief };
  const live = new Set(facts.notDone);
  const inFlight = facts.inFlight ?? null;
  const line = (kind, name) => ({ ok: false, line: `queue: ${kind}: ${name}` });
  const indexOf = (name) => features.findIndex((f) => f.name === name);
  const flightFault = () => {
    if (inFlight === null || indexOf(inFlight) < 0) return null;
    const first = features.find((f) => live.has(f.name));
    if (first?.name === inFlight) return null;
    return { ok: false, line: `queue: feature-in-flight: ${inFlight} is in progress; add a Relief, or drop it first.` };
  };
  for (const change of changes) {
    const { name } = change;
    if (change.op === 'add-feature') {
      if (indexOf(name) >= 0 || relief?.name === name) return line('duplicate-name', name);
      const fault = 'source' in change ? sourceFault(change.source, facts.sources) : null;
      if (fault !== null) return { ok: false, line: fault };
      const origin = 'source' in change ? { source: change.source } : { focus: change.focus };
      insert(features, live, build(name, change.products, origin), change.position);
    } else if (change.op === 'drop') {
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
        features[at] = build(name, change.products ?? old.products, origin);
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

// A copy of the queue without the Features whose names are in `doneNames`. The relief stays.
export function removeDone(queue, doneNames) {
  const done = new Set(doneNames);
  return { features: queue.features.filter((f) => !done.has(f.name)).map((f) => ({ ...f })), relief: queue.relief === null ? null : { ...queue.relief } };
}

export function formatQueue(queue) {
  return `${JSON.stringify(queue, null, 2)}\n`;
}
