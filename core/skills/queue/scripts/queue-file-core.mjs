// Pure parser for .workflow/feature-queue.json: returns the queue or the first fault in the order R191 names.
// No file or git access. `text` null means no file.
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const SOURCE = /^\.workflow\/(?:incubations\/[a-z0-9]+(?:-[a-z0-9]+)*|sessions\/[^/]+)\.md$/;
const CONTROL = /[\u0000-\u001F\u007F-\u009F\u2028\u2029]/;
const ROOT_KEYS = ['features', 'relief'];
const FEATURE_KEYS = ['name', 'products', 'source', 'focus', 'again'];
const RELIEF_REQUIRED = ['name', 'product', 'route', 'focus', 'phases'];
const RELIEF_KEYS = [...RELIEF_REQUIRED, 'again'];

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const fail = (detail) => ({ ok: false, detail });

function entries(root) {
  const list = Array.isArray(root.features) ? root.features.map((value, i) => ({ path: `features[${i}]`, value })) : [];
  return { features: list, relief: isObject(root.relief) ? { path: 'relief', value: root.relief } : null };
}

function unknownKey(root) {
  const { features, relief } = entries(root);
  const groups = [{ path: null, value: root, keys: ROOT_KEYS }];
  for (const f of features) groups.push({ ...f, keys: FEATURE_KEYS });
  if (relief) groups.push({ ...relief, keys: RELIEF_KEYS });
  for (const { path, value, keys } of groups) {
    if (!isObject(value)) continue;
    for (const key of Object.keys(value)) {
      if (!keys.includes(key)) return `unknown key ${path === null ? key : `${path}.${key}`}`;
    }
  }
  return null;
}

function missingKey(root) {
  const { features, relief } = entries(root);
  const need = (path, value, keys) => {
    for (const key of keys) {
      if (!(key in value)) return `${path === null ? key : `${path}.${key}`} is missing`;
    }
    return null;
  };
  const found = need(null, root, ROOT_KEYS);
  if (found) return found;
  for (const f of features) {
    if (!isObject(f.value)) continue;
    const miss = need(f.path, f.value, ['name', 'products']);
    if (miss) return miss;
  }
  return relief ? need(relief.path, relief.value, RELIEF_REQUIRED) : null;
}

function nameFault(path, value) {
  return typeof value.name === 'string' && SLUG.test(value.name) ? null : `${path}.name is not lowercase kebab-case`;
}

function focusOk(text) {
  return typeof text === 'string' && /\S/.test(text) && !CONTROL.test(text);
}

// `again` counts how often the name was used again; it is optional.
function againFault(path, value) {
  return !('again' in value) || (Number.isInteger(value.again) && value.again >= 1)
    ? null : `${path}.again is not an integer of 1 or more`;
}

function featureFault(path, value) {
  if (!isObject(value)) return `${path} is not an object`;
  const bad = nameFault(path, value);
  if (bad) return bad;
  const products = `${path}.products`;
  if (!Array.isArray(value.products)) return `${products} is not an array`;
  if (value.products.length === 0) return `${products} is empty`;
  const seen = new Set();
  for (let i = 0; i < value.products.length; i++) {
    const slug = value.products[i];
    if (typeof slug !== 'string' || !SLUG.test(slug)) return `${products}[${i}] is not a Product slug`;
    if (seen.has(slug)) return `${products}[${i}] repeats ${slug}`;
    seen.add(slug);
  }
  if (('source' in value) === ('focus' in value)) return `${path} needs exactly one of source or focus`;
  if ('source' in value && !(typeof value.source === 'string' && SOURCE.test(value.source))) {
    return `${path}.source is not a path to an Incubation or a Session`;
  }
  if ('focus' in value && !focusOk(value.focus)) return `${path}.focus is not one non-empty line`;
  return againFault(path, value);
}

function reliefFault(value) {
  if (!isObject(value)) return 'relief is not an object';
  const bad = nameFault('relief', value);
  if (bad) return bad;
  if (typeof value.product !== 'string' || !SLUG.test(value.product)) return 'relief.product is not a Product slug';
  if (value.route !== 'defect' && value.route !== 'change') return 'relief.route is not defect or change';
  if (!focusOk(value.focus)) return 'relief.focus is not one non-empty line';
  if (!Number.isInteger(value.phases) || value.phases < 1) return 'relief.phases is not an integer of 1 or more';
  return againFault('relief', value);
}

function valueFault(root) {
  if (!Array.isArray(root.features)) return 'features is not an array';
  for (let i = 0; i < root.features.length; i++) {
    const bad = featureFault(`features[${i}]`, root.features[i]);
    if (bad) return bad;
  }
  return root.relief === null ? null : reliefFault(root.relief);
}

function repeatedName(root) {
  const seen = new Set();
  const all = root.features.map((value, i) => [`features[${i}]`, value]);
  if (root.relief !== null) all.push(['relief', root.relief]);
  for (const [path, value] of all) {
    if (seen.has(value.name)) return `${path}.name repeats ${value.name}`;
    seen.add(value.name);
  }
  return null;
}

export function parseQueue(text) {
  if (text === null) return { ok: true, queue: { features: [], relief: null } };
  const lines = text.split(/\r?\n/);
  if (lines.some((line) => line.startsWith('<<<<<<< ') || line === '=======' || line.startsWith('>>>>>>> '))) {
    return fail('holds conflict markers');
  }
  let root;
  try {
    root = JSON.parse(text);
  } catch {
    return fail('not valid JSON');
  }
  if (!isObject(root)) return fail('not a JSON object');
  const detail = unknownKey(root) ?? missingKey(root) ?? valueFault(root) ?? repeatedName(root);
  if (detail) return fail(detail);
  if (text.replace(/\r\n/g, '\n') !== `${JSON.stringify(root, null, 2)}\n`) {
    return fail('layout is not 2-space JSON with one line feed at the end');
  }
  return { ok: true, queue: { features: root.features, relief: root.relief } };
}
