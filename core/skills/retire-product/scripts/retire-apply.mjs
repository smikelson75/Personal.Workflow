// Applies an approved product retirement on workflow/retire-<slug> in one commit,
// rolls back completely on step or hook failure, and detects/switches on resume.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SLUG_RE } from '../../behavior-spec/scripts/placement.mjs';
import { BranchStop, folderLines } from '../../pull-work/scripts/branch-core.mjs';
import { changedPaths, checkHead, git } from '../../pull-work/scripts/branch.mjs';
import { foldPath } from '../../pull-work/scripts/gate-core.mjs';
import { TAG_RE } from '../../pull-work/scripts/tracked-docs-core.mjs';
import { namesProduct, oracleRefPattern, UsageError } from './blast-radius-core.mjs';
import { applyOverrides, buildPlan, checkPreconditions } from './blast-radius-plan-core.mjs';
import { retirementPort } from './blast-radius-port.mjs';
import { readMap } from '../../work-planner/scripts/product-map.mjs';
import { formatMap } from '../../work-planner/scripts/product-map-core.mjs';
import { readSlowTests } from '../../work-planner/scripts/slow-tests.mjs';
import { formatList } from '../../work-planner/scripts/slow-tests-core.mjs';
import { approvalRefusal, movesForTarget } from './fold-rules.mjs';
import { withoutProduct } from './retire-map-core.mjs';
import { retiredEntries } from './retire-slow-core.mjs';
import { rewriteSuitePaths, SuitePathError } from './suite-paths.mjs';

const USAGE =
  'Usage: node retire-apply.mjs <apply <slug> [into <t1>[, <t2>...]] [--override "<expr>" ...] [--subject "<text>"] | resume <slug>>';

class RetireStepError extends Error {
  constructor(step, detail) {
    super(`retire-step-failed (${step}): ${detail}`);
    this.step = step;
    this.detail = detail;
    this.code = 3;
  }
}

