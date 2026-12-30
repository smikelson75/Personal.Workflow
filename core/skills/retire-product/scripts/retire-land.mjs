// Pre-landing verification and Branch Landing for /retire-product.
// Exit 0: ok. Exit 2: usage on stderr. Exit 3: stop on stdout. Exit 4: main-moved. Exit 5/6: hook-rejected.
// Usage: node retire-land.mjs <verify <slug> [into <t1>[, <t2>...]] | land <slug> [into <t1>[, <t2>...]] [--subject "<text>"] [--resynced]>
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SLUG_RE } from '../../behavior-spec/scripts/placement.mjs';
import { BranchStop, changedPaths, checkHead, folderLines, git, syncMain } from '../../pull-work/scripts/branch.mjs';
import { formatTrackedDocsLine } from '../../pull-work/scripts/doc-refresh.mjs';
import { directBatches } from '../../pull-work/scripts/gate-suites-core.mjs';
import { startedLine } from '../../pull-work/scripts/gate-suites.mjs';
import { findTagged } from '../../pull-work/scripts/tracked-docs.mjs';
import { untestedFromFold } from './fold-rules.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const USAGE =
  'usage: node retire-land.mjs <verify <slug> [into <t1>[, <t2>...]] | land <slug> [into <t1>[, <t2>...]] [--subject "<text>"] [--resynced]>';

class UsageError extends Error {
  constructor(message = USAGE) {
    super(message);
    this.code = 2;
  }
}

const planPathOf = (slug) => `.workflow/plans/${slug}/plan.md`;
const nonEmpty = (text) => text.split(/\r?\n/).filter((line) => line !== '');

function mustGit(args) {
  const res = git(args);
  if (res.status !== 0) throw new Error(`git ${args[0]} failed: ${(res.stderr || res.stdout).trim()}`);
  return res;
}

function short7(ref) {
  return mustGit(['rev-parse', '--short=7', ref]).stdout.trim();
}

function aheadCount() {
  return Number(mustGit(['rev-list', '--count', 'main..HEAD']).stdout.trim());
}

const mainMoved = () => git(['merge-base', '--is-ancestor', 'main', 'HEAD']).status !== 0;
const isAncestor = (sha, of) => git(['merge-base', '--is-ancestor', sha, of]).status === 0;

// The `--subject` and `--resynced` flags, which only `land` takes, and every other argument as a positional.
function readArgs(verb, args) {
  let subject = null;
  let resynced = false;
  const positionals = [];
  const rest = args[Symbol.iterator]();
  const subjectOf = (value) => {
    if (!value?.trim()) throw new UsageError();
    return value;
  };

  for (const arg of rest) {
    if (verb === 'land' && arg === '--subject') subject = subjectOf(rest.next().value);
    else if (verb === 'land' && arg.startsWith('--subject=')) subject = subjectOf(arg.slice('--subject='.length));
    else if (verb === 'land' && arg === '--resynced') resynced = true;
    else if (arg.startsWith('-')) throw new UsageError();
    else positionals.push(arg);
  }
  return { positionals, subject, resynced };
}

// The distinct target slugs of the positionals after the slug: none, or `into <t1>[, <t2>...]`.
function targetsOf(words) {
  if (words.length === 0) return [];
  if (words[0] !== 'into' || words.length === 1) throw new UsageError();
  const parts = words
    .slice(1)
    .join(' ')
    .split(',')
    .map((s) => s.trim());
  if (parts.some((p) => !SLUG_RE.test(p))) throw new UsageError();
  return [...new Set(parts)];
}

export function parseArgs(argv) {
  if (!Array.isArray(argv) || argv.length < 2) throw new UsageError();
  const verb = argv[0];
  if (verb !== 'verify' && verb !== 'land') throw new UsageError();

  const { positionals, subject, resynced } = readArgs(verb, argv.slice(1));
  const [slug, ...words] = positionals;
  if (slug === undefined || !SLUG_RE.test(slug)) throw new UsageError();

  return { verb, slug, targets: targetsOf(words), subject, resynced };
}

