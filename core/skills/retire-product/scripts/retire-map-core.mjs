// Pure rules of the Product Map in a retirement: the Keep row of the outgoing Product, and the map without it. No file
// or git access.
import { foldPath } from '../../pull-work/scripts/gate-core.mjs';

// The Product Map row of a retirement, or null when the map has no row for it. `remaining` is the number of Products
// with a spec other than the outgoing one; below two the map is deleted.
export function mapRow({ map, slug, targets, remaining }) {
  const deleted = remaining < 2;
  if (!deleted && !Object.hasOwn(map, slug)) return null;
  return { slug, targets, deleted };
}

// The map without the outgoing Product. Each of its paths goes to every target that does not list the same path yet;
// paths that differ only in letter case are the same when `ignoreCase` is true.
export function withoutProduct(map, slug, targets, ignoreCase) {
  const next = {};
  for (const [key, paths] of Object.entries(map)) {
    if (key !== slug) next[key] = [...paths];
  }
  const outgoing = map[slug] ?? [];
  for (const target of targets) {
    if (outgoing.length === 0) break;
    const current = next[target] ?? [];
    const listed = new Set(current.map((path) => foldPath(path, ignoreCase)));
    for (const path of outgoing) {
      const key = foldPath(path, ignoreCase);
      if (listed.has(key)) continue;
      listed.add(key);
      current.push(path);
    }
    next[target] = current;
  }
  return next;
}