class HookRejectedError extends Error {
  constructor(output) {
    super(`hook-rejected: ${output}`);
    this.output = output;
    this.code = 5;
  }
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parseOverrideExpr(expr, targets) {
  const m = /^\s*(.+?)\s*->\s*(drop|keep|move\s+(\S+))\s*$/is.exec(expr);
  if (!m) throw new UsageError(USAGE);
  const item = m[1].trim();
  if (!item) throw new UsageError(USAGE);
  const action = m[2].toLowerCase();
  if (action === 'drop' || action === 'keep') {
    return { item, action, target: null };
  }
  const target = m[3];
  if (!SLUG_RE.test(target) || !targets.includes(target)) {
    throw new UsageError(USAGE);
  }
  return { item, action: 'move', target };
}

// The value of `name <value>` or `name=<value>` at args[i], or null for another argument.
function optionValue(args, i, name) {
  if (args[i] === name) {
    if (i + 1 >= args.length) throw new UsageError(USAGE);
    return { value: args[i + 1], last: i + 1 };
  }
  if (args[i].startsWith(`${name}=`)) return { value: args[i].slice(name.length + 1), last: i };
  return null;
}

function readOptions(args) {
  const rawOverrides = [];
  let subject = null;
  const positionals = [];

  let i = 0;
  while (i < args.length) {
    const override = optionValue(args, i, '--override');
    const named = override ? null : optionValue(args, i, '--subject');
    if (override) {
      rawOverrides.push(override.value);
    } else if (named) {
      subject = named.value;
      if (!subject.trim()) throw new UsageError(USAGE);
    } else if (args[i].startsWith('-')) {
      throw new UsageError(USAGE);
    } else {
      positionals.push(args[i]);
    }
    i = ((override ?? named)?.last ?? i) + 1;
  }
  return { rawOverrides, subject, positionals };
}

// The targets of the `into <t1>[, <t2>...]` words that follow the slug.
function readTargets(words) {
  if (words.length === 0) return [];
  if (words[0] !== 'into' || words.length === 1) {
    throw new UsageError(USAGE);
  }
  const rawTargetStr = words.slice(1).join(' ');
  const parts = rawTargetStr.split(',').map((s) => s.trim());
  if (parts.some((p) => !SLUG_RE.test(p))) {
    throw new UsageError(USAGE);
  }
  return [...new Set(parts)];
}

function parseArgs(argv) {
  if (!Array.isArray(argv) || argv.length < 2) {
    throw new UsageError(USAGE);
  }
  const verb = argv[0];
  if (verb === 'resume') {
    if (argv.length !== 2 || !SLUG_RE.test(argv[1])) {
      throw new UsageError(USAGE);
    }
    return { verb: 'resume', slug: argv[1] };
  }
  if (verb !== 'apply') {
    throw new UsageError(USAGE);
  }

  const { rawOverrides, subject, positionals } = readOptions(argv.slice(1));
  if (positionals.length === 0) throw new UsageError(USAGE);
  const slug = positionals[0];
  if (!SLUG_RE.test(slug)) throw new UsageError(USAGE);
  const targets = readTargets(positionals.slice(1));

  const overrides = rawOverrides.map((expr) => parseOverrideExpr(expr, targets));
  return { verb: 'apply', slug, targets, overrides, subject };
}

function backticked(text) {
  return [...text.matchAll(/`([^`]+)`/g)].map((m) => m[1].replace(/\/+$/, ''));
}

function coversPath(parent, child) {
  return child === parent || child.startsWith(`${parent}/`);
}

function readOtherLocks(outgoingSlug) {
  const plansDir = '.workflow/plans';
  if (!existsSync(plansDir)) return [];
  const locks = [];
  for (const entry of readdirSync(plansDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name === outgoingSlug) continue;
    const planPath = `${plansDir}/${entry.name}/plan.md`;
    if (!existsSync(planPath)) continue;
    const text = readFileSync(planPath, 'utf8');
    const ref = text.match(/^- Tests locked:\s*`([0-9a-f]{7,40})`/m)?.[1];
    const oracle = backticked(text.match(/^- Oracle:[^\S\n]*([^\n]*)/m)?.[1] ?? '');
    if (!ref || oracle.length === 0) continue;
    locks.push({ slug: entry.name, ref, oracle });
  }
  return locks;
}

function isTrackedAt(ref, rel) {
  const res = git(['cat-file', '-e', `${ref}:${rel}`]);
  return res.status === 0;
}

function findLockingProduct(rel, locks) {
  for (const lock of locks) {
    if (lock.oracle.some((o) => coversPath(o, rel)) && isTrackedAt(lock.ref, rel)) {
      return lock;
    }
  }
  return null;
}

function splitSections(text) {
  const eol = /\r\n/.test(text) ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  const preamble = [];
  const sections = [];
  let current = null;
  for (const line of lines) {
    const m = /^##\s+(.+?)\s*$/.exec(line);
    if (m) {
      if (current) sections.push(current);
      current = { heading: m[1], lines: [] };
    } else if (current) {
      current.lines.push(line);
    } else {
      preamble.push(line);
    }
  }
  if (current) sections.push(current);
  return { eol, preamble, sections };
}

function joinSections({ eol, preamble, sections }) {
  const out = [...preamble];
  for (const sec of sections) {
    if (out.length > 0 && out[out.length - 1] !== '') out.push('');
    out.push(`## ${sec.heading}`);
    const body = [...sec.lines];
    while (body.length > 0 && body[body.length - 1] === '') body.pop();
    out.push(...body);
  }
  return `${out.join(eol)}${eol}`;
}

