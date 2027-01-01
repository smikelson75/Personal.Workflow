// Every decision of `blast-radius.mjs`: the retirement plan of /retire-product and the stops before it. No file, Git,
// or process access: the repository is read only through the `port` object that the caller passes. head(slug) -> the
// checked-out branch, or a BranchStop; changed() -> paths; specSlugs(); planSlugs() -> the folders of
// `.workflow/plans`; read(path) -> text or null; reconciled(slug); trackedFiles(); branches(slug) -> the `workflow/`
// branches that may hold Phase work; grep(needles) -> `{ path, line, text }` rows; tagged(slugs) -> `{ path, slugs }`
// rows; productMap() and slowTests() -> what `readMap` and `readSlowTests` return; workflowSource(); ignoresCase().
import { posix } from 'node:path';
import { BranchStop, folderLines } from '../../pull-work/scripts/branch-core.mjs';
import { foldPath } from '../../pull-work/scripts/gate-core.mjs';
import { isTestFile } from '../../pull-work/scripts/own-tests-core.mjs';
import { TAG_RE } from '../../pull-work/scripts/tracked-docs-core.mjs';
import { asRuntimePath } from '../../pull-work/scripts/workflow-source-core.mjs';
import {
  addFindings,
  approvalRefusal,
  fileKind,
  sortSuite,
  sortSupportFiles,
  uniqueDests,
  untestedAfterFold,
} from './fold-rules.mjs';
import {
  backticked,
  namesProduct,
  normalizeOraclePath,
  oracleRefPattern,
  parseArgs,
  parseRequirements,
  UsageError,
} from './blast-radius-core.mjs';
import { listReferences } from './suite-paths.mjs';
import { mapRow } from './retire-map-core.mjs';
import { slowRow } from './retire-slow-core.mjs';

const MAP_PATH = '.workflow/product-map.json';
const LIST_PATH = '.workflow/slow-tests.json';

