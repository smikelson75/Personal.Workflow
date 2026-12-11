// Pure fold rules for /retire-product: no file system or git access, so callers pass in what each rule reads.

const SCENARIO_RE = /\bR(\d+)-\d+\b/g;

function scenarioRequirementIds(text) {
  return [...new Set([...text.matchAll(SCENARIO_RE)].map((m) => `R${m[1]}`))];
}

export function fileKind(text) {
  return scenarioRequirementIds(text).length > 0 ? 'suite' : 'support';
}

// A suite moves to the target holding the most of its moving requirements; ties go to the first listed target.
export function sortSuite(text, { requirements, targets }) {
  const byId = new Map(requirements.map((r) => [r.id, r]));
  const moveCounts = new Map();
  for (const id of scenarioRequirementIds(text)) {
    const req = byId.get(id);
    if (req?.action === 'move') moveCounts.set(req.target, (moveCounts.get(req.target) ?? 0) + 1);
  }

  let best = null;
  let bestCount = 0;
  for (const target of targets) {
    const count = moveCounts.get(target) ?? 0;
    if (count > bestCount) {
      best = target;
      bestCount = count;
    }
  }
  return best ? { action: 'move', target: best } : { action: 'drop', target: null };
}

// The support files a suite imports, directly or through other support files, breadth-first.
function reachedSupport(suitePath, supportPaths, refsOf) {
  const reached = new Set();
  const queue = [suitePath];
  for (let i = 0; i < queue.length; i++) {
    for (const ref of refsOf(queue[i])) {
      if (!supportPaths.has(ref) || reached.has(ref)) continue;
      reached.add(ref);
      queue.push(ref);
    }
  }
  return reached;
}

// `supportPaths` is a Map of support file path -> the Oracle path it sits under.
export function sortSupportFiles({ suites, supportPaths, targets, refsOf, pinned }) {
  const wanted = new Map([...supportPaths.keys()].map((path) => [path, new Set()]));
  for (const suite of suites) {
    if (suite.action !== 'move') continue;
    for (const path of reachedSupport(suite.path, supportPaths, refsOf)) wanted.get(path).add(suite.target);
  }

  const entries = [];
  for (const path of [...supportPaths.keys()].sort()) {
    const entry = { path, oraclePath: supportPaths.get(path), kind: 'support' };
    const pin = pinned.get(path);
    const goesTo = pin === 'drop' ? [] : targets.filter((t) => wanted.get(path).has(t) || pin?.has(t));
    if (goesTo.length === 0) {
      entries.push({ ...entry, action: 'drop', target: null });
    } else {
      for (const target of goesTo) entries.push({ ...entry, action: 'move', target });
    }
  }
  return entries;
}