function parseReqBlocks(lines) {
  const intro = [];
  const blocks = [];
  let current = null;
  for (const line of lines) {
    const m = /^### R(\d+)\s*-/.exec(line);
    if (m) {
      if (current) blocks.push(current);
      current = { num: Number(m[1]), id: `R${m[1]}`, lines: [line] };
    } else if (current) {
      current.lines.push(line);
    } else {
      intro.push(line);
    }
  }
  if (current) blocks.push(current);
  for (const b of blocks) {
    while (b.lines.length > 0 && b.lines[b.lines.length - 1] === '') b.lines.pop();
  }
  return { intro, blocks };
}

const getSection = (doc, name) => doc.sections.find((s) => s.heading === name);

function ensureSection(doc, name) {
  let sec = getSection(doc, name);
  if (!sec) {
    sec = { heading: name, lines: [] };
    doc.sections.push(sec);
  }
  return sec;
}

function trimTrailingBlanks(lines) {
  while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
}

function appendMissing(lines, additions, existing) {
  for (const line of additions) {
    if (!existing.has(line)) {
      lines.push(line);
      existing.add(line);
    }
  }
}

// Merge ## Sources context-*.md bullets
function mergeSources(outDoc, tgtDoc) {
  const outSources = getSection(outDoc, 'Sources');
  if (!outSources) return;
  const bullets = [];
  for (const line of outSources.lines) {
    const m = /^- (context-[^\s]+\.md)\s*$/.exec(line.trim());
    if (m) bullets.push(`- ${m[1]}`);
  }
  if (bullets.length === 0) return;
  const tgtSources = ensureSection(tgtDoc, 'Sources');
  const existing = new Set(tgtSources.lines.map((l) => l.trim()));
  trimTrailingBlanks(tgtSources.lines);
  appendMissing(tgtSources.lines, bullets, existing);
}

// Insert moved ### R<n> blocks in ascending numeric order
function moveRequirements(outDoc, tgtDoc, movedSet) {
  const outReqs = getSection(outDoc, 'Requirements');
  if (!outReqs || movedSet.size === 0) return;
  const toMove = parseReqBlocks(outReqs.lines).blocks.filter((b) => movedSet.has(b.id));
  if (toMove.length === 0) return;
  const tgtReqs = ensureSection(tgtDoc, 'Requirements');
  const { intro, blocks: tgtBlocks } = parseReqBlocks(tgtReqs.lines);
  const existingIds = new Set(tgtBlocks.map((b) => b.id));
  for (const b of toMove) {
    if (!existingIds.has(b.id)) {
      tgtBlocks.push(b);
      existingIds.add(b.id);
    }
  }
  tgtBlocks.sort((a, b) => a.num - b.num);
  const rebuilt = [...intro];
  for (const block of tgtBlocks) {
    if (rebuilt.length > 0 && rebuilt[rebuilt.length - 1] !== '') rebuilt.push('');
    rebuilt.push(...block.lines);
  }
  tgtReqs.lines = rebuilt;
}

function citesOnly(line, movedSet) {
  if (!/^- /.test(line)) return false;
  const cited = [...new Set([...line.matchAll(/\bR\d+\b/g)].map((m) => m[0]))];
  return cited.length > 0 && cited.every((id) => movedSet.has(id));
}

// Move cited bullets from Quality Thresholds, External Constraints, Left To Planning, Assumptions
function moveCitedBullets(outDoc, tgtDoc, movedSet) {
  const bulletSections = ['Quality Thresholds', 'External Constraints', 'Left To Planning', 'Assumptions'];
  for (const name of bulletSections) {
    const outSec = getSection(outDoc, name);
    if (!outSec) continue;
    const toMove = outSec.lines.filter((line) => citesOnly(line, movedSet));
    if (toMove.length === 0) continue;
    const tgtSec = ensureSection(tgtDoc, name);
    trimTrailingBlanks(tgtSec.lines);
    appendMissing(tgtSec.lines, toMove, new Set(tgtSec.lines));
  }
}