function ensureBranchReady(slug) {
  const branch = checkHead('retire-product', slug);
  const expected = `workflow/retire-${slug}`;
  if (branch !== expected) {
    throw new BranchStop([`Expected branch ${expected}, found ${branch}.`]);
  }
  const changed = changedPaths();
  if (changed.length > 0) {
    throw new BranchStop([
      `Uncommitted changes stop /retire-product on ${branch}:`,
      ...folderLines(changed),
      `Commit finished work with /conventional-commit, or set experiments aside with git stash, then rerun /retire-product ${slug}.`,
    ]);
  }
  if (aheadCount() === 0) {
    throw new BranchStop([`Nothing to land: ${branch} has no commits ahead of main.`]);
  }
  return branch;
}

function resolveWorkflowCheck() {
  const candidates = [
    process.env.WORKFLOW_HOME
      ? join(process.env.WORKFLOW_HOME, '.workflow-core/tools/workflow-check/bin/workflow-check.mjs')
      : null,
    resolve(HERE, '../../../tools/workflow-check/bin/workflow-check.mjs'),
    resolve('.github/tools/workflow-check/bin/workflow-check.mjs'),
  ].filter(Boolean);
  return candidates.find((p) => existsSync(p)) ?? candidates[0];
}

function runWorkflowCheck() {
  const binPath = resolveWorkflowCheck();
  const res = spawnSync(process.execPath, [binPath], { encoding: 'utf8' });
  if (res.error) throw res.error;
  return {
    ok: res.status === 0,
    output: [...nonEmpty(res.stdout), ...nonEmpty(res.stderr)].filter((l) => l.trim() !== ''),
  };
}

function reconcileUnchanged(slug) {
  const res = spawnSync(process.execPath, [join(HERE, '../../pull-work/scripts/reconcile-check.mjs'), 'status', slug], {
    encoding: 'utf8',
  });
  if (res.error) throw res.error;
  return res.status === 0 && res.stdout.trim() === 'unchanged';
}

