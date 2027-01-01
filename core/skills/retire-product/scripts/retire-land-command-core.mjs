// Every decision of `retire-land.mjs`: the pre-landing verification and Branch Landing of /retire-product. No file, Git,
// or process access: the repository is read and changed only through the `port` object that the caller passes. It is
// `landingPort('retire-product')` of `landing-port.mjs` plus: workflowCheck() -> `{ ok, output }`; planSlugs() -> the
// folders with a `plan.md`; testFilesAt(path) -> the test files of one Oracle path; runHarness(command) -> one
// `{ status, stdout }`; runTests(files) -> one `{ status, stdout }` per start; repoPath(location) -> the path from the
// root with `/`; switchTo(branch); tagged(slugs) -> paths; subjects() -> the subjects of `main..HEAD`, oldest first;
// mergeBase(); addedPaths(base). A start that cannot run throws from its member.
import { BranchStop, folderLines } from '../../pull-work/scripts/branch-core.mjs';
import { squashLanding } from '../../pull-work/scripts/land-squash-core.mjs';
import { formatTrackedDocsLine } from '../../pull-work/scripts/tracked-docs-core.mjs';
import { untestedFromFold } from './fold-rules.mjs';

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const USAGE =
  'usage: node retire-land.mjs <verify <slug> [into <t1>[, <t2>...]] | land <slug> [into <t1>[, <t2>...]] [--subject "<text>"] [--resynced]>';

class UsageError extends Error {
  constructor(message = USAGE) {
    super(message);
    this.code = 2;
  }
}

const planPathOf = (slug) => `.workflow/plans/${slug}/plan.md`;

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

function parseArgs(argv) {
  if (!Array.isArray(argv) || argv.length < 2) throw new UsageError();
  const verb = argv[0];
  if (verb !== 'verify' && verb !== 'land') throw new UsageError();

  const { positionals, subject, resynced } = readArgs(verb, argv.slice(1));
  const [slug, ...words] = positionals;
  if (slug === undefined || !SLUG_RE.test(slug)) throw new UsageError();

  return { verb, slug, targets: targetsOf(words), subject, resynced };
}

function ensureBranchReady(slug, port) {
  const branch = port.head(slug);
  const expected = `workflow/retire-${slug}`;
  if (branch !== expected) {
    throw new BranchStop([`Expected branch ${expected}, found ${branch}.`]);
  }
  const changed = port.changed();
  if (changed.length > 0) {
    throw new BranchStop([
      `Uncommitted changes stop /retire-product on ${branch}:`,
      ...folderLines(changed),
      `Commit finished work with /conventional-commit, or set experiments aside with git stash, then rerun /retire-product ${slug}.`,
    ]);
  }
  if (port.ahead() === 0) {
    throw new BranchStop([`Nothing to land: ${branch} has no commits ahead of main.`]);
  }
  return branch;
}