function mergeSpecIntoTarget(outgoingText, targetText, movedReqIds) {
  const movedSet = new Set(movedReqIds);
  const outDoc = splitSections(outgoingText);
  const tgtDoc = splitSections(targetText);

  mergeSources(outDoc, tgtDoc);
  moveRequirements(outDoc, tgtDoc, movedSet);
  moveCitedBullets(outDoc, tgtDoc, movedSet);

  return joinSections(tgtDoc);
}

// The folders of moved suites that no current Oracle entry covers.
function missingOracleDirs(movedDestPaths, currentOracles) {
  const additions = [];
  for (const dest of movedDestPaths) {
    if (currentOracles.some((o) => coversPath(o, dest))) continue;
    const dir = posix.dirname(dest);
    if (!additions.includes(dir) && !currentOracles.includes(dir)) {
      additions.push(dir);
    }
  }
  return additions;
}

function updateTargetPlanOracle(target, movedDestPaths) {
  if (movedDestPaths.length === 0) return;
  const planPath = `.workflow/plans/${target}/plan.md`;
  if (!existsSync(planPath)) return;
  const text = readFileSync(planPath, 'utf8');
  const eol = /\r\n/.test(text) ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);

  const oracleIdx = lines.findIndex((l) => /^- Oracle:/.test(l));
  const currentOracles = oracleIdx >= 0 ? backticked(lines[oracleIdx]) : [];
  const additions = missingOracleDirs(movedDestPaths, currentOracles);
  if (additions.length === 0) return;

  const formatted = additions.map((a) => `\`${a}\``).join(', ');
  if (oracleIdx >= 0) {
    lines[oracleIdx] = `${lines[oracleIdx].replace(/\s+$/, '')}, ${formatted}`;
  } else {
    const insertAt = lines.findIndex((l) => /^- Next:/.test(l));
    lines.splice(insertAt >= 0 ? insertAt + 1 : 2, 0, `- Oracle: ${formatted}`);
  }
  writeFileSync(planPath, lines.join(eol));
}

function updateKeepDoc(doc) {
  const text = readFileSync(doc.path, 'utf8');
  const eol = /\r\n/.test(text) ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  const nextLines = [];
  for (const line of lines) {
    if (TAG_RE.test(line.trim())) {
      if (doc.newSlugs.length > 0) {
        nextLines.push(`<!-- tracked-doc: ${doc.newSlugs.join(', ')} -->`);
      }
      // When empty, omit the tag line completely.
    } else {
      nextLines.push(line);
    }
  }
  // Collapse trailing extra blank line if removing the tag line left one at EOF
  while (
    doc.newSlugs.length === 0 &&
    nextLines.length >= 2 &&
    nextLines[nextLines.length - 1] === '' &&
    nextLines[nextLines.length - 2] === ''
  ) {
    nextLines.pop();
  }
  writeFileSync(doc.path, nextLines.join(eol));
}

function sweepFile(filePath, { slug, targets, outgoingOracles }) {
  const text = readFileSync(filePath, 'utf8');
  const eol = /\r\n/.test(text) ? '\r\n' : '\n';

  if (targets.length === 0) {
    const lines = text.split(/\r?\n/);
    const kept = lines.filter((line) => !namesProduct(line, slug));
    writeFileSync(filePath, kept.join(eol));
    return;
  }

  // Only lines that name the Product are rewritten; an Oracle-only line is a report row.
  const primary = targets[0];
  const rewrite = (line) => {
    if (!namesProduct(line, slug)) return line;
    let updated = line;
    updated = updated.replaceAll(`${slug}-spec.md`, `${primary}-spec.md`);
    updated = updated.replaceAll(`.workflow/plans/${slug}`, `.workflow/plans/${primary}`);
    for (const op of outgoingOracles) {
      if (op) updated = updated.replace(oracleRefPattern(op), `tests/${primary}`);
    }
    return updated.replace(new RegExp(`\\b${escapeRegExp(slug)}\\b`, 'g'), primary);
  };
  writeFileSync(filePath, text.split(/\r?\n/).map(rewrite).join(eol));
}