function byText(a, b) {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

// What finalizePlan needs beyond the plan itself, kept off the plan so it stays out of --json.
const planState = new WeakMap();

function coversPath(parent, child) {
  return child === parent || child.startsWith(`${parent}/`);
}

function mentionsOracle(line, outgoingOracles) {
  return outgoingOracles.filter(Boolean).some((op) => oracleRefPattern(op).test(line));
}

// An override item names an R#, a Tracked Doc, one outgoing file, or a whole outgoing Oracle folder row.
function suitesForItem(plan, item) {
  const exact = plan.suites.filter((s) => s.path === item);
  if (exact.length > 0) return exact;
  const folder = normalizeOraclePath(item);
  if (!plan.outgoingOracles.some((op) => normalizeOraclePath(op) === folder)) return [];
  return plan.suites.filter((s) => coversPath(folder, s.path));
}

function parsePlanPhases(planText) {
  if (!planText) return [];
  const lines = planText.split(/\r?\n/);
  let inPhases = false;
  const rows = [];
  for (const line of lines) {
    if (/^## Phases\s*$/.test(line)) {
      inPhases = true;
      continue;
    }
    if (inPhases && /^## /.test(line)) break;
    if (!inPhases) continue;
    if (!line.trim().startsWith('|')) continue;
    const cells = line.split('|').map((c) => c.trim());
    // cells: ['', '#', 'Phase', 'Status', 'Covers', 'Detail', '']
    if (cells.length < 5) continue;
    const id = cells[1];
    const phase = cells[2];
    const status = cells[3];
    if (!id || id === '#' || /^-+$/.test(id)) continue;
    rows.push({ id, phase, status });
  }
  return rows;
}

function readNextLine(planText) {
  if (!planText) return null;
  const line = planText.split(/\r?\n/).find((l) => /^- Next:/.test(l));
  return line ? line.replace(/^- /, '').trim() : null;
}

function readCarryForwardCount(planText) {
  if (!planText) return 0;
  const lines = planText.split(/\r?\n/);
  let inSection = false;
  let count = 0;
  for (const line of lines) {
    if (/^## Carry-forward\s*$/.test(line)) {
      inSection = true;
      continue;
    }
    if (inSection && /^## /.test(line)) break;
    if (inSection && /^- /.test(line)) count++;
  }
  return count;
}

// The checked-out branch; a stop with its code name when HEAD cannot be used.
function currentBranch(slug, port) {
  try {
    return port.head(slug);
  } catch (err) {
    if (!(err instanceof BranchStop)) throw err;
    const first = err.lines[0] ?? '';
    let code = 'branch-stop';
    if (first.startsWith('Detached HEAD')) code = 'detached-head';
    else if (first.startsWith("Branch 'main' not found")) code = 'missing-main';
    else if (first.startsWith('Merge in progress')) code = 'merge-in-progress';
    throw new BranchStop([`${code}: ${first}`, ...err.lines.slice(1)]);
  }
}

function requireCleanTree(port) {
  const changed = port.changed();
  if (changed.length > 0) {
    throw new BranchStop([
      'dirty-tree: Uncommitted changes stop /retire-product:',
      ...folderLines(changed),
      'Commit or stash changes, then rerun /retire-product.',
    ]);
  }
}

// Every named Product must exist; returns the existing Product slugs.
function requireKnownProducts(slugs, port) {
  const existing = port.specSlugs();
  const existingLabel = existing.length > 0 ? existing.join(', ') : '(none)';
  for (const s of slugs) {
    if (!existing.includes(s)) {
      throw new BranchStop([`unknown-product: Unknown Product '${s}'. Existing Products: ${existingLabel}.`]);
    }
  }
  return existing;
}

// A resting target must have no active Phase and no spec changes since Reconciled.
function requireTargetReady(target, port) {
  const planText = port.read(`.workflow/plans/${target}/plan.md`);
  const active = parsePlanPhases(planText).find((r) => /^(?:in progress|gating)$/i.test(r.status));
  if (active) {
    const nextLine = readNextLine(planText) ?? 'Next: (none)';
    throw new BranchStop([
      `target-mid-phase: Target '${target}' has Phase ${active.id} (${active.status}) — ${nextLine}.`,
    ]);
  }

  if (!port.reconciled(target)) {
    throw new BranchStop([
      `target-unreconciled: Target '${target}' has spec changes since Reconciled. Run /work-planner ${target} first.`,
    ]);
  }
}

export function checkPreconditions({ slug, targets }, port) {
  const branch = currentBranch(slug, port);
  if (branch !== 'main' && branch !== `workflow/retire-${slug}`) {
    throw new BranchStop([
      `not-on-main: On branch '${branch}'; /retire-product requires 'main' (or 'workflow/retire-${slug}').`,
    ]);
  }

  requireCleanTree(port);

  if (targets.includes(slug)) {
    throw new BranchStop([`self-target: Outgoing Product '${slug}' cannot also be a resting target.`]);
  }

  const existing = requireKnownProducts([slug, ...targets], port);
  for (const target of targets) requireTargetReady(target, port);

  return { branch, existing };
}

function isHumanFacingProse(token) {
  if (!token.endsWith('.md')) return false;
  if (token.startsWith('.github/skills/') || token.startsWith('.workflow/')) return false;
  return token.startsWith('docs/') || posix.basename(token) === 'README.md';
}

function isMachineOrCommand(token) {
  if (token.startsWith('.github/') || token.startsWith('.workflow/') || token.startsWith('language-addons/')) {
    return true;
  }
  if (/\.(?:mjs|js|ts|json|ps1|sh)$/i.test(token)) return true;
  if (/^\/[a-z][a-z0-9-]*$/i.test(token)) return true;
  return false;
}

function classifyRequirements(slug, targets, port) {
  const outgoingText = port.read(`.workflow/specs/${slug}-spec.md`) ?? '';
  const reqs = parseRequirements(outgoingText);
  const targetTokens = new Map(
    targets.map((t) => [t, new Set(backticked(port.read(`.workflow/specs/${t}-spec.md`) ?? ''))]),
  );
  const workflowSource = port.workflowSource();

  return reqs.map((req) => {
    const runtimeTokens = req.tokens.map((tok) => asRuntimePath(tok, workflowSource));
    const hasHumanProse = runtimeTokens.some(isHumanFacingProse);
    const hasMachine = runtimeTokens.some(isMachineOrCommand) || /(?:^|\s)\/[a-z][a-z0-9-]*/i.test(req.body);
    if (hasHumanProse && !hasMachine) {
      return { id: req.id, title: req.title, action: 'drop', target: null };
    }
    if (targets.length === 0) {
      return { id: req.id, title: req.title, action: 'drop', target: null };
    }
    let bestTarget = targets[0];
    let bestScore = -1;
    for (const t of targets) {
      const tSet = targetTokens.get(t);
      let score = 0;
      for (const tok of req.tokens) {
        if (tSet.has(tok)) score++;
      }
      if (score > bestScore) {
        bestScore = score;
        bestTarget = t;
      }
    }
    return { id: req.id, title: req.title, action: 'move', target: bestTarget };
  });
}

// The unique normalized Oracle paths on the `- Oracle:` lines of a plan text.
function oraclePathsOf(planText) {
  const paths = [];
  for (const line of planText.split(/\r?\n/)) {
    if (!/^- Oracle:/.test(line)) continue;
    for (const p of backticked(line)) {
      const norm = normalizeOraclePath(p);
      if (norm) paths.push(norm);
    }
  }
  return [...new Set(paths)];
}

function readAllOracles(port) {
  const map = new Map();
  for (const slug of port.planSlugs()) {
    const planText = port.read(`.workflow/plans/${slug}/plan.md`);
    if (!planText) continue;
    map.set(slug, oraclePathsOf(planText));
  }
  return map;
}

function computeTargetTestDir(target, targetOracles, trackedFiles) {
  const base = targetOracles[0] ?? `tests/${target}`;
  const acceptanceDir = `${base}/acceptance`;
  const hasAcceptance = trackedFiles.some((f) => f.startsWith(`${acceptanceDir}/`));
  return hasAcceptance ? acceptanceDir : base;
}

// True when `path` lies in the folder `unit/` directly inside one of the `Oracle` entries.
function inUnitFolder(path, oracles, ignoreCase) {
  const target = foldPath(path, ignoreCase);
  return oracles.some((op) => target.startsWith(foldPath(`${op}/unit/`, ignoreCase)));
}

// Where a moved file goes in `target`. A locked unit suite stays one, in the `unit/` folder of the target.
function computeSuiteDest(plan, suite, target) {
  const { targetTestDirs, unitDirs, ignoreCase } = planState.get(plan);
  const isUnitSuite =
    (suite.kind === 'suite' || isTestFile(suite.path)) && inUnitFolder(suite.path, plan.outgoingOracles, ignoreCase);
  const dir = (isUnitSuite ? unitDirs : targetTestDirs).get(target) ?? `tests/${target}`;
  return `${dir}/${plan.slug}-${posix.basename(suite.path)}`;
}

// Lists the outgoing Oracle files; finalizePlan decides where each one goes.
function classifyOraclesAndSuites(slug, { allOracles, trackedFiles, port }) {
  const outgoingOracles = allOracles.get(slug) ?? [];
  const otherOracles = [...allOracles.entries()].filter(([p]) => p !== slug).sort((a, b) => byText(a[0], b[0]));

  const locked = [];
  const lockedSet = new Set();
  const suites = [];

  const findLocker = (path) => {
    for (const [otherSlug, paths] of otherOracles) {
      if (paths.some((op) => coversPath(op, path))) return otherSlug;
    }
    return null;
  };

  for (const oraclePath of outgoingOracles) {
    const trackedUnder = trackedFiles.filter((f) => coversPath(oraclePath, f));
    const wholeLocker = findLocker(oraclePath);
    if (wholeLocker) {
      if (!lockedSet.has(oraclePath)) {
        lockedSet.add(oraclePath);
        locked.push({ path: oraclePath, lockedBy: wholeLocker });
      }
      continue;
    }

    for (const file of trackedUnder) {
      const fileLocker = findLocker(file);
      if (fileLocker) {
        if (!lockedSet.has(file)) {
          lockedSet.add(file);
          locked.push({ path: file, lockedBy: fileLocker });
        }
        continue;
      }

      suites.push({
        path: file,
        oraclePath,
        kind: fileKind(port.read(file) ?? ''),
        action: 'drop',
        target: null,
        destPath: null,
      });
    }
  }

  return { outgoingOracles, locked, suites };
}

function classifyTrackedDocs(slug, targets, port) {
  const docs = port.tagged([slug]);
  return docs.map((d) => {
    const oldSlugs = d.slugs.split(', ');
    const replaced = [];
    for (const s of oldSlugs) {
      if (s === slug) {
        for (const t of targets) {
          if (!replaced.includes(t)) replaced.push(t);
        }
      } else if (!replaced.includes(s)) {
        replaced.push(s);
      }
    }
    return { path: d.path, oldSlugs, newSlugs: replaced };
  });
}

function collectUnfinishedWork(slug, port) {
  const items = [];
  const planText = port.read(`.workflow/plans/${slug}/plan.md`);
  if (planText) {
    const nextLine = readNextLine(planText);
    if (nextLine && nextLine !== 'Next: done') {
      items.push(nextLine);
    }
    for (const row of parsePlanPhases(planText)) {
      if (/^(?:in progress|gating)$/i.test(row.status)) {
        items.push(`Active phase: ${row.id} (${row.status})`);
      }
    }
    const carryCount = readCarryForwardCount(planText);
    if (carryCount > 0) {
      items.push(`Carry-forward: ${carryCount} hold${carryCount === 1 ? '' : 's'}`);
    }
  }
  const branches = port.branches(slug).filter((b) => b !== `workflow/retire-${slug}`);
  if (branches.length > 0) {
    items.push(`Unlanded branches: ${branches.join(', ')}`);
  }
  return items;
}

// The bucket a grep row belongs to: 'sweep' when it names the Product, 'report' when it names an outgoing Oracle.
function leftoverBucket(row, { slug, outgoingOracles, excludedExact, keepDocPaths }) {
  const skipped =
    row.path.startsWith('.workflow/sessions/') ||
    row.path.startsWith(`.workflow/plans/${slug}/`) ||
    excludedExact.has(row.path) ||
    (keepDocPaths.has(row.path) && TAG_RE.test(row.text.trim()));
  if (skipped) return null;
  if (namesProduct(row.text, slug)) return 'sweep';
  return mentionsOracle(row.text, outgoingOracles) ? 'report' : null;
}

// Each leftover file's sweep and report line numbers.
function groupLeftovers(rows, ctx) {
  const byFile = new Map();
  for (const row of rows) {
    const bucket = leftoverBucket(row, ctx);
    if (bucket === null) continue;
    if (!byFile.has(row.path)) byFile.set(row.path, { sweep: new Set(), report: new Set() });
    byFile.get(row.path)[bucket].add(row.line);
  }
  return byFile;
}

function scanLeftoverReferences({ slug, outgoingOracles, suites, keepDocs, allOracles }, port) {
  const needles = [...new Set([slug, `${slug}-spec.md`, `.workflow/plans/${slug}`, ...outgoingOracles])].filter(
    Boolean,
  );
  if (needles.length === 0) return [];

  const ctx = {
    slug,
    outgoingOracles,
    excludedExact: new Set([`.workflow/specs/${slug}-spec.md`, MAP_PATH, LIST_PATH, ...suites.map((s) => s.path)]),
    keepDocPaths: new Set(keepDocs.map((d) => d.path)),
  };
  const otherOraclePaths = [...allOracles.entries()].filter(([p]) => p !== slug).flatMap(([, paths]) => paths);
  const byFile = groupLeftovers(port.grep(needles), ctx);

  const isReport = (filePath) =>
    filePath.startsWith('.workflow/adr/') ||
    filePath.startsWith('.workflow/incubations/') ||
    filePath.startsWith('docs/research/') ||
    otherOraclePaths.some((op) => coversPath(op, filePath));

  const sorted = (set) => [...set].sort((a, b) => a - b);
  return [...byFile.keys()].sort(byText).flatMap((filePath) => {
    const { sweep, report } = byFile.get(filePath);
    if (isReport(filePath)) return [{ path: filePath, lines: sorted(new Set([...sweep, ...report])), kind: 'report' }];
    const rows = [];
    if (sweep.size > 0) rows.push({ path: filePath, lines: sorted(sweep), kind: 'sweep' });
    if (report.size > 0) rows.push({ path: filePath, lines: sorted(report), kind: 'report' });
    return rows;
  });
}

// The Product Map row of the outgoing Product, or null without a map file or without a row. A map that is not valid stops
// the plan.
function productMapOf(slug, targets, port) {
  const read = port.productMap();
  if (read.missing) return null;
  if (read.detail !== undefined) throw new BranchStop([`Product Map not valid - ${read.detail}`]);
  const remaining = read.slugs.filter((s) => s !== slug).length;
  const row = mapRow({ map: read.map, slug, targets, remaining });
  return row ? { path: MAP_PATH, ...row } : null;
}

// The Slow Test List row, or null without a list or without an outgoing file in it. A list that is not valid stops the
// plan.
function slowTestsOf(slug, outgoingOracles, port) {
  const read = port.slowTests();
  if (read.missing) return null;
  if (read.detail !== undefined) throw new BranchStop([`Slow Test List not valid - ${read.detail}`]);
  const fold = (path) => foldPath(normalizeOraclePath(path), read.ignoreCase);
  const inside = (path, entries) => entries.some((entry) => coversPath(fold(entry), fold(path)));
  const others = read.oracles.filter((p) => p.slug !== slug).flatMap((p) => p.paths);
  const isOutgoing = (path) => inside(path, outgoingOracles) && !inside(path, others);
  const row = slowRow({ entries: read.entries, isOutgoing });
  return row ? { path: LIST_PATH, ...row } : null;
}

export function buildPlan({ slug, targets = [] }, port) {
  const productMap = productMapOf(slug, targets, port);
  const allOracles = readAllOracles(port);
  const trackedFiles = port.trackedFiles();
  const targetTestDirs = new Map(
    targets.map((t) => [t, computeTargetTestDir(t, allOracles.get(t) ?? [], trackedFiles)]),
  );

  const requirements = classifyRequirements(slug, targets, port);
  const { outgoingOracles, locked, suites } = classifyOraclesAndSuites(slug, { allOracles, trackedFiles, port });
  const slowTests = slowTestsOf(slug, outgoingOracles, port);
  const keepDocs = classifyTrackedDocs(slug, targets, port);
  const unfinishedWork = collectUnfinishedWork(slug, port);
  const planFileCount = trackedFiles.filter((f) => f.startsWith(`.workflow/plans/${slug}/`)).length;
  const leftoverReferences = scanLeftoverReferences({ slug, outgoingOracles, suites, keepDocs, allOracles }, port);

  const plan = {
    slug,
    targets,
    branch: `workflow/retire-${slug}`,
    planFileCount,
    outgoingOracles,
    requirements,
    suites,
    keepDocs,
    productMap,
    slowTests,
    lockedOracles: locked,
    unfinishedWork,
    leftoverReferences,
    _targetTestDirs: Object.fromEntries(targetTestDirs),
  };
  planState.set(plan, {
    tracked: new Set(trackedFiles),
    overridden: new Set(),
    pinned: new Map(),
    targetTestDirs,
    unitDirs: new Map(targets.map((t) => [t, `${allOracles.get(t)?.[0] ?? `tests/${t}`}/unit`])),
    ignoreCase: port.ignoresCase(),
  });
  return finalizePlan(plan, port);
}

// Re-sorts every file from the current requirement actions and path overrides.
function finalizePlan(plan, port) {
  const readText = (path) => port.read(path) ?? '';
  const { tracked, overridden, pinned } = planState.get(plan);
  const withDest = (entry) => ({
    ...entry,
    destPath: entry.action === 'move' ? computeSuiteDest(plan, entry, entry.target) : null,
  });

  const suites = plan.suites
    .filter((s) => s.kind === 'suite')
    .map((s) => (overridden.has(s.path) ? s : withDest({ ...s, ...sortSuite(readText(s.path), plan) })));
  const refsOf = (path) =>
    /\.[cm]?js$/.test(path) ? listReferences(readText(path), { fromPath: path, tracked }).map((r) => r.target) : [];
  const support = sortSupportFiles({
    suites,
    supportPaths: new Map(plan.suites.filter((s) => s.kind === 'support').map((s) => [s.path, s.oraclePath])),
    targets: plan.targets,
    refsOf,
    pinned,
  });
  plan.suites = addFindings({
    entries: uniqueDests([...suites, ...support.map(withDest)], plan.slug),
    requirements: plan.requirements,
    specTextOf: (target) => readText(`.workflow/specs/${target}-spec.md`),
    readText,
    refsOf,
    workflowSource: port.workflowSource(),
  });
  plan.untested = untestedAfterFold({ requirements: plan.requirements, suites: plan.suites, readText });
  return plan;
}

// An override on an R# sets the requirement's action and target.
function applyRequirementOverride(plan, ov) {
  const req = plan.requirements.find((r) => r.id === ov.item);
  if (!req) throw new UsageError();
  req.action = ov.action;
  req.target = ov.action === 'move' ? ov.target : null;
}

// A support file keeps with the folder that uses it, pins to drop, or pins to the override's target.
function applySupportOverride(pinned, suite, ov, isFolder) {
  if (ov.action === 'keep') {
    // A kept folder leaves its support files to follow the suites that use them.
    if (isFolder) return;
    throw new UsageError();
  }
  if (ov.action === 'drop') {
    pinned.set(suite.path, 'drop');
    return;
  }
  const extra = pinned.get(suite.path);
  pinned.set(suite.path, new Set([...(extra instanceof Set ? extra : []), ov.target]));
}

function applySuiteOverride(plan, state, suite, ov) {
  state.overridden.add(suite.path);
  suite.action = ov.action;
  suite.target = ov.action === 'move' ? ov.target : null;
  suite.destPath = ov.action === 'move' ? computeSuiteDest(plan, suite, ov.target) : null;
}

// An override on a Tracked Doc, a suite file, or an Oracle folder of them.
function applyPathOverride(plan, ov, state) {
  if ((ov.item === MAP_PATH || ov.item === LIST_PATH) && ov.action === 'keep') return;
  const doc = plan.keepDocs.find((d) => d.path === ov.item);
  if (doc && ov.action === 'keep') return;
  const matched = suitesForItem(plan, ov.item);
  if (matched.length === 0) throw new UsageError();
  const isFolder = matched.length > 1 || matched[0].path !== ov.item;
  for (const suite of matched) {
    if (suite.kind === 'support') applySupportOverride(state.pinned, suite, ov, isFolder);
    else applySuiteOverride(plan, state, suite, ov);
  }
}

export function applyOverrides(plan, overrides, port) {
  const { overridden, pinned } = planState.get(plan);
  const state = { overridden, pinned };

  for (const ov of overrides) {
    if (/^R\d+$/.test(ov.item)) applyRequirementOverride(plan, ov);
    else applyPathOverride(plan, ov, state);
  }
  return finalizePlan(plan, port);
}

// A `-> move <t>` override on a file path is refused when that file's Move entry to <t> breaks <t>'s rules.
// Each override is checked against the kept overrides before it; a refused one is left out of the returned list.
function resolveOverrides(parsed, port) {
  const kept = [];
  const refused = [];
  for (const ov of parsed.overrides) {
    const isFileMove = ov.action === 'move' && !/^R\d+$/.test(ov.item);
    if (!isFileMove) {
      kept.push(ov);
      continue;
    }
    const plan = applyOverrides(buildPlan(parsed, port), [...kept, ov], port);
    const entries = suitesForItem(plan, ov.item).filter((s) => s.action === 'move' && s.target === ov.target);
    const findings = entries.flatMap((e) => e.findings ?? []).filter((f) => !f.startsWith('via '));
    if (findings.length > 0) {
      refused.push(`${ov.item} breaks ${ov.target} rules: ${findings.join('; ')}`);
    } else {
      kept.push(ov);
    }
  }
  return { overrides: kept, refused };
}

// The dropped Oracle entries under one outgoing Oracle path, when there is no fold target.
function droppedUnder(plan, oraclePath, lockedPaths) {
  if (lockedPaths.has(oraclePath)) return [];
  const under = plan.suites.filter((s) => s.oraclePath === oraclePath);
  if (under.length === 0) return [];
  const hasLockedChild = plan.lockedOracles.some((l) => coversPath(oraclePath, l.path));
  const allDropped = under.every((s) => s.action === 'drop');
  if (allDropped && !hasLockedChild) return [oraclePath];
  return under.filter((s) => s.action === 'drop').map((s) => s.path);
}

function droppedOracleEntries(plan) {
  // A fold names each dropped file, so a lost test is never hidden behind its folder.
  if (plan.targets.length > 0) {
    return [...new Set(plan.suites.filter((s) => s.action === 'drop').map((s) => s.path))];
  }
  const lockedPaths = new Set(plan.lockedOracles.map((l) => l.path));
  return plan.outgoingOracles.flatMap((oraclePath) => droppedUnder(plan, oraclePath, lockedPaths));
}

// A section's rows, or the `- none` placeholder when it has none.
const orNone = (rows) => (rows.length > 0 ? rows : ['- none']);

function headerLine(plan) {
  if (plan.targets.length > 0) return `Retire ${plan.slug} into ${plan.targets.join(', ')}`;
  return `Retire ${plan.slug} (no resting target)`;
}

function moveRowsOf(plan) {
  const rows = [];
  for (const r of plan.requirements) {
    if (r.action === 'move') rows.push(`- ${r.id} - ${r.title} -> ${r.target}`);
  }
  for (const s of plan.suites) {
    if (s.action !== 'move') continue;
    const breaks = s.findings.length > 0 ? ` - breaks: ${s.findings.join('; ')}` : '';
    rows.push(`- ${s.path} -> ${s.target} ${s.destPath}${breaks}`);
  }
  return rows;
}

function keepDocRow(doc) {
  if (doc.newSlugs.length === 0) return `- ${doc.path}: tag removed`;
  return `- ${doc.path}: tag ${doc.oldSlugs.join(', ')} -> ${doc.newSlugs.join(', ')}`;
}

// The Product Map row: the targets, or removed when there is no target. The deleted flag stays on the plan for retire-apply and does not pick the text.
function productMapRow({ path, slug, targets }) {
  if (targets.length === 0) return `- ${path}: ${slug} removed`;
  return `- ${path}: ${slug} -> ${targets.join(', ')}`;
}

function keepRowsOf(plan) {
  const rows = [];
  for (const r of plan.requirements) {
    if (r.action === 'keep') rows.push(`- ${r.id} - ${r.title}`);
  }
  for (const s of plan.suites) {
    if (s.action === 'keep') rows.push(`- ${s.path}`);
  }
  for (const d of plan.keepDocs) rows.push(keepDocRow(d));
  if (plan.productMap) rows.push(productMapRow(plan.productMap));
  if (plan.slowTests) rows.push(`- ${plan.slowTests.path}: ${plan.slowTests.count} entries`);
  for (const l of plan.lockedOracles) rows.push(`- ${l.path}: locked by ${l.lockedBy}`);
  return rows;
}

function dropRowsOf(plan) {
  const rows = [
    `- .workflow/specs/${plan.slug}-spec.md`,
    `- .workflow/plans/${plan.slug}/ (${plan.planFileCount} ${plan.planFileCount === 1 ? 'file' : 'files'})`,
  ];
  for (const r of plan.requirements) {
    if (r.action === 'drop') rows.push(`- ${r.id} - ${r.title}`);
  }
  for (const p of droppedOracleEntries(plan)) rows.push(`- ${p}`);
  return rows;
}

function leftoverRow(ref) {
  return `- ${ref.path} (${ref.lines.length}): lines ${ref.lines.join(', ')} - ${ref.kind}`;
}

function formatPlan(plan) {
  const lines = [headerLine(plan), `Working Branch: ${plan.branch}`, ''];
  lines.push('Move:', ...orNone(moveRowsOf(plan)), '');
  lines.push('Keep:', ...orNone(keepRowsOf(plan)), '');
  lines.push('Drop:', ...dropRowsOf(plan), '');
  lines.push('Untested after fold:', ...orNone(plan.untested.map((r) => `- ${r.id} - ${r.title} -> ${r.target}`)), '');
  lines.push('Unfinished work:', ...orNone(plan.unfinishedWork.map((u) => `- ${u}`)), '');
  lines.push('Leftover references:', ...orNone(plan.leftoverReferences.map(leftoverRow)));

  return `${lines.join('\n')}\n`;
}

// The plan or its JSON, after the refusals that give exit code 3.
function planOutput(args, port) {
  const parsed = parseArgs(args);
  checkPreconditions(parsed, port);
  const { overrides, refused } = resolveOverrides(parsed, port);
  const plan = applyOverrides(buildPlan(parsed, port), overrides, port);
  const refusal = parsed.approve ? approvalRefusal(plan) : null;
  const lines = [...(refusal ? [refusal] : []), ...refused];
  const refusals = lines.length > 0 ? `${lines.join('\n')}\n` : '';
  const body = parsed.json ? `${JSON.stringify(plan, null, 2)}\n` : formatPlan(plan);
  return { code: lines.length > 0 ? 3 : 0, stdout: `${refusals}${body}`, stderr: '' };
}

// The exit code and the whole output of one run. An error that is neither a usage error nor a stop passes through.
export function planRetirement(args, port) {
  try {
    return planOutput(args, port);
  } catch (err) {
    if (err instanceof UsageError) return { code: err.code, stdout: '', stderr: `${err.message}\n` };
    if (err instanceof BranchStop) return { code: err.code, stdout: `${err.lines.join('\n')}\n`, stderr: '' };
    throw err;
  }
}
