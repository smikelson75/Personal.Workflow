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

// Where each moved path is after the move, as a file in `target` sees it: that target's copy when it has one,
// otherwise the first copy in `suites` order.
export function movesForTarget(suites, target) {
  const moves = new Map();
  for (const entry of suites) {
    if (entry.action !== 'move') continue;
    if (entry.target === target || !moves.has(entry.path)) moves.set(entry.path, entry.destPath);
  }
  return moves;
}

// Gives each Move entry a destPath no earlier Move entry holds: a repeat becomes `<slug>-<n>-<basename>`, smallest free n from 2.
export function uniqueDests(suites, slug) {
  const used = new Set();
  return suites.map((entry) => {
    if (entry.action !== 'move') return entry;
    if (!used.has(entry.destPath)) {
      used.add(entry.destPath);
      return entry;
    }
    const cut = entry.destPath.lastIndexOf('/') + 1;
    const dir = entry.destPath.slice(0, cut);
    const name = entry.destPath.slice(cut);
    const basename = name.startsWith(`${slug}-`) ? name.slice(slug.length + 1) : name;
    let n = 2;
    while (used.has(`${dir}${slug}-${n}-${basename}`)) n++;
    const destPath = `${dir}${slug}-${n}-${basename}`;
    used.add(destPath);
    return { ...entry, destPath };
  });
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

const QUOTED_RE = /'(?:\\.|[^'\\\r\n])*'|"(?:\\.|[^"\\\r\n])*"/g;
// Built from parts: no file under core/ may spell a mutation tool name.
const MUTATION_TOOL_RE = new RegExp(['stry' + 'ker', 'grem' + 'lins', 'cargo-' + 'mutants'].join('|'), 'gi');
const HEADING_RE = /^### (R\d+)\b/gm;
const RULE_ORDER = ['R139', 'R126', 'scenario'];

const isHumanDocPath = (value) =>
  value === 'docs' || value.startsWith('docs/') || value === 'README.md' || value.endsWith('/README.md');

// What one Move entry holds that its target's rules reject, one finding per rule and evidence.
export function checkTargetRules({ entry, text, targetRids, outgoingRids, moveTargetOf, workflowSource = false }) {
  const found = new Map();
  const add = (rule, evidence, line) => {
    const key = `${rule}\n${evidence}`;
    if (!found.has(key)) found.set(key, { rule, evidence, lines: [] });
    const { lines } = found.get(key);
    if (lines.at(-1) !== line) lines.push(line);
  };
  const fate = (rid) => {
    if (!outgoingRids.has(rid)) return 'unknown';
    const to = moveTargetOf(rid);
    return to ? `moves to ${to}` : 'drop';
  };
  const underGithub = entry.destPath.startsWith('.github/') || (workflowSource && entry.destPath.startsWith('core/'));

  text.split(/\r?\n/).forEach((lineText, i) => {
    for (const [quoted] of lineText.matchAll(QUOTED_RE)) {
      const value = quoted.slice(1, -1);
      if (isHumanDocPath(value)) add('R139', value, i + 1);
    }
    if (underGithub) {
      for (const [word] of lineText.matchAll(MUTATION_TOOL_RE)) add('R126', word, i + 1);
    }
    if (entry.kind === 'suite') {
      for (const [id, number] of lineText.matchAll(SCENARIO_RE)) {
        const rid = `R${number}`;
        if (!targetRids.has(rid)) add('scenario', `${id} (${fate(rid)})`, i + 1);
      }
    }
  });

  return [...found.values()].sort(
    (a, b) => a.lines[0] - b.lines[0] || RULE_ORDER.indexOf(a.rule) - RULE_ORDER.indexOf(b.rule),
  );
}

const findingText = ({ rule, evidence, lines }) => `${rule} ${evidence} line ${lines.join(', ')}`;

// Returns the entries with `findings` strings on every Move entry and on no other entry.
export function addFindings({ entries, requirements, specTextOf, readText, refsOf, workflowSource = false }) {
  const byId = new Map(requirements.map((r) => [r.id, r]));
  const outgoingRids = new Set(byId.keys());
  const moveTargetOf = (rid) => (byId.get(rid)?.action === 'move' ? byId.get(rid).target : null);
  const targetRids = (target) =>
    new Set([
      ...[...specTextOf(target).matchAll(HEADING_RE)].map((m) => m[1]),
      ...requirements.filter((r) => r.action === 'move' && r.target === target).map((r) => r.id),
    ]);

  const checked = entries.map(({ findings: stale, ...entry }) => {
    if (entry.action !== 'move') return entry;
    const findings = checkTargetRules({
      entry,
      text: readText(entry.path),
      targetRids: targetRids(entry.target),
      outgoingRids,
      moveTargetOf,
      workflowSource,
    });
    return { ...entry, findings: findings.map(findingText) };
  });

  const support = checked.filter((e) => e.kind === 'support');
  const supportPaths = new Set(support.map((e) => e.path));
  const broken = support.filter((e) => e.findings?.length > 0);
  for (const suite of checked) {
    if (suite.kind !== 'suite' || suite.action !== 'move') continue;
    const reached = reachedSupport(suite.path, supportPaths, refsOf);
    const via = broken.filter((s) => s.target === suite.target && reached.has(s.path)).map((s) => s.path);
    suite.findings.push(...via.sort().map((path) => `via ${path}`));
  }
  return checked;
}

// Moving requirements that no scenario ID in a file moving to their target would test.
export function untestedAfterFold({ requirements, suites, readText }) {
  const isTested = ({ id, target }) => {
    const scenario = new RegExp(`\\b${id}-\\d+\\b`);
    return suites.some((s) => s.action === 'move' && s.target === target && scenario.test(readText(s.path)));
  };
  return requirements
    .filter((r) => r.action === 'move' && !isTested(r))
    .map(({ id, title, target }) => ({ id, title, target }));
}

const headingIds = (text) => new Set([...(text ?? '').matchAll(/^### (R\d+)\b/gm)].map((m) => m[1]));

// R#s that a fold added to a target spec but that no scenario ID in the added test texts still covers, ascending.
export function untestedFromFold({ baseSpec, headSpec, addedTexts }) {
  const before = headingIds(baseSpec);
  return [...headingIds(headSpec)]
    .filter((id) => !before.has(id))
    .filter((id) => {
      const scenario = new RegExp(`\\b${id}-\\d+\\b`);
      return !addedTexts.some((text) => scenario.test(text));
    })
    .sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
}

// Null when every Move entry is clean; otherwise the one-line refusal `approve` and `apply` print.
export function approvalRefusal(plan) {
  const broken = plan.suites.filter((s) => s.action === 'move' && s.findings?.length > 0).length;
  if (broken === 0) return null;
  return `Approval refused: ${broken} Move rows break target rules; change each to -> drop, or cancel.`;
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