function updateReconciledTree(target, treeSha) {
  const planPath = `.workflow/plans/${target}/plan.md`;
  if (!existsSync(planPath)) return;
  const text = readFileSync(planPath, 'utf8');
  const eol = /\r\n/.test(text) ? '\r\n' : '\n';
  if (/^- Reconciled:\s*`[0-9a-f]{7,40}`/m.test(text)) {
    const next = text.replace(/^- Reconciled:\s*`[0-9a-f]{7,40}`/m, `- Reconciled: \`${treeSha}\``);
    writeFileSync(planPath, next);
  } else {
    const lines = text.split(/\r?\n/);
    const idx = lines.findIndex((l) => /^- (?:Tests locked|Oracle|Next):/.test(l));
    lines.splice(idx >= 0 ? idx + 1 : 2, 0, `- Reconciled: \`${treeSha}\``);
    writeFileSync(planPath, lines.join(eol));
  }
}

function writeMovedSuite(suite, { moves, dropped, tracked, oracles }) {
  if (!/\.[cm]?js$/.test(suite.path)) {
    writeFileSync(suite.destPath, readFileSync(suite.path));
    return;
  }
  try {
    const text = readFileSync(suite.path, 'utf8');
    const paths = { fromPath: suite.path, toPath: suite.destPath, moves, dropped, tracked, oracles };
    writeFileSync(suite.destPath, rewriteSuitePaths(text, paths));
  } catch (e) {
    if (!(e instanceof SuitePathError)) throw e;
    const reason = dropped.has(e.target) ? 'is dropped' : 'is a moved folder';
    throw new RetireStepError(
      'move-suite-paths',
      `cannot rewrite ${e.literal} in ${suite.path} line ${e.line}: ${e.target} ${reason}`,
    );
  }
}

function rollback(branchName) {
  git(['reset', '--hard', 'HEAD']);
  git(['clean', '-fd']);
  git(['switch', 'main']);
  git(['branch', '-D', branchName]);
}

function assertUnlocked(step, path, locks, label = path) {
  const locker = findLockingProduct(path, locks);
  if (locker) {
    throw new RetireStepError(step, `${label} is locked by ${locker.slug} (${locker.ref})`);
  }
}

// 1. Move R# sections and cited bullets into target specs
function moveRules(plan, { slug, targets }) {
  const outgoingSpecPath = `.workflow/specs/${slug}-spec.md`;
  const outgoingSpecText = existsSync(outgoingSpecPath) ? readFileSync(outgoingSpecPath, 'utf8') : '';

  for (const target of targets) {
    const movedIds = plan.requirements.filter((r) => r.action === 'move' && r.target === target).map((r) => r.id);
    if (movedIds.length === 0) continue;
    const targetSpecPath = `.workflow/specs/${target}-spec.md`;
    const targetSpecText = readFileSync(targetSpecPath, 'utf8');
    const merged = mergeSpecIntoTarget(outgoingSpecText, targetSpecText, movedIds);
    writeFileSync(targetSpecPath, merged);
  }
}

// What the suite rewrite needs to know about the tree before any suite moves.
function readSuitePaths(plan, slug, movedSources) {
  const lsFiles = git(['ls-files', '-z']);
  if (lsFiles.status !== 0) {
    throw new RetireStepError('move-suite-paths', lsFiles.stderr.trim());
  }
  const trackedPaths = lsFiles.stdout.split('\0').filter(Boolean);
  const outgoingPlanPrefix = `.workflow/plans/${slug}/`;
  const droppedPaths = [
    ...plan.suites.filter((s) => s.action === 'drop').map((s) => s.path),
    `.workflow/specs/${slug}-spec.md`,
    `.workflow/plans/${slug}`,
    ...trackedPaths.filter((p) => p.startsWith(outgoingPlanPrefix)),
  ];
  return {
    dropped: new Set(droppedPaths.filter((p) => !movedSources.has(p))),
    tracked: new Set(trackedPaths),
    oracles: plan.outgoingOracles,
  };
}