function backticked(text) {
  return [...text.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
}

function collectTestFiles(oraclePaths, port) {
  return [...new Set(oraclePaths.flatMap((raw) => port.testFilesAt(raw.replace(/\/+$/, ''))))].sort();
}

function normalizeLocation(rawLoc, port) {
  if (!rawLoc) return null;
  let cleaned = rawLoc
    .trim()
    .replace(/^['"]|['"]$/g, '')
    .replace(/\\\\/g, '\\');
  cleaned = cleaned.replace(/:\d+:\d+$/, '').replace(/:\d+$/, '');
  return port.repoPath(cleaned) || null;
}

// Reads one line of the YAML block of a `not ok` result into `current`.
function readDetail(current, line, port) {
  const loc = /^\s*location:\s*(.+?)\s*$/s.exec(line);
  if (loc) current.location = normalizeLocation(loc[1], port);
  const ftype = /^\s*failureType:\s*['"]?([^'"]+)['"]?\s*$/.exec(line);
  if (ftype) current.failureType = ftype[1];
}

function parseTapFailures(tapText, slug, port) {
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
      readDetail(current, line, port);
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

// Runs the suite of a Plan's text, by its `- harness:` command or its Oracle tests; returns the results of the starts, or
// null when it names neither.
function spawnSuite(text, port) {
  const lines = text.split(/\r?\n/);
  const harnessLine = lines.find((l) => /^- harness:/.test(l));
  if (harnessLine) {
    const cmd = harnessCommand(harnessLine);
    return cmd ? [port.runHarness(cmd)] : null;
  }
  const oracleLine = lines.find((l) => /^- Oracle:/.test(l));
  const files = oracleLine ? collectTestFiles(backticked(oracleLine), port) : [];
  return files.length === 0 ? null : port.runTests(files);
}

// The failures one start names, or its exit status when it failed and named none.
function failuresOf(res, slug, port) {
  const failures = parseTapFailures(res.stdout ?? '', slug, port);
  return res.status !== 0 && failures.length === 0 ? [`${slug} > suite exited ${res.status}`] : failures;
}

function runProductSuite(slug, port) {
  const plan = port.read(planPathOf(slug));
  const runs = plan === null ? null : spawnSuite(plan, port);
  if (runs === null) return { ran: false, ok: true, failures: [] };

  // Two starts that failed with the same status and named no failure give one line.
  const exited = `${slug} > suite exited `;
  const failures = runs
    .flatMap((res) => failuresOf(res, slug, port))
    .filter((line, index, all) => !line.startsWith(exited) || all.indexOf(line) === index);
  return { ran: true, ok: runs.every((res) => res.status === 0) && failures.length === 0, failures };
}

function listSiblingProducts(slug, targets, port) {
  const excluded = new Set([slug, ...targets]);
  return port
    .planSlugs()
    .filter((name) => !excluded.has(name))
    .sort();
}

function countDisposition(slug, targets, port) {
  const mainSpec = port.textAt('main', `.workflow/specs/${slug}-spec.md`);
  if (mainSpec === null) return { move: 0, keep: 0, drop: 0 };
  const reqIds = [...mainSpec.matchAll(/^### (R\d+)\b/gm)].map((m) => m[1]);
  if (reqIds.length === 0) return { move: 0, keep: 0, drop: 0 };
  const targetTexts = targets
    .map((t) => `.workflow/specs/${t}-spec.md`)
    .map((p) => port.read(p))
    .filter((text) => text !== null)
    .join('\n');
  let move = 0;
  let drop = 0;
  for (const id of reqIds) {
    if (new RegExp(`\\b${id}\\b`).test(targetTexts)) move++;
    else drop++;
  }
  return { move, keep: 0, drop };
}

// R#s each target gained from this branch's fold that no added test under the target's Oracle paths covers.
function untestedAfterFoldAt(targets, port) {
  if (targets.length === 0) return [];
  const base = port.mergeBase();
  const added = port.addedPaths(base);
  return targets.flatMap((t) => {
    const planText = port.textAt('HEAD', planPathOf(t)) ?? '';
    const oracleLine = planText.split(/\r?\n/).find((l) => /^- Oracle:/.test(l)) ?? '';
    const oracles = backticked(oracleLine).map((o) => o.replace(/\/+$/, ''));
    const addedTexts = added
      .filter((p) => oracles.some((o) => p === o || p.startsWith(`${o}/`)))
      .map((p) => port.textAt('HEAD', p) ?? '');
    return untestedFromFold({
      baseSpec: port.textAt(base, `.workflow/specs/${t}-spec.md`),
      headSpec: port.textAt('HEAD', `.workflow/specs/${t}-spec.md`),
      addedTexts,
    });
  });
}

function targetProblems(targets, port) {
  const problems = [];
  for (const t of targets) {
    const recOk = port.read(planPathOf(t)) === null || port.reconciled(t);
    if (!recOk) problems.push(`- ${t}: spec unreconciled`);
    for (const f of runProductSuite(t, port).failures) problems.push(`- ${f}`);
  }
  return problems;
}

// The failures of each sibling's suite at main, with the branch checked out again afterwards.
function failuresAtMain(results, branch, port) {
  const atMain = new Map();
  port.switchTo('main');
  try {
    for (const { sib } of results) atMain.set(sib, new Set(runProductSuite(sib, port).failures));
  } finally {
    port.switchTo(branch);
  }
  return atMain;
}

// The sibling failures of the branch, split into those that main has too and the new ones.
function siblingFailures(slug, targets, branch, port) {
  const headResults = listSiblingProducts(slug, targets, port)
    .map((sib) => ({ sib, failures: runProductSuite(sib, port).failures }))
    .filter(({ failures }) => failures.length > 0);
  const preExistingHolds = [];
  const newSiblingFailures = [];
  if (headResults.length === 0) return { preExistingHolds, newSiblingFailures };

  const mainFailuresBySib = failuresAtMain(headResults, branch, port);
  for (const { sib, failures } of headResults) {
    const atMain = mainFailuresBySib.get(sib) ?? new Set();
    for (const f of failures) {
      if (atMain.has(f)) preExistingHolds.push(f);
      else newSiblingFailures.push(f);
    }
  }
  return { preExistingHolds, newSiblingFailures };
}

function verifyLines(slug, targets, port) {
  const branch = ensureBranchReady(slug, port);
  if (port.mainMoved()) {
    port.syncMain(slug, branch);
  }

  const wfCheck = port.workflowCheck();
  if (!wfCheck.ok) {
    return {
      code: 3,
      lines: [`Landing stopped (workflow-check-failed): ${branch} stays open.`, ...wfCheck.output],
    };
  }

  const problems = targetProblems(targets, port);
  if (problems.length > 0) {
    return {
      code: 3,
      lines: [`Landing stopped (target-not-green): ${branch} stays open.`, ...problems],
    };
  }

  const { preExistingHolds, newSiblingFailures } = siblingFailures(slug, targets, branch, port);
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
  const matchedDocs = port.tagged(allSlugs);
  const branchDiff = new Set(port.branchPaths());
  const refreshedDocs = matchedDocs.filter((p) => branchDiff.has(p));
  const counts = countDisposition(slug, targets, port);
  const untested = untestedAfterFoldAt(targets, port);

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

function defaultSubject(slug, targets, port) {
  const log = port.subjects();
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

function landLines({ slug, targets, subject: subjectArg, resynced }, port) {
  const branch = ensureBranchReady(slug, port);
  if (port.mainMoved()) return mainMovedResult(slug, branch, resynced);

  const subject = subjectArg ?? defaultSubject(slug, targets, port);
  return squashLanding({ branch, subject, slugs: targets }, port);
}

const textOf = (lines) => `${lines.join('\n')}\n`;

// Runs one command line of `retire-land.mjs` (the words after the script name) against `port`, and returns the exit code
// and the whole stdout and stderr text. An error that is neither a usage error nor a `BranchStop` passes through.
export function retireLand(args, port) {
  try {
    const parsed = parseArgs(args);
    const out = parsed.verb === 'verify' ? verifyLines(parsed.slug, parsed.targets, port) : landLines(parsed, port);
    return { code: out.code, stdout: textOf(out.lines), stderr: '' };
  } catch (err) {
    if (err instanceof UsageError) return { code: err.code, stdout: '', stderr: `${err.message}\n` };
    if (err instanceof BranchStop) return { code: err.code, stdout: textOf(err.lines), stderr: '' };
    throw err;
  }
}
