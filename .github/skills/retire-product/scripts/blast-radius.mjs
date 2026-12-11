// Read-only blast-radius planner for /retire-product: validates preconditions, sorts R#s/suites/docs, and scans leftover references.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { listExistingSpecs, SLUG_RE } from '../../behavior-spec/scripts/placement.mjs';
import { BranchStop, candidates, changedPaths, checkHead, folderLines, git } from '../../pull-work/scripts/branch.mjs';
import { findTagged, TAG_RE } from '../../pull-work/scripts/tracked-docs.mjs';
import {
  addFindings,
  approvalRefusal,
  fileKind,
  sortSuite,
  sortSupportFiles,
  uniqueDests,
  untestedAfterFold,
} from './fold-rules.mjs';
import { listReferences } from './suite-paths.mjs';

export const USAGE = 'Usage: /retire-product <slug> [into <target>[, <target>...]]';

export class UsageError extends Error {
  constructor(message = USAGE) {
    super(message);
    this.code = 2;
  }
}

const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// What finalizePlan needs beyond the plan itself, kept off the plan so it stays out of --json.
const planState = new WeakMap();

function readIfExists(path) {
  return existsSync(path) ? readFileSync(path, 'utf8') : null;
}

function backticked(text) {
  return [...text.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
}

function normalizeOraclePath(p) {
  return p.replace(/\/+$/, '');
}

function coversPath(parent, child) {
  return child === parent || child.startsWith(`${parent}/`);
}

// Matches an Oracle path only as a whole repo-root path: for Oracle `tests/x`, `tests/x/a.mjs` matches,
// `.github/tools/y/tests/x` and `tests/x-old` do not.
export function oracleRefPattern(oraclePath) {
  const escaped = normalizeOraclePath(oraclePath).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![\\w.\\-/\\\\])${escaped}(?![\\w\\-]|\\.\\w)`, 'g');
}

// True when a line names the outgoing Product itself: its slug, spec, or plan folder.
// Only such lines are swept; a line that matches only an Oracle path may be a generic
// convention (PLAN-FORMAT's default Oracle path) and is reported instead.
export function namesProduct(line, slug) {
  return [slug, `${slug}-spec.md`, `.workflow/plans/${slug}`].filter(Boolean).some((n) => line.includes(n));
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

function parseOverrideExpr(expr, targets) {
  const m = /^\s*(.+?)\s*->\s*(drop|keep|move\s+(\S+))\s*$/i.exec(expr);
  if (!m) throw new UsageError();
  const item = m[1].trim();
  if (!item) throw new UsageError();
  const action = m[2].toLowerCase();
  if (action === 'drop' || action === 'keep') {
    return { item, action, target: null };
  }
  const target = m[3];
  if (!SLUG_RE.test(target) || !targets.includes(target)) {
    throw new UsageError();
  }
  return { item, action: 'move', target };
}

export function parseArgs(argv) {
  if (!Array.isArray(argv) || argv.length < 2 || argv[0] !== 'plan') {
    throw new UsageError();
  }

  let json = false;
  let approve = false;
  const rawOverrides = [];
  const positionals = [];

  for (let i = 1; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--json') {
      json = true;
    } else if (arg === '--approve') {
      approve = true;
    } else if (arg === '--override') {
      if (i + 1 >= argv.length) throw new UsageError();
      rawOverrides.push(argv[++i]);
    } else if (arg.startsWith('--override=')) {
      rawOverrides.push(arg.slice('--override='.length));
    } else if (arg.startsWith('-')) {
      throw new UsageError();
    } else {
      positionals.push(arg);
    }
  }

  if (positionals.length === 0) throw new UsageError();
  const slug = positionals[0];
  if (!SLUG_RE.test(slug)) throw new UsageError();

  let targets = [];
  if (positionals.length > 1) {
    if (positionals[1] !== 'into' || positionals.length === 2) {
      throw new UsageError();
    }
    const rawTargetStr = positionals.slice(2).join(' ');
    const parts = rawTargetStr.split(',').map((s) => s.trim());
    if (parts.some((p) => !SLUG_RE.test(p))) {
      throw new UsageError();
    }
    targets = [...new Set(parts)];
  }

  const overrides = rawOverrides.map((expr) => parseOverrideExpr(expr, targets));
  return { slug, targets, overrides, json, approve };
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

export function checkPreconditions({ slug, targets }) {
  let branch;
  try {
    branch = checkHead('retire-product', slug);
  } catch (err) {
    if (err instanceof BranchStop) {
      const first = err.lines[0] ?? '';
      let code = 'branch-stop';
      if (first.startsWith('Detached HEAD')) code = 'detached-head';
      else if (first.startsWith("Branch 'main' not found")) code = 'missing-main';
      else if (first.startsWith('Merge in progress')) code = 'merge-in-progress';
      throw new BranchStop([`${code}: ${first}`, ...err.lines.slice(1)]);
    }
    throw err;
  }

  if (branch !== 'main' && branch !== `workflow/retire-${slug}`) {
    throw new BranchStop([
      `not-on-main: On branch '${branch}'; /retire-product requires 'main' (or 'workflow/retire-${slug}').`,
    ]);
  }

  const changed = changedPaths();
  if (changed.length > 0) {
    throw new BranchStop([
      'dirty-tree: Uncommitted changes stop /retire-product:',
      ...folderLines(changed),
      'Commit or stash changes, then rerun /retire-product.',
    ]);
  }

  if (targets.includes(slug)) {
    throw new BranchStop([`self-target: Outgoing Product '${slug}' cannot also be a resting target.`]);
  }

  const existing = listExistingSpecs();
  const existingLabel = existing.length > 0 ? existing.join(', ') : '(none)';
  for (const s of [slug, ...targets]) {
    if (!existing.includes(s)) {
      throw new BranchStop([`unknown-product: Unknown Product '${s}'. Existing Products: ${existingLabel}.`]);
    }
  }

  const reconcileScript = fileURLToPath(new URL('../../pull-work/scripts/reconcile-check.mjs', import.meta.url));
  for (const target of targets) {
    const planText = readIfExists(`.workflow/plans/${target}/plan.md`);
    const active = parsePlanPhases(planText).find((r) => /^(?:in progress|gating)$/i.test(r.status));
    if (active) {
      const nextLine = readNextLine(planText) ?? 'Next: (none)';
      throw new BranchStop([
        `target-mid-phase: Target '${target}' has Phase ${active.id} (${active.status}) — ${nextLine}.`,
      ]);
    }

    const rec = spawnSync(process.execPath, [reconcileScript, 'status', target], { encoding: 'utf8' });
    if (rec.status !== 0 || rec.stdout.trim() !== 'unchanged') {
      throw new BranchStop([
        `target-unreconciled: Target '${target}' has spec changes since Reconciled. Run /work-planner ${target} first.`,
      ]);
    }
  }

  return { branch, existing };
}

function parseRequirements(specText) {
  if (!specText) return [];
  const lines = specText.split(/\r?\n/);
  const reqs = [];
  let current = null;
  for (const line of lines) {
    const m = /^### (R\d+)\s*-\s*(.+?)\s*$/.exec(line);
    if (m) {
      if (current) reqs.push(current);
      current = { id: m[1], title: m[2], bodyLines: [] };
      continue;
    }
    if (/^## /.test(line)) {
      if (current) {
        reqs.push(current);
        current = null;
      }
      continue;
    }
    if (current) current.bodyLines.push(line);
  }
  if (current) reqs.push(current);
  return reqs.map((r) => {
    const body = r.bodyLines.join('\n');
    const tokens = [...new Set(backticked(body))];
    return { id: r.id, title: r.title, body, tokens };
  });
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

function classifyRequirements(slug, targets) {
  const outgoingText = readIfExists(`.workflow/specs/${slug}-spec.md`) ?? '';
  const reqs = parseRequirements(outgoingText);
  const targetTokens = new Map(
    targets.map((t) => [t, new Set(backticked(readIfExists(`.workflow/specs/${t}-spec.md`) ?? ''))]),
  );

  return reqs.map((req) => {
    const hasHumanProse = req.tokens.some(isHumanFacingProse);
    const hasMachine = req.tokens.some(isMachineOrCommand) || /(?:^|\s)\/[a-z][a-z0-9-]*/i.test(req.body);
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

function readAllOracles() {
  const map = new Map();
  if (!existsSync('.workflow/plans')) return map;
  for (const entry of readdirSync('.workflow/plans', { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const planText = readIfExists(`.workflow/plans/${entry.name}/plan.md`);
    if (!planText) continue;
    const paths = [];
    for (const line of planText.split(/\r?\n/)) {
      if (!/^- Oracle:/.test(line)) continue;
      for (const p of backticked(line)) {
        const norm = normalizeOraclePath(p);
        if (norm) paths.push(norm);
      }
    }
    map.set(entry.name, [...new Set(paths)]);
  }
  return map;
}

function listTrackedFiles() {
  const res = git(['ls-files', '-z']);
  if (res.status !== 0) throw new Error(`git ls-files failed: ${res.stderr.trim()}`);
  return res.stdout.split('\0').filter((s) => s !== '');
}

function computeTargetTestDir(target, targetOracles, trackedFiles) {
  const base = targetOracles[0] ?? `tests/${target}`;
  const acceptanceDir = `${base}/acceptance`;
  const hasAcceptance = trackedFiles.some((f) => f.startsWith(`${acceptanceDir}/`));
  return hasAcceptance ? acceptanceDir : base;
}

function computeSuiteDest(target, slug, suitePath, targetTestDirs) {
  const dir = targetTestDirs.get(target) ?? `tests/${target}`;
  return `${dir}/${slug}-${posix.basename(suitePath)}`;
}

// Lists the outgoing Oracle files; finalizePlan decides where each one goes.
function classifyOraclesAndSuites(slug, allOracles, trackedFiles) {
  const outgoingOracles = allOracles.get(slug) ?? [];
  const otherOracles = [...allOracles.entries()]
    .filter(([p]) => p !== slug)
    .sort((a, b) => byText(a[0], b[0]));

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
        kind: fileKind(readIfExists(file) ?? ''),
        action: 'drop',
        target: null,
        destPath: null,
      });
    }
  }

  return { outgoingOracles, locked, suites };
}

function classifyTrackedDocs(slug, targets) {
  const docs = findTagged([slug]);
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

function collectUnfinishedWork(slug) {
  const items = [];
  const planText = readIfExists(`.workflow/plans/${slug}/plan.md`);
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
  const branches = candidates(slug).filter((b) => b !== `workflow/retire-${slug}`);
  if (branches.length > 0) {
    items.push(`Unlanded branches: ${branches.join(', ')}`);
  }
  return items;
}

function scanLeftoverReferences({ slug, outgoingOracles, suites, keepDocs, allOracles }) {
  const needles = [...new Set([slug, `${slug}-spec.md`, `.workflow/plans/${slug}`, ...outgoingOracles])].filter(Boolean);
  if (needles.length === 0) return [];

  const grepArgs = ['grep', '-n', '-I', '-F'];
  for (const n of needles) grepArgs.push('-e', n);
  const res = git(grepArgs);
  if (res.status === 1) return [];
  if (res.status !== 0) throw new Error(`git grep failed: ${res.stderr.trim()}`);

  const keepDocPaths = new Set(keepDocs.map((d) => d.path));
  const excludedExact = new Set([
    `.workflow/specs/${slug}-spec.md`,
    ...suites.map((s) => s.path),
  ]);
  const otherOraclePaths = [...allOracles.entries()]
    .filter(([p]) => p !== slug)
    .flatMap(([, paths]) => paths);

  const byFile = new Map();
  for (const raw of res.stdout.split('\n')) {
    const row = raw.replace(/\r$/, '');
    if (!row) continue;
    const m = /^(.*?):(\d+):(.*)$/.exec(row);
    if (!m) continue;
    const [, filePath, lineStr, lineText] = m;
    const lineNum = Number(lineStr);

    if (filePath.startsWith('.workflow/sessions/')) continue;
    if (filePath.startsWith(`.workflow/plans/${slug}/`)) continue;
    if (excludedExact.has(filePath)) continue;
    if (keepDocPaths.has(filePath) && TAG_RE.test(lineText.trim())) continue;
    const named = namesProduct(lineText, slug);
    if (!named && !mentionsOracle(lineText, outgoingOracles)) continue;

    if (!byFile.has(filePath)) byFile.set(filePath, { sweep: new Set(), report: new Set() });
    byFile.get(filePath)[named ? 'sweep' : 'report'].add(lineNum);
  }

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

export function buildPlan({ slug, targets = [] }) {
  const allOracles = readAllOracles();
  const trackedFiles = listTrackedFiles();
  const targetTestDirs = new Map(
    targets.map((t) => [t, computeTargetTestDir(t, allOracles.get(t) ?? [], trackedFiles)]),
  );

  const requirements = classifyRequirements(slug, targets);
  const { outgoingOracles, locked, suites } = classifyOraclesAndSuites(slug, allOracles, trackedFiles);
  const keepDocs = classifyTrackedDocs(slug, targets);
  const unfinishedWork = collectUnfinishedWork(slug);
  const planFileCount = trackedFiles.filter((f) => f.startsWith(`.workflow/plans/${slug}/`)).length;
  const leftoverReferences = scanLeftoverReferences({
    slug,
    outgoingOracles,
    suites,
    keepDocs,
    allOracles,
  });

  const plan = {
    slug,
    targets,
    branch: `workflow/retire-${slug}`,
    planFileCount,
    outgoingOracles,
    requirements,
    suites,
    keepDocs,
    lockedOracles: locked,
    unfinishedWork,
    leftoverReferences,
    _targetTestDirs: Object.fromEntries(targetTestDirs),
  };
  planState.set(plan, { tracked: new Set(trackedFiles), overridden: new Set(), pinned: new Map() });
  return finalizePlan(plan, (path) => readIfExists(path) ?? '');
}

// Re-sorts every file from the current requirement actions and path overrides.
function finalizePlan(plan, readText) {
  const { tracked, overridden, pinned } = planState.get(plan);
  const targetTestDirs = new Map(Object.entries(plan._targetTestDirs));
  const withDest = (entry) => ({
    ...entry,
    destPath: entry.action === 'move' ? computeSuiteDest(entry.target, plan.slug, entry.path, targetTestDirs) : null,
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
  });
  plan.untested = untestedAfterFold({ requirements: plan.requirements, suites: plan.suites, readText });
  return plan;
}

export function applyOverrides(plan, overrides = []) {
  const targetTestDirs = new Map(Object.entries(plan._targetTestDirs));
  const { overridden, pinned } = planState.get(plan);

  for (const ov of overrides) {
    if (/^R\d+$/.test(ov.item)) {
      const req = plan.requirements.find((r) => r.id === ov.item);
      if (!req) throw new UsageError();
      req.action = ov.action;
      req.target = ov.action === 'move' ? ov.target : null;
    } else {
      const doc = plan.keepDocs.find((d) => d.path === ov.item);
      if (doc && ov.action === 'keep') {
        continue;
      }
      const matched = suitesForItem(plan, ov.item);
      if (matched.length === 0) throw new UsageError();
      const isFolder = matched.length > 1 || matched[0].path !== ov.item;
      for (const suite of matched) {
        if (suite.kind === 'support') {
          if (ov.action === 'keep') {
            // A kept folder leaves its support files to follow the suites that use them.
            if (isFolder) continue;
            throw new UsageError();
          }
          if (ov.action === 'drop') {
            pinned.set(suite.path, 'drop');
          } else {
            const extra = pinned.get(suite.path);
            pinned.set(suite.path, new Set([...(extra instanceof Set ? extra : []), ov.target]));
          }
          continue;
        }
        overridden.add(suite.path);
        suite.action = ov.action;
        suite.target = ov.action === 'move' ? ov.target : null;
        suite.destPath =
          ov.action === 'move' ? computeSuiteDest(ov.target, plan.slug, suite.path, targetTestDirs) : null;
      }
    }
  }
  return finalizePlan(plan, (path) => readIfExists(path) ?? '');
}

// A `-> move <t>` override on a file path is refused when that file's Move entry to <t> breaks <t>'s rules.
// Each override is checked against the kept overrides before it; a refused one is left out of the returned list.
export function resolveOverrides(parsed) {
  const kept = [];
  const refused = [];
  for (const ov of parsed.overrides) {
    const isFileMove = ov.action === 'move' && !/^R\d+$/.test(ov.item);
    if (!isFileMove) {
      kept.push(ov);
      continue;
    }
    const plan = applyOverrides(buildPlan(parsed), [...kept, ov]);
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

function droppedOracleEntries(plan) {
  // A fold names each dropped file, so a lost test is never hidden behind its folder.
  if (plan.targets.length > 0) {
    return [...new Set(plan.suites.filter((s) => s.action === 'drop').map((s) => s.path))];
  }
  const out = [];
  const lockedPaths = new Set(plan.lockedOracles.map((l) => l.path));
  for (const oraclePath of plan.outgoingOracles) {
    if (lockedPaths.has(oraclePath)) continue;
    const under = plan.suites.filter((s) => s.oraclePath === oraclePath);
    if (under.length === 0) continue;
    const hasLockedChild = plan.lockedOracles.some((l) => coversPath(oraclePath, l.path));
    const allDropped = under.every((s) => s.action === 'drop');
    if (allDropped && !hasLockedChild) {
      out.push(oraclePath);
    } else {
      for (const s of under) {
        if (s.action === 'drop') out.push(s.path);
      }
    }
  }
  return out;
}

export function formatPlan(plan) {
  const lines = [];
  if (plan.targets.length > 0) {
    lines.push(`Retire ${plan.slug} into ${plan.targets.join(', ')}`);
  } else {
    lines.push(`Retire ${plan.slug} (no resting target)`);
  }
  lines.push(`Working Branch: ${plan.branch}`);
  lines.push('');

  lines.push('Move:');
  const moveRows = [];
  for (const r of plan.requirements) {
    if (r.action === 'move') moveRows.push(`- ${r.id} - ${r.title} -> ${r.target}`);
  }
  for (const s of plan.suites) {
    if (s.action !== 'move') continue;
    const breaks = s.findings.length > 0 ? ` - breaks: ${s.findings.join('; ')}` : '';
    moveRows.push(`- ${s.path} -> ${s.target} ${s.destPath}${breaks}`);
  }
  lines.push(...(moveRows.length > 0 ? moveRows : ['- none']));
  lines.push('');

  lines.push('Keep:');
  const keepRows = [];
  for (const r of plan.requirements) {
    if (r.action === 'keep') keepRows.push(`- ${r.id} - ${r.title}`);
  }
  for (const s of plan.suites) {
    if (s.action === 'keep') keepRows.push(`- ${s.path}`);
  }
  for (const d of plan.keepDocs) {
    if (d.newSlugs.length === 0) {
      keepRows.push(`- ${d.path}: tag removed`);
    } else {
      keepRows.push(`- ${d.path}: tag ${d.oldSlugs.join(', ')} -> ${d.newSlugs.join(', ')}`);
    }
  }
  for (const l of plan.lockedOracles) {
    keepRows.push(`- ${l.path}: locked by ${l.lockedBy}`);
  }
  lines.push(...(keepRows.length > 0 ? keepRows : ['- none']));
  lines.push('');

  lines.push('Drop:');
  lines.push(`- .workflow/specs/${plan.slug}-spec.md`);
  lines.push(`- .workflow/plans/${plan.slug}/ (${plan.planFileCount} ${plan.planFileCount === 1 ? 'file' : 'files'})`);
  for (const r of plan.requirements) {
    if (r.action === 'drop') lines.push(`- ${r.id} - ${r.title}`);
  }
  for (const p of droppedOracleEntries(plan)) {
    lines.push(`- ${p}`);
  }
  lines.push('');

  lines.push('Untested after fold:');
  const untestedRows = plan.untested.map((r) => `- ${r.id} - ${r.title} -> ${r.target}`);
  lines.push(...(untestedRows.length > 0 ? untestedRows : ['- none']));
  lines.push('');

  lines.push('Unfinished work:');
  lines.push(...(plan.unfinishedWork.length > 0 ? plan.unfinishedWork.map((u) => `- ${u}`) : ['- none']));
  lines.push('');

  lines.push('Leftover references:');
  if (plan.leftoverReferences.length === 0) {
    lines.push('- none');
  } else {
    for (const ref of plan.leftoverReferences) {
      lines.push(`- ${ref.path} (${ref.lines.length}): lines ${ref.lines.join(', ')} - ${ref.kind}`);
    }
  }

  return `${lines.join('\n')}\n`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const parsed = parseArgs(process.argv.slice(2));
    checkPreconditions(parsed);
    const { overrides, refused } = resolveOverrides(parsed);
    const plan = applyOverrides(buildPlan(parsed), overrides);
    const refusal = parsed.approve ? approvalRefusal(plan) : null;
    const lines = [...(refusal ? [refusal] : []), ...refused];
    if (lines.length > 0) {
      process.stdout.write(`${lines.join('\n')}\n`);
      process.exitCode = 3;
    }
    if (parsed.json) {
      process.stdout.write(`${JSON.stringify(plan, null, 2)}\n`);
    } else {
      process.stdout.write(formatPlan(plan));
    }
  } catch (err) {
    if (err instanceof UsageError) {
      process.stderr.write(`${err.message}\n`);
      process.exitCode = err.code;
    } else if (err instanceof BranchStop) {
      process.stdout.write(`${err.lines.join('\n')}\n`);
      process.exitCode = err.code;
    } else {
      process.stderr.write(`${err.message}\n`);
      process.exitCode = 1;
    }
  }
}