function moveSuite(suite, locks, paths) {
  if (existsSync(suite.destPath)) {
    throw new RetireStepError('move-suite', `destination already exists: ${suite.destPath}`);
  }
  assertUnlocked('move-suite', suite.destPath, locks, `destination ${suite.destPath}`);
  mkdirSync(dirname(suite.destPath), { recursive: true });
  writeMovedSuite(suite, paths);
}

// 2. Move or drop suites (with lock + existence checks); returns the moved paths per target
function moveSuites(plan, { slug, targets, locks }) {
  const movedByTarget = new Map(targets.map((t) => [t, []]));
  const movedSources = new Set(plan.suites.filter((s) => s.action === 'move').map((s) => s.path));
  const suitePaths = readSuitePaths(plan, slug, movedSources);
  for (const suite of plan.suites) {
    if (suite.action === 'move') {
      moveSuite(suite, locks, { ...suitePaths, moves: movesForTarget(plan.suites, suite.target) });
      movedByTarget.get(suite.target)?.push(suite.destPath);
    } else if (suite.action === 'drop' && existsSync(suite.path)) {
      rmSync(suite.path);
    }
  }
  // A source goes only after every copy of it, one per target, has been written.
  for (const path of movedSources) rmSync(path);
  return movedByTarget;
}

// 3. Update target plan Oracle lines for moved suites
function updateOracles(targets, movedByTarget) {
  for (const target of targets) {
    updateTargetPlanOracle(target, movedByTarget.get(target) ?? []);
  }
}

// 4. Delete outgoing spec and plan directory
function dropOutgoing(slug) {
  const outgoingSpecPath = `.workflow/specs/${slug}-spec.md`;
  if (existsSync(outgoingSpecPath)) rmSync(outgoingSpecPath);
  const outgoingPlanDir = `.workflow/plans/${slug}`;
  if (existsSync(outgoingPlanDir)) rmSync(outgoingPlanDir, { recursive: true, force: true });
}

// 5. Rewrite Keep docs
function rewriteKeepDocs(plan, locks) {
  for (const doc of plan.keepDocs) {
    assertUnlocked('keep-doc', doc.path, locks);
    updateKeepDoc(doc);
  }
}

// 5b. Rewrite the Product Map: the outgoing Product's paths go to the targets, or the file goes when one Product remains
// `read` is the map as it stood before the retirement began, so the outgoing spec is already gone from the tree.
function rewriteProductMap(plan, read) {
  const row = plan.productMap;
  if (!row) return;
  try {
    if (row.deleted) {
      if (existsSync(row.path)) rmSync(row.path);
      return;
    }
    const next = withoutProduct(read.map, row.slug, row.targets, read.ignoreCase);
    writeFileSync(row.path, formatMap(next));
  } catch (err) {
    throw new RetireStepError('product-map', err.message);
  }
}

// The new path of each moved file, and which paths leave with the outgoing Product.
function retiredPaths(plan, { oracles, ignoreCase }) {
  const fold = (path) => foldPath(path.replace(/\/+$/, ''), ignoreCase);
  const inside = (path, entries) => entries.some((entry) => coversPath(fold(entry), fold(path)));
  const others = oracles.filter((p) => p.slug !== plan.slug).flatMap((p) => p.paths);
  const moved = new Map();
  for (const suite of plan.suites) {
    // A support file with several targets has one Move row for each; the first one names it.
    if (suite.action === 'move' && !moved.has(fold(suite.path))) moved.set(fold(suite.path), suite.destPath);
  }
  return {
    isOutgoing: (path) => inside(path, plan.outgoingOracles) && !inside(path, others),
    newPathOf: (path) => moved.get(fold(path)) ?? null,
  };
}

