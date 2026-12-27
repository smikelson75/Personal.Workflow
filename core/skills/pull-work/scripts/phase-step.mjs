// Names the next end-of-Phase step from Git, the Plan, and the local record. Read-only.
// Exit 0: one `Step:` line. Exit 2: usage on stderr. Exit 3: stop line.
// Usage: node phase-step.mjs <slug> <PNN>   (run from the repository root)
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { phaseRows } from './land.mjs';
import { phaseCards } from './late-fix-core.mjs';
import { oracleEntries } from './own-tests-core.mjs';
import { openBreak } from './phase-record-core.mjs';
import { readRecord, standingFor } from './phase-record.mjs';
import { completedIds, nextStep, sliceRows } from './phase-step-core.mjs';

const USAGE = 'usage: node phase-step.mjs <slug> <PNN>';
const PLANS = '.workflow/plans';

class Stop extends Error {}

function git(...args) {
  const result = spawnSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return result.status === 0 ? result.stdout : null;
}

function readText(path) {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return null;
  }
}

function required(path) {
  const text = readText(path);
  if (text === null) throw new Stop(`no file ${path}`);
  return text;
}

// The slice rows, Cards, and completion of the Phase, from the texts of its plan and phase file.
function phaseState(planText, phaseText, phase) {
  return {
    rows: sliceRows(planText, phase),
    phaseCompleted: phaseRows(planText).get(phase) === 'completed',
    cards: phaseCards(phaseText),
  };
}

// The `review` commit, and the newest commit of the mutation step after the first one; each a sha or null.
function stepCommits(slug, phase) {
  const log = git('log', '--topo-order', '--format=%H%x1f%s', 'main..HEAD');
  if (log === null) throw new Stop('cannot read the commits since main from git');
  const commits = log
    .split('\n')
    .filter(Boolean)
    .map((line) => line.split('\x1f'));
  const isReview = ([, subject]) => subject === `docs(${slug}): complete ${phase} review`;
  const first = commits.findLastIndex(isReview);
  const mutationSubjects = [
    `test(${slug}): kill ${phase} mutation survivors`,
    `docs(${slug}): record ${phase} mutation round`,
  ];
  return {
    review: commits.find(isReview)?.[0] ?? null,
    mutationCommit:
      commits.slice(0, Math.max(first, 0)).find(([, subject]) => mutationSubjects.includes(subject))?.[0] ?? null,
  };
}

// The `Oracle` entries of every Plan.
const allOracles = () =>
  readdirSync(PLANS).flatMap((slug) => oracleEntries(readText(`${PLANS}/${slug}/plan.md`) ?? ''));

function stepOf(slug, phase) {
  const planFile = `${PLANS}/${slug}/plan.md`;
  const phaseFile = `${PLANS}/${slug}/phase-${phase.slice(1)}.md`;
  const planText = required(planFile);
  const now = phaseState(planText, required(phaseFile), phase);
  const done = completedIds(now);
  const completedSince = (sha) => {
    const before = completedIds(
      phaseState(git('show', `${sha}:${planFile}`) ?? '', git('show', `${sha}:${phaseFile}`) ?? '', phase),
    );
    return now.cards.filter((card) => done.includes(card.id) && !before.includes(card.id));
  };
  const record = readRecord(slug, phase);
  const cancelled = standingFor(slug, phase);
  return nextStep({
    ...now,
    ...stepCommits(slug, phase),
    phase,
    lane: /^- Lane:\s*(\S+)/m.exec(planText)?.[1] ?? 'standard',
    completedSince,
    record,
    standing: cancelled === null,
    sharedOnly: cancelled?.reason === 'shared',
    openBreak: record.suite !== null && openBreak(record.suite),
    oracles: allOracles(),
    ignoreCase: git('config', '--bool', 'core.ignorecase')?.trim() === 'true',
  });
}

const [slug, phase, ...rest] = process.argv.slice(2);
if (!/^[a-z0-9][a-z0-9-]*$/.test(slug ?? '') || !/^P\d{2,}$/.test(phase ?? '') || rest.length > 0) {
  process.stderr.write(`${USAGE}\n`);
  process.exitCode = 2;
} else {
  try {
    process.stdout.write(`Step: ${stepOf(slug, phase)}\n`);
  } catch (error) {
    if (!(error instanceof Stop)) throw error;
    process.stdout.write(`Phase step stopped: ${error.message}\n`);
    process.exitCode = 3;
  }
}
