// Applies an approved product retirement on workflow/retire-<slug> in one commit,
// rolls back completely on step or hook failure, and detects/switches on resume.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SLUG_RE } from '../../behavior-spec/scripts/placement.mjs';
import { BranchStop, changedPaths, checkHead, folderLines, git } from '../../pull-work/scripts/branch.mjs';
import { TAG_RE } from '../../pull-work/scripts/tracked-docs.mjs';
import {
  applyOverrides,
  buildPlan,
  checkPreconditions,
  namesProduct,
  oracleRefPattern,
  UsageError,
} from './blast-radius.mjs';
import { approvalRefusal, movesForTarget } from './fold-rules.mjs';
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

export function parseArgs(argv) {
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

  const rawOverrides = [];
  let subject = null;
  const positionals = [];

  for (let i = 1; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--override') {
      if (i + 1 >= argv.length) throw new UsageError(USAGE);
      rawOverrides.push(argv[++i]);
    } else if (arg.startsWith('--override=')) {
      rawOverrides.push(arg.slice('--override='.length));
    } else if (arg === '--subject') {
      if (i + 1 >= argv.length) throw new UsageError(USAGE);
      subject = argv[++i];
      if (!subject.trim()) throw new UsageError(USAGE);
    } else if (arg.startsWith('--subject=')) {
      subject = arg.slice('--subject='.length);
      if (!subject.trim()) throw new UsageError(USAGE);
    } else if (arg.startsWith('-')) {
      throw new UsageError(USAGE);
    } else {
      positionals.push(arg);
    }
  }

  if (positionals.length === 0) throw new UsageError(USAGE);
  const slug = positionals[0];
  if (!SLUG_RE.test(slug)) throw new UsageError(USAGE);

  let targets = [];
  if (positionals.length > 1) {
    if (positionals[1] !== 'into' || positionals.length === 2) {
      throw new UsageError(USAGE);
    }
    const rawTargetStr = positionals.slice(2).join(' ');
    const parts = rawTargetStr.split(',').map((s) => s.trim());
    if (parts.some((p) => !SLUG_RE.test(p))) {
      throw new UsageError(USAGE);
    }
    targets = [...new Set(parts)];
  }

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