// 5c. Rewrite the Slow Test List: moved suites get their new paths, the other outgoing entries go
// `read` is the list as it stood before the retirement began, when the outgoing Plan was still in the tree.
function rewriteSlowTests(plan, read) {
  if (!plan.slowTests) return;
  try {
    const entries = retiredEntries(read.entries, retiredPaths(plan, read));
    writeFileSync(plan.slowTests.path, formatList(entries));
  } catch (err) {
    throw new RetireStepError('slow-tests', err.message);
  }
}

// 6. Sweep leftover references (and collect report refs)
function sweepReferences(plan, { slug, targets, locks }) {
  const reportRefs = [];
  for (const ref of plan.leftoverReferences) {
    if (ref.kind === 'report') {
      reportRefs.push(ref);
      continue;
    }
    assertUnlocked('sweep', ref.path, locks);
    if (existsSync(ref.path)) {
      sweepFile(ref.path, { slug, targets, outgoingOracles: plan.outgoingOracles });
    }
  }
  return reportRefs;
}

function reconcileTargets(changedTargets) {
  const treeRes = git(['write-tree']);
  if (treeRes.status !== 0) {
    throw new RetireStepError('reconcile-tree', treeRes.stderr.trim());
  }
  const treeSha = treeRes.stdout.trim();
  for (const target of changedTargets) {
    updateReconciledTree(target, treeSha);
    const addPlan = git(['add', '--', `.workflow/plans/${target}/plan.md`]);
    if (addPlan.status !== 0) {
      throw new RetireStepError('reconcile-stage', addPlan.stderr.trim());
    }
  }
}

// 7. Stage edits, update Reconciled: via git write-tree for targets whose spec changed, and commit once
function commitRetirement(targets, commitSubject) {
  const addAll = git(['add', '-A']);
  if (addAll.status !== 0) {
    throw new RetireStepError('stage', addAll.stderr.trim());
  }

  const changedTargets = targets.filter((t) => {
    const diff = git(['diff', '--cached', '--name-only', '--', `.workflow/specs/${t}-spec.md`]);
    return diff.status === 0 && diff.stdout.trim() !== '';
  });
  if (changedTargets.length > 0) reconcileTargets(changedTargets);

  const commitRes = git(['commit', '-m', commitSubject]);
  if (commitRes.status !== 0) {
    const combined = [commitRes.stdout, commitRes.stderr].filter((s) => s && s.trim() !== '').join('\n');
    throw new HookRejectedError(combined.trim());
  }
}

function applyRetirement({ slug, targets = [], overrides = [], subject = null }) {
  const { branch } = checkPreconditions({ slug, targets }, retirementPort());
  if (branch !== 'main') {
    throw new BranchStop([`not-on-main: On branch '${branch}'; apply requires 'main'.`]);
  }

  const retireBranch = `workflow/retire-${slug}`;
  if (git(['show-ref', '--verify', '--quiet', `refs/heads/${retireBranch}`]).status === 0) {
    throw new BranchStop([`branch-exists: Branch '${retireBranch}' already exists. Run resume ${slug} instead.`]);
  }

  const plan = applyOverrides(buildPlan({ slug, targets }, retirementPort()), overrides, retirementPort());
  const refusal = approvalRefusal(plan);
  if (refusal) throw new BranchStop([refusal]);
  const commitSubject =
    subject ??
    (targets.length === 0 ? `refactor: retire ${slug}` : `refactor: fold ${slug} into ${targets.join(', ')}`);

  const locks = readOtherLocks(slug);
  const productMapRead = plan.productMap ? readMap() : null;
  const slowTestsRead = plan.slowTests ? readSlowTests() : null;

  const sw = git(['switch', '-c', retireBranch, 'main']);
  if (sw.status !== 0) {
    throw new BranchStop([`branch-create-failed: ${sw.stderr.trim()}`]);
  }

  try {
    moveRules(plan, { slug, targets });
    const movedByTarget = moveSuites(plan, { slug, targets, locks });
    updateOracles(targets, movedByTarget);
    dropOutgoing(slug);
    rewriteKeepDocs(plan, locks);
    rewriteProductMap(plan, productMapRead);
    rewriteSlowTests(plan, slowTestsRead);
    const reportRefs = sweepReferences(plan, { slug, targets, locks });
    commitRetirement(targets, commitSubject);
    return { branch: retireBranch, subject: commitSubject, reportRefs };
  } catch (err) {
    rollback(retireBranch);
    throw err;
  }
}

