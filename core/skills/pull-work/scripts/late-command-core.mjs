// Every decision of `late-fix.mjs`: the next `Late Fix` round, and what the `Late Fix`es did since a commit. No file,
// Git, or process access: the repository and the local record are read only through the `port` object that the caller
// passes. read(path) -> text or null; readRecord(slug, phase); mergedPhase(slug, phase) -> the phase file at the newest
// merge of `main`, or ''; head() -> the sha of HEAD or null.
import { breakLines } from './gate-suites-core.mjs';
import { isLateFixCommit, lateFixCards, roundsUsed } from './late-fix-core.mjs';
import { completedIds, phaseRows, sliceRows } from './plan-rows-core.mjs';

const USAGE = 'usage: node late-fix.mjs open <slug> <PNN> [--finding]';
const PLANS = '.workflow/plans';
const MAX_ROUNDS = 3;

// A stop (exit 3) or a Stall (exit 5): one line for stdout.
class LateStop extends Error {
  constructor(code, line) {
    super(line);
    this.code = code;
  }
}

const stopped = (reason) => new LateStop(3, `Late Fix stopped: ${reason}`);

// The IDs of the completed `Late Fix` Cards, from the texts of a plan and its phase file.
function completedFixes(planText, phaseText, phase) {
  const cards = lateFixCards(phaseText);
  const rows = sliceRows(planText, phase);
  const phaseCompleted = phaseRows(planText).get(phase) === 'completed';
  const done = completedIds({ rows, cards, phaseCompleted });
  return cards.map((card) => card.id).filter((id) => done.includes(id));
}

// What the `Late Fix`es did after a start commit: their `commits`, each with its `card`, and the IDs of the Cards
// `completed` since then. `commits` are the first-parent commits after it; `before` and `now` are
// `{ planText, phaseText }` at the start commit and in the working tree, with '' for a missing text.
export function lateChanges({ slug, phase, commits, before, now }) {
  const cards = lateFixCards(now.phaseText).map((card) => ({ ...card, slug }));
  const earlier = completedFixes(before.planText, before.phaseText, phase);
  return {
    commits: commits.flatMap((commit) => {
      const card = cards.find((candidate) => isLateFixCommit(commit, [candidate]));
      return card === undefined ? [] : [{ ...commit, card }];
    }),
    completed: completedFixes(now.planText, now.phaseText, phase).filter((id) => !earlier.includes(id)),
  };
}

function open(port, { slug, phase, finding }) {
  const phaseFile = `${PLANS}/${slug}/phase-${phase.slice(1)}.md`;
  const phaseText = port.read(phaseFile);
  if (phaseText === null) throw stopped(`missing ${phaseFile}`);
  const { suite } = port.readRecord(slug, phase);
  const lines = suite === null ? [] : breakLines(suite);
  if (!finding && lines.length === 0) throw stopped('no open break');
  const used = roundsUsed(phaseText, port.mergedPhase(slug, phase));
  if (used >= MAX_ROUNDS) {
    throw new LateStop(
      5,
      `Stall: late fixes did not converge after ${MAX_ROUNDS} rounds - ${lines.length} breaks remain`,
    );
  }
  const head = port.head();
  if (head === null) throw stopped('cannot read HEAD from git');
  return [`Late Fix round: ${used + 1} of ${MAX_ROUNDS}`, `Pre-fix: ${head}`, ...lines];
}

// Runs one command line of `late-fix.mjs` (the words after the script name) against `port`, and returns the exit code
// and the whole stdout and stderr text.
export function lateCommand(args, port) {
  const [verb, slug, phase, ...rest] = args;
  const finding = rest.length === 1 && rest[0] === '--finding';
  const valid =
    verb === 'open' &&
    /^[a-z0-9][a-z0-9-]*$/.test(slug ?? '') &&
    /^P\d{2,}$/.test(phase ?? '') &&
    (rest.length === 0 || finding);
  if (!valid) return { code: 2, stdout: '', stderr: `${USAGE}\n` };
  try {
    return { code: 0, stdout: `${open(port, { slug, phase, finding }).join('\n')}\n`, stderr: '' };
  } catch (error) {
    if (!(error instanceof LateStop)) throw error;
    return { code: error.code, stdout: `${error.message}\n`, stderr: '' };
  }
}
