import { parseGlossary } from './glossary-model.mjs';

export function retirements(glossaryDoc, sessionNames) {
  const known = new Set(sessionNames);
  const map = new Map();
  for (const { old, retiredBy } of parseGlossary(glossaryDoc).retired) {
    const key = old.toLowerCase();
    const value = retiredBy !== null && known.has(retiredBy) ? retiredBy : null;
    if (!map.has(key)) {
      map.set(key, value);
      continue;
    }
    if (value === null) continue;
    const current = map.get(key);
    if (current === null || value < current) map.set(key, value);
  }
  return map;
}

export function isExempt(map, term, sessionName) {
  const retiring = map.get(term.toLowerCase());
  return typeof retiring === 'string' && sessionName <= retiring;
}