function mergeSpecIntoTarget(outgoingText, targetText, movedReqIds) {
  const movedSet = new Set(movedReqIds);
  const outDoc = splitSections(outgoingText);
  const tgtDoc = splitSections(targetText);

  const getSection = (doc, name) => doc.sections.find((s) => s.heading === name);
  const ensureSection = (doc, name) => {
    let sec = getSection(doc, name);
    if (!sec) {
      sec = { heading: name, lines: [] };
      doc.sections.push(sec);
    }
    return sec;
  };

  // 1. Merge ## Sources context-*.md bullets
  const outSources = getSection(outDoc, 'Sources');
  if (outSources) {
    const contexts = [];
    for (const line of outSources.lines) {
      const m = /^- (context-[^\s]+\.md)\s*$/.exec(line.trim());
      if (m) contexts.push(m[1]);
    }
    if (contexts.length > 0) {
      const tgtSources = ensureSection(tgtDoc, 'Sources');
      const existing = new Set(tgtSources.lines.map((l) => l.trim()));
      while (tgtSources.lines.length > 0 && tgtSources.lines[tgtSources.lines.length - 1] === '') {
        tgtSources.lines.pop();
      }
      for (const ctx of contexts) {
        const bullet = `- ${ctx}`;
        if (!existing.has(bullet)) {
          tgtSources.lines.push(bullet);
          existing.add(bullet);
        }
      }
    }
  }

  // 2. Insert moved ### R<n> blocks in ascending numeric order
  const outReqs = getSection(outDoc, 'Requirements');
  if (outReqs && movedSet.size > 0) {
    const { blocks: outBlocks } = parseReqBlocks(outReqs.lines);
    const toMove = outBlocks.filter((b) => movedSet.has(b.id));
    if (toMove.length > 0) {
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
      for (let i = 0; i < tgtBlocks.length; i++) {
        if (rebuilt.length > 0 && rebuilt[rebuilt.length - 1] !== '') rebuilt.push('');
        rebuilt.push(...tgtBlocks[i].lines);
      }
      tgtReqs.lines = rebuilt;
    }
  }

  // 3. Move cited bullets from Quality Thresholds, External Constraints, Left To Planning, Assumptions
  const bulletSections = ['Quality Thresholds', 'External Constraints', 'Left To Planning', 'Assumptions'];
  for (const name of bulletSections) {
    const outSec = getSection(outDoc, name);
    if (!outSec) continue;
    const toMove = [];
    for (const line of outSec.lines) {
      if (!/^- /.test(line)) continue;
      const cited = [...new Set([...line.matchAll(/\bR\d+\b/g)].map((m) => m[0]))];
      if (cited.length > 0 && cited.every((id) => movedSet.has(id))) {
        toMove.push(line);
      }
    }
    if (toMove.length > 0) {
      const tgtSec = ensureSection(tgtDoc, name);
      while (tgtSec.lines.length > 0 && tgtSec.lines[tgtSec.lines.length - 1] === '') {
        tgtSec.lines.pop();
      }
      const existing = new Set(tgtSec.lines);
      for (const b of toMove) {
        if (!existing.has(b)) {
          tgtSec.lines.push(b);
          existing.add(b);
        }
      }
    }
  }

  return joinSections(tgtDoc);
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
  const additions = [];
  for (const dest of movedDestPaths) {
    if (!currentOracles.some((o) => coversPath(o, dest))) {
      const dir = posix.dirname(dest);
      if (!additions.includes(dir) && !currentOracles.includes(dir)) {
        additions.push(dir);
      }
    }
  }
  if (additions.length === 0) return;

  if (oracleIdx >= 0) {
    const formatted = additions.map((a) => `\`${a}\``).join(', ');
    lines[oracleIdx] = `${lines[oracleIdx].replace(/\s+$/, '')}, ${formatted}`;
  } else {
    const formatted = additions.map((a) => `\`${a}\``).join(', ');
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

export function applyRetirement({ slug, targets = [], overrides = [], subject = null }) {
  const { branch } = checkPreconditions({ slug, targets });
  if (branch !== 'main') {
    throw new BranchStop([`not-on-main: On branch '${branch}'; apply requires 'main'.`]);
  }

  const retireBranch = `workflow/retire-${slug}`;
  if (git(['show-ref', '--verify', '--quiet', `refs/heads/${retireBranch}`]).status === 0) {
    throw new BranchStop([`branch-exists: Branch '${retireBranch}' already exists. Run resume ${slug} instead.`]);
  }

  const plan = applyOverrides(buildPlan({ slug, targets }), overrides);
  const refusal = approvalRefusal(plan);
  if (refusal) throw new BranchStop([refusal]);
  const commitSubject =
    subject ?? (targets.length === 0 ? `refactor: retire ${slug}` : `refactor: fold ${slug} into ${targets.join(', ')}`);

  const locks = readOtherLocks(slug);

  const sw = git(['switch', '-c', retireBranch, 'main']);
  if (sw.status !== 0) {
    throw new BranchStop([`branch-create-failed: ${sw.stderr.trim()}`]);
  }

  try {
    const outgoingSpecPath = `.workflow/specs/${slug}-spec.md`;
    const outgoingSpecText = existsSync(outgoingSpecPath) ? readFileSync(outgoingSpecPath, 'utf8') : '';

    // 1. Move R# sections and cited bullets into target specs
    for (const target of targets) {
      const movedIds = plan.requirements
        .filter((r) => r.action === 'move' && r.target === target)
        .map((r) => r.id);
      if (movedIds.length === 0) continue;
      const targetSpecPath = `.workflow/specs/${target}-spec.md`;
      const targetSpecText = readFileSync(targetSpecPath, 'utf8');
      const merged = mergeSpecIntoTarget(outgoingSpecText, targetSpecText, movedIds);
      writeFileSync(targetSpecPath, merged);
    }

    // 2. Move or drop suites (with lock + existence checks)
    const movedByTarget = new Map(targets.map((t) => [t, []]));
    const lsFiles = git(['ls-files', '-z']);
    if (lsFiles.status !== 0) {
      throw new RetireStepError('move-suite-paths', lsFiles.stderr.trim());
    }
    const trackedPaths = lsFiles.stdout.split('\0').filter(Boolean);
    const outgoingPlanPrefix = `.workflow/plans/${slug}/`;
    const movedSources = new Set(plan.suites.filter((s) => s.action === 'move').map((s) => s.path));
    const droppedPaths = [
      ...plan.suites.filter((s) => s.action === 'drop').map((s) => s.path),
      `.workflow/specs/${slug}-spec.md`,
      `.workflow/plans/${slug}`,
      ...trackedPaths.filter((p) => p.startsWith(outgoingPlanPrefix)),
    ];
    const suitePaths = {
      dropped: new Set(droppedPaths.filter((p) => !movedSources.has(p))),
      tracked: new Set(trackedPaths),
      oracles: plan.outgoingOracles,
    };
    for (const suite of plan.suites) {
      if (suite.action === 'move') {
        if (existsSync(suite.destPath)) {
          throw new RetireStepError('move-suite', `destination already exists: ${suite.destPath}`);
        }
        const locker = findLockingProduct(suite.destPath, locks);
        if (locker) {
          throw new RetireStepError(
            'move-suite',
            `destination ${suite.destPath} is locked by ${locker.slug} (${locker.ref})`,
          );
        }
        mkdirSync(dirname(suite.destPath), { recursive: true });
        writeMovedSuite(suite, { ...suitePaths, moves: movesForTarget(plan.suites, suite.target) });
        movedByTarget.get(suite.target)?.push(suite.destPath);
      } else if (suite.action === 'drop') {
        if (existsSync(suite.path)) rmSync(suite.path);
      }
    }
    // A source goes only after every copy of it, one per target, has been written.
    for (const path of movedSources) rmSync(path);

    // 3. Update target plan Oracle lines for moved suites
    for (const target of targets) {
      updateTargetPlanOracle(target, movedByTarget.get(target) ?? []);
    }

    // 4. Delete outgoing spec and plan directory
    if (existsSync(outgoingSpecPath)) rmSync(outgoingSpecPath);
    const outgoingPlanDir = `.workflow/plans/${slug}`;
    if (existsSync(outgoingPlanDir)) rmSync(outgoingPlanDir, { recursive: true, force: true });

    // 5. Rewrite Keep docs
    for (const doc of plan.keepDocs) {
      const locker = findLockingProduct(doc.path, locks);
      if (locker) {
        throw new RetireStepError('keep-doc', `${doc.path} is locked by ${locker.slug} (${locker.ref})`);
      }
      updateKeepDoc(doc);
    }

    // 6. Sweep leftover references (and collect report refs)
    const reportRefs = [];
    for (const ref of plan.leftoverReferences) {
      if (ref.kind === 'report') {
        reportRefs.push(ref);
        continue;
      }
      const locker = findLockingProduct(ref.path, locks);
      if (locker) {
        throw new RetireStepError('sweep', `${ref.path} is locked by ${locker.slug} (${locker.ref})`);
      }
      if (existsSync(ref.path)) {
        sweepFile(ref.path, { slug, targets, outgoingOracles: plan.outgoingOracles });
      }
    }

    // 7. Stage edits, update Reconciled: via git write-tree for targets whose spec changed, and commit once
    const addAll = git(['add', '-A']);
    if (addAll.status !== 0) {
      throw new RetireStepError('stage', addAll.stderr.trim());
    }

    const changedTargets = targets.filter((t) => {
      const diff = git(['diff', '--cached', '--name-only', '--', `.workflow/specs/${t}-spec.md`]);
      return diff.status === 0 && diff.stdout.trim() !== '';
    });

    if (changedTargets.length > 0) {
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

    const commitRes = git(['commit', '-m', commitSubject]);
    if (commitRes.status !== 0) {
      const combined = [commitRes.stdout, commitRes.stderr].filter((s) => s && s.trim() !== '').join('\n');
      throw new HookRejectedError(combined.trim());
    }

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

export function resumeRetirement(slug) {
  const branch = checkHead('retire-product', slug);
  const retireBranch = `workflow/retire-${slug}`;
  if (branch !== 'main' && branch !== retireBranch) {
    throw new BranchStop([
      `not-on-main: On branch '${branch}'; resume requires 'main' or '${retireBranch}'.`,
    ]);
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

  const logRes = git(['log', '--reverse', '--format=%s', 'main..HEAD']);
  const subject = logRes.status === 0 ? logRes.stdout.split(/\r?\n/).find((l) => l.trim() !== '') ?? '' : '';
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

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const parsed = parseArgs(process.argv.slice(2));
    if (parsed.verb === 'apply') {
      const res = applyRetirement(parsed);
      const out = [`Applied on ${res.branch}: ${res.subject}`];
      if (res.reportRefs.length > 0) {
        out.push('Report references (unchanged):');
        for (const r of res.reportRefs) {
          out.push(`- ${r.path}: lines ${r.lines.join(', ')}`);
        }
      }
      process.stdout.write(`${out.join('\n')}\n`);
    } else {
      const res = resumeRetirement(parsed.slug);
      if (!res.resumed) {
        process.stdout.write(`${JSON.stringify({ resumed: false })}\n`);
      } else {
        if (res.switched) {
          process.stderr.write(`Switched to Working Branch ${res.payload.branch}.\n`);
        }
        process.stdout.write(`${JSON.stringify(res.payload)}\n`);
      }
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