function backticked(text) {
  return [...text.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
}

function testFilesIn(folder) {
  return readdirSync(folder, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.test.mjs'))
    .map((entry) => `${folder}/${entry.name}`);
}

// The test files of one Oracle path: the file itself, or those of the folder, of its `acceptance` folder, and of its `unit` folder.
function testFilesAt(path) {
  if (!existsSync(path)) return [];
  if (path.endsWith('.test.mjs')) return [path];
  const accDir = `${path}/acceptance`;
  const unitDir = `${path}/unit`;
  return [
    ...testFilesIn(path),
    ...(existsSync(accDir) ? testFilesIn(accDir) : []),
    ...(existsSync(unitDir) ? testFilesIn(unitDir) : []),
  ];
}

function collectTestFiles(oraclePaths) {
  return [...new Set(oraclePaths.flatMap((raw) => testFilesAt(raw.replace(/\/+$/, ''))))].sort();
}

function normalizeLocation(rawLoc) {
  if (!rawLoc) return null;
  let cleaned = rawLoc
    .trim()
    .replace(/^['"]|['"]$/g, '')
    .replace(/\\\\/g, '\\');
  cleaned = cleaned.replace(/:\d+:\d+$/, '').replace(/:\d+$/, '');
  const rel = relative(process.cwd(), cleaned).replace(/\\/g, '/');
  return rel || null;
}

// Reads one line of the YAML block of a `not ok` result into `current`.
function readDetail(current, line) {
  const loc = /^\s*location:\s*(.+?)\s*$/s.exec(line);
  if (loc) current.location = normalizeLocation(loc[1]);
  const ftype = /^\s*failureType:\s*['"]?([^'"]+)['"]?\s*$/.exec(line);
  if (ftype) current.failureType = ftype[1];
}

function parseTapFailures(tapText, slug) {
  const failures = [];
  let current = null;
  let inYaml = false;

  const flush = () => {
    if (!current) return;
    if (current.failureType !== 'subtestsFailed') {
      const prefix = current.location ?? slug;
      failures.push(`${prefix} > ${current.title}`);
    }
    current = null;
    inYaml = false;
  };

  for (const line of tapText.split(/\r?\n/)) {
    const notOk = /^\s*not ok \d+ - (.+?)\s*$/s.exec(line);
    if (notOk) {
      flush();
      current = { title: notOk[1], location: null, failureType: null };
    } else if (!current) {
      continue;
    } else if (!inYaml) {
      inYaml = /^\s*---\s*$/.test(line);
    } else if (/^\s*\.\.\.\s*$/.test(line)) {
      flush();
    } else {
      readDetail(current, line);
    }
  }
  flush();
  return failures;
}

// The command of a `- harness:` line: its backticked span, or the text before its ` - ` note.
function harnessCommand(line) {
  const cmdMatch = /^- harness:\s*`([^`]+)`/.exec(line);
  return cmdMatch
    ? cmdMatch[1]
    : line
        .replace(/^- harness:\s*/, '')
        .replace(/\s+-\s+.*$/, '')
        .trim();
}

// Runs the suite of a Plan's text, by its `- harness:` command or its Oracle tests, the tests in as many starts as their
// names need; returns the results of the starts, or null when it names neither.
function spawnSuite(text) {
  const lines = text.split(/\r?\n/);
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;

  const harnessLine = lines.find((l) => /^- harness:/.test(l));
  if (harnessLine) {
    const cmd = harnessCommand(harnessLine);
    return cmd ? [spawnSync(startedLine(cmd), { shell: true, encoding: 'utf8', env })] : null;
  }
  const oracleLine = lines.find((l) => /^- Oracle:/.test(l));
  const files = oracleLine ? collectTestFiles(backticked(oracleLine)) : [];
  if (files.length === 0) return null;
  const command = [process.execPath, '--test', '--test-reporter=tap'];
  const [program, ...options] = command;
  return directBatches(command, files).map((batch) =>
    spawnSync(program, [...options, ...batch], { encoding: 'utf8', env }),
  );
}

// The failures one start names, or its exit status when it failed and named none.
function failuresOf(res, slug) {
  const failures = parseTapFailures(res.stdout ?? '', slug);
  return res.status !== 0 && failures.length === 0 ? [`${slug} > suite exited ${res.status}`] : failures;
}

function runProductSuite(slug) {
  const planPath = planPathOf(slug);
  const runs = existsSync(planPath) ? spawnSuite(readFileSync(planPath, 'utf8')) : null;
  if (runs === null) return { ran: false, ok: true, failures: [] };

  const broken = runs.find((res) => res.error);
  if (broken) throw broken.error;
  // Two starts that failed with the same status and named no failure give one line.
  const exited = `${slug} > suite exited `;
  const failures = runs
    .flatMap((res) => failuresOf(res, slug))
    .filter((line, index, all) => !line.startsWith(exited) || all.indexOf(line) === index);
  return { ran: true, ok: runs.every((res) => res.status === 0) && failures.length === 0, failures };
}

function listSiblingProducts(slug, targets) {
  if (!existsSync('.workflow/plans')) return [];
  const excluded = new Set([slug, ...targets]);
  return readdirSync('.workflow/plans', { withFileTypes: true })
    .filter((d) => d.isDirectory() && !excluded.has(d.name) && existsSync(planPathOf(d.name)))
    .map((d) => d.name)
    .sort();
}

function countDisposition(slug, targets) {
  const mainSpec = git(['show', `main:.workflow/specs/${slug}-spec.md`]);
  if (mainSpec.status !== 0) return { move: 0, keep: 0, drop: 0 };
  const reqIds = [...mainSpec.stdout.matchAll(/^### (R\d+)\b/gm)].map((m) => m[1]);
  if (reqIds.length === 0) return { move: 0, keep: 0, drop: 0 };
  const targetTexts = targets
    .map((t) => `.workflow/specs/${t}-spec.md`)
    .filter((p) => existsSync(p))
    .map((p) => readFileSync(p, 'utf8'))
    .join('\n');
  let move = 0;
  let drop = 0;
  for (const id of reqIds) {
    if (new RegExp(`\\b${id}\\b`).test(targetTexts)) move++;
    else drop++;
  }
  return { move, keep: 0, drop };
}

function gitShow(ref) {
  const res = git(['show', ref]);
  return res.status === 0 ? res.stdout : null;
}

// R#s each target gained from this branch's fold that no added test under the target's Oracle paths covers.
function untestedAfterFoldAt(targets) {
  if (targets.length === 0) return [];
  const base = mustGit(['merge-base', 'main', 'HEAD']).stdout.trim();
  const added = mustGit(['diff', '--name-only', '-z', '--no-renames', '--diff-filter=A', base, 'HEAD'])
    .stdout.split('\0')
    .filter((p) => p !== '');
  return targets.flatMap((t) => {
    const planText = gitShow(`HEAD:${planPathOf(t)}`) ?? '';
    const oracleLine = planText.split(/\r?\n/).find((l) => /^- Oracle:/.test(l)) ?? '';
    const oracles = backticked(oracleLine).map((o) => o.replace(/\/+$/, ''));
    const addedTexts = added
      .filter((p) => oracles.some((o) => p === o || p.startsWith(`${o}/`)))
      .map((p) => gitShow(`HEAD:${p}`) ?? '');
    return untestedFromFold({
      baseSpec: gitShow(`${base}:.workflow/specs/${t}-spec.md`),
      headSpec: gitShow(`HEAD:.workflow/specs/${t}-spec.md`),
      addedTexts,
    });
  });
}

function targetProblems(targets) {
  const problems = [];
  for (const t of targets) {
    const recOk = !existsSync(planPathOf(t)) || reconcileUnchanged(t);
    if (!recOk) problems.push(`- ${t}: spec unreconciled`);
    for (const f of runProductSuite(t).failures) problems.push(`- ${f}`);
  }
  return problems;
}

// The failures of each sibling's suite at main, with the branch checked out again afterwards.
function failuresAtMain(results, branch) {
  const atMain = new Map();
  mustGit(['switch', 'main']);
  try {
    for (const { sib } of results) atMain.set(sib, new Set(runProductSuite(sib).failures));
  } finally {
    mustGit(['switch', branch]);
  }
  return atMain;
}

// The sibling failures of the branch, split into those that main has too and the new ones.
function siblingFailures(slug, targets, branch) {
  const headResults = listSiblingProducts(slug, targets)
    .map((sib) => ({ sib, failures: runProductSuite(sib).failures }))
    .filter(({ failures }) => failures.length > 0);
  const preExistingHolds = [];
  const newSiblingFailures = [];
  if (headResults.length === 0) return { preExistingHolds, newSiblingFailures };

  const mainFailuresBySib = failuresAtMain(headResults, branch);
  for (const { sib, failures } of headResults) {
    const atMain = mainFailuresBySib.get(sib) ?? new Set();
    for (const f of failures) {
      if (atMain.has(f)) preExistingHolds.push(f);
      else newSiblingFailures.push(f);
    }
  }
  return { preExistingHolds, newSiblingFailures };
}

function verifyLines(slug, targets) {
  const branch = ensureBranchReady(slug);
  if (mainMoved()) {
    syncMain('retire-product', slug, branch);
  }

  const wfCheck = runWorkflowCheck();
  if (!wfCheck.ok) {
    return {
      code: 3,
      lines: [`Landing stopped (workflow-check-failed): ${branch} stays open.`, ...wfCheck.output],
    };
  }

  const problems = targetProblems(targets);
  if (problems.length > 0) {
    return {
      code: 3,
      lines: [`Landing stopped (target-not-green): ${branch} stays open.`, ...problems],
    };
  }

  const { preExistingHolds, newSiblingFailures } = siblingFailures(slug, targets, branch);
  if (newSiblingFailures.length > 0) {
    return {
      code: 3,
      lines: [
        `Landing stopped (new-sibling-failure): ${branch} stays open.`,
        ...newSiblingFailures.map((f) => `- ${f}`),
      ],
    };
  }

  const allSlugs = [slug, ...targets];
  const matchedDocs = findTagged(allSlugs).map((d) => d.path);
  const branchDiff = new Set(mustGit(['diff', '--name-only', '-z', 'main...HEAD']).stdout.split('\0'));
  const refreshedDocs = matchedDocs.filter((p) => branchDiff.has(p));
  const counts = countDisposition(slug, targets);
  const untested = untestedAfterFoldAt(targets);

  return {
    code: 0,
    lines: [
      `Branch Landing ready on ${branch}:`,
      `- Outgoing: ${slug}`,
      `- Targets: ${targets.length === 0 ? 'none' : targets.map((t) => `${t} (green)`).join(', ')}`,
      `- Counts: Move ${counts.move}, Keep ${counts.keep}, Drop ${counts.drop}`,
      `- Untested after fold: ${untested.length === 0 ? 'none' : untested.join(', ')}`,
      `- workflow-check: passed`,
      `- Pre-existing holds: ${preExistingHolds.length === 0 ? 'none' : preExistingHolds.join(', ')}`,
      `- ${formatTrackedDocsLine(allSlugs, matchedDocs, refreshedDocs)}`,
      `Actions: approve (land on main) | hold (keep branch open)`,
    ],
  };
}

function syncedPlan(text, m7, specEdited, pre) {
  return text
    .split(/(\r?\n)/)
    .map((part) => {
      let m = /^(- Tests locked: `)([0-9a-f]{7,40})(`.*)$/s.exec(part);
      if (m) return `${m[1]}${m7}${m[3]}`;
      m = /^(- Reconciled: `)([0-9a-f]{7,40})(`.*)$/s.exec(part);
      if (m && (specEdited || !isAncestor(m[2], pre))) return `${m[1]}${m7}${m[3]}`;
      m = /^- Phase base: `([0-9a-f]{7,40})`/.exec(part);
      if (m && !isAncestor(m[1], pre)) return null;
      return part;
    })
    .reduce((acc, part, i, parts) => {
      if (part === null) return acc;
      if (i > 0 && parts[i - 1] === null && /^\r?\n$/.test(part)) return acc;
      return acc + part;
    }, '');
}

function defaultSubject(slug, targets) {
  const log = nonEmpty(mustGit(['log', '--no-show-signature', '--reverse', '--format=%s', 'main..HEAD']).stdout);
  if (log.length > 0) return log[0];
  return targets.length === 0 ? `refactor: retire ${slug}` : `refactor: fold ${slug} into ${targets.join(', ')}`;
}

function mainMovedResult(slug, branch, resynced) {
  if (resynced) {
    return {
      code: 3,
      lines: [
        `Landing stopped (main-moved-during-landing): main moved ahead of ${branch}.`,
        `Rerun /retire-product ${slug} to re-sync main and re-verify.`,
      ],
    };
  }
  return {
    code: 4,
    lines: [
      `Landing paused (main-moved): main moved ahead of ${branch}.`,
      `Re-sync main and re-verify before landing.`,
    ],
  };
}

// Undoes a squash whose commit a hook rejected.
function rejectedCommit(commit, pre, branch) {
  mustGit(['reset', '--hard', 'HEAD']);
  const squashMsg = git(['rev-parse', '--git-path', 'SQUASH_MSG']).stdout.trim();
  if (squashMsg !== '' && existsSync(squashMsg)) rmSync(squashMsg);
  mustGit(['switch', branch]);
  return {
    code: 5,
    lines: [
      `Landing stopped (hook-rejected): main stays at ${pre.slice(0, 7)}; ${branch} is kept.`,
      ...nonEmpty(commit.stdout),
      ...nonEmpty(commit.stderr),
    ].filter((line) => line.trim() !== ''),
  };
}

// Writes the landed refs into each target's plan; returns the plans that changed.
function syncPlans(targets, pre, m) {
  const m7 = short7(m);
  const diff = nonEmpty(mustGit(['diff', '--name-only', pre, m]).stdout);
  const updated = [];
  for (const t of targets) {
    const path = planPathOf(t);
    if (!existsSync(path)) continue;
    const text = readFileSync(path, 'utf8');
    const next = syncedPlan(text, m7, diff.includes(`.workflow/specs/${t}-spec.md`), pre);
    if (next !== text) {
      writeFileSync(path, next);
      updated.push({ slug: t, path });
    }
  }
  return updated;
}

// Commits the updated plans: the `Ref sync:` line, or the stop when a hook rejects the commit.
function commitRefSync(updated, m7) {
  if (updated.length === 0) return { code: 0, lines: ['Ref sync: none'] };
  const message =
    updated.length === 1
      ? `docs(${updated[0].slug}): sync plan refs after landing`
      : 'docs: sync plan refs after landing';
  const paths = updated.map((u) => u.path);
  mustGit(['add', ...paths]);
  const sync = git(['commit', '-m', message]);
  if (sync.status === 0) return { code: 0, lines: [`Ref sync: ${short7('HEAD')} ${message}`] };
  mustGit(['restore', '--staged', '--', ...paths]);
  return {
    code: 6,
    lines: [
      `Ref sync stopped (hook-rejected): ${m7} is on main; these plan files are updated but not committed:`,
      ...paths.map((p) => `- ${p}`),
      ...nonEmpty(sync.stdout)
        .concat(nonEmpty(sync.stderr))
        .filter((line) => line.trim() !== ''),
    ],
  };
}

function landLines(slug, targets, subjectArg, resynced) {
  const branch = ensureBranchReady(slug);
  if (mainMoved()) return mainMovedResult(slug, branch, resynced);

  const subject = subjectArg ?? defaultSubject(slug, targets);
  const pre = mustGit(['rev-parse', 'main']).stdout.trim();
  mustGit(['switch', 'main']);
  mustGit(['merge', '--squash', branch]);
  const commit = git(['commit', '-m', subject]);
  if (commit.status !== 0) return rejectedCommit(commit, pre, branch);

  const m = mustGit(['rev-parse', 'HEAD']).stdout.trim();
  const m7 = short7(m);
  mustGit(['branch', '-D', branch]);

  const sync = commitRefSync(syncPlans(targets, pre, m), m7);
  if (sync.code !== 0) return sync;
  return { code: 0, lines: [`Landed: ${m7} ${subject}`, ...sync.lines, `Deleted branch: ${branch}`] };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const parsed = parseArgs(process.argv.slice(2));
    const out =
      parsed.verb === 'verify'
        ? verifyLines(parsed.slug, parsed.targets)
        : landLines(parsed.slug, parsed.targets, parsed.subject, parsed.resynced);
    process.stdout.write(`${out.lines.join('\n')}\n`);
    process.exitCode = out.code;
  } catch (err) {
    if (err instanceof UsageError) {
      process.stderr.write(`${err.message}\n`);
      process.exitCode = 2;
    } else if (err instanceof BranchStop) {
      process.stdout.write(`${err.lines.join('\n')}\n`);
      process.exitCode = err.code;
    } else {
      process.stderr.write(`${err.message}\n`);
      process.exitCode = 1;
    }
  }
}