function parseTargetsFromSubject(slug, subject) {
  const m = new RegExp(`^refactor: fold ${escapeRegExp(slug)} into (.+)$`).exec(subject);
  if (!m) return [];
  return m[1]
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function resumeRetirement(slug) {
  const branch = checkHead('retire-product', slug);
  const retireBranch = `workflow/retire-${slug}`;
  if (branch !== 'main' && branch !== retireBranch) {
    throw new BranchStop([`not-on-main: On branch '${branch}'; resume requires 'main' or '${retireBranch}'.`]);
  }

  const hasBranch = git(['show-ref', '--verify', '--quiet', `refs/heads/${retireBranch}`]).status === 0;
  if (!hasBranch) {
    return { resumed: false, switched: false };
  }

  let switched = false;
  if (branch === 'main') {
    const changed = changedPaths();
    if (changed.length > 0) {
      throw new BranchStop([
        `dirty-tree: Uncommitted changes stop /retire-product from switching to ${retireBranch}:`,
        ...folderLines(changed),
        'Commit or stash changes, then rerun /retire-product.',
      ]);
    }
    const sw = git(['switch', retireBranch]);
    if (sw.status !== 0) {
      throw new BranchStop([`switch-failed: ${sw.stderr.trim()}`]);
    }
    switched = true;
  }

  const logRes = git(['log', '--no-show-signature', '--reverse', '--format=%s', 'main..HEAD']);
  const subject = logRes.status === 0 ? (logRes.stdout.split(/\r?\n/).find((l) => l.trim() !== '') ?? '') : '';
  const targets = parseTargetsFromSubject(slug, subject);

  return {
    resumed: true,
    switched,
    payload: {
      resumed: true,
      branch: retireBranch,
      slug,
      targets,
      subject,
    },
  };
}

function printApplied(res) {
  const out = [`Applied on ${res.branch}: ${res.subject}`];
  if (res.reportRefs.length > 0) {
    out.push('Report references (unchanged):');
    for (const r of res.reportRefs) {
      out.push(`- ${r.path}: lines ${r.lines.join(', ')}`);
    }
  }
  process.stdout.write(`${out.join('\n')}\n`);
}

function printResumed(res) {
  if (!res.resumed) {
    process.stdout.write(`${JSON.stringify({ resumed: false })}\n`);
    return;
  }
  if (res.switched) {
    process.stderr.write(`Switched to Working Branch ${res.payload.branch}.\n`);
  }
  process.stdout.write(`${JSON.stringify(res.payload)}\n`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const parsed = parseArgs(process.argv.slice(2));
    if (parsed.verb === 'apply') {
      printApplied(applyRetirement(parsed));
    } else {
      printResumed(resumeRetirement(parsed.slug));
    }
  } catch (err) {
    if (err instanceof UsageError) {
      process.stderr.write(`${err.message}\n`);
      process.exitCode = err.code;
    } else if (err instanceof BranchStop) {
      process.stdout.write(`${err.lines.join('\n')}\n`);
      process.exitCode = err.code;
    } else if (err instanceof RetireStepError || err instanceof HookRejectedError) {
      process.stdout.write(`${err.message}\n`);
      process.exitCode = err.code;
    } else {
      process.stderr.write(`${err.message}\n`);
      process.exitCode = 1;
    }
  }
}
