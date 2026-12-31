// Every decision of `phase-step.mjs`: the next end-of-Phase step of a Phase. No file, Git, or process access: the
// repository and the local record are read only through the `port` object that the caller passes.
// read(path) -> text or null; planSlugs(); commits() -> `{ sha, subject }` of `main..HEAD` in the order of
// `git log --topo-order`, or null; atRev(rev, path) -> text or null; ignoresCase(); readRecord(slug, phase);
// standing(slug, phase) -> what `standingFor()` returns.
import { phaseCards } from './late-fix-core.mjs';
import { oracleEntries } from './own-tests-core.mjs';
import { openBreak } from './phase-record-core.mjs';
import { nextStep } from './phase-step-core.mjs';
import { completedIds, phaseRows, sliceRows } from './plan-rows-core.mjs';

const USAGE = 'usage: node phase-step.mjs <slug> <PNN>';
const PLANS = '.workflow/plans';

class Stop extends Error {}

function required(port, path) {
  const text = port.read(path);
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
function stepCommits(port, slug, phase) {
  const commits = port.commits();
  if (commits === null) throw new Stop('cannot read the commits since main from git');
  const isReview = ({ subject }) => subject === `docs(${slug}): complete ${phase} review`;
  const first = commits.findLastIndex(isReview);
  const mutationSubjects = [
    `test(${slug}): kill ${phase} mutation survivors`,
    `docs(${slug}): record ${phase} mutation round`,
  ];
  return {
    review: commits.find(isReview)?.sha ?? null,
    mutationCommit:
      commits.slice(0, Math.max(first, 0)).find(({ subject }) => mutationSubjects.includes(subject))?.sha ?? null,
  };
}

// The `Oracle` entries of every Plan.
const allOracles = (port) =>
  port.planSlugs().flatMap((slug) => oracleEntries(port.read(`${PLANS}/${slug}/plan.md`) ?? ''));

function stepOf(port, slug, phase) {
  const planFile = `${PLANS}/${slug}/plan.md`;
  const phaseFile = `${PLANS}/${slug}/phase-${phase.slice(1)}.md`;
  const planText = required(port, planFile);
  const now = phaseState(planText, required(port, phaseFile), phase);
  const done = completedIds(now);
  const completedSince = (sha) => {
    const before = completedIds(phaseState(port.atRev(sha, planFile) ?? '', port.atRev(sha, phaseFile) ?? '', phase));
    return now.cards.filter((card) => done.includes(card.id) && !before.includes(card.id));
  };
  const record = port.readRecord(slug, phase);
  const cancelled = port.standing(slug, phase);
  return nextStep({
    ...now,
    ...stepCommits(port, slug, phase),
    phase,
    lane: /^- Lane:\s*(\S+)/m.exec(planText)?.[1] ?? 'standard',
    completedSince,
    record,
    standing: cancelled === null,
    sharedOnly: cancelled?.reason === 'shared',
    openBreak: record.suite !== null && openBreak(record.suite),
    oracles: allOracles(port),
    ignoreCase: port.ignoresCase(),
  });
}

// Runs one command line of `phase-step.mjs` (the words after the script name) against `port`, and returns the exit code
// and the whole stdout and stderr text.
export function phaseStepCommand(args, port) {
  const [slug, phase, ...rest] = args;
  if (!/^[a-z0-9][a-z0-9-]*$/.test(slug ?? '') || !/^P\d{2,}$/.test(phase ?? '') || rest.length > 0) {
    return { code: 2, stdout: '', stderr: `${USAGE}\n` };
  }
  try {
    return { code: 0, stdout: `Step: ${stepOf(port, slug, phase)}\n`, stderr: '' };
  } catch (error) {
    if (!(error instanceof Stop)) throw error;
    return { code: 3, stdout: `Phase step stopped: ${error.message}\n`, stderr: '' };
  }
}
