// Every decision of `landing-checks.mjs`: the facts of each Phase completed on the Working Branch, and the final-check
// lines. No file, Git, or process access: the repository and the local records are read only through the `port` object
// that the caller passes. products() -> `{ slug, completed }` of each modified Product; chain() -> the first-parent
// commits of HEAD, newest first; read(path) -> text or null; readRecord(slug, phase).
import { finalLines, gateEnabled } from './landing-checks-core.mjs';
import { lateFixCards } from './late-fix-core.mjs';

const USAGE = 'usage: node landing-checks.mjs';

// The index of a commit in the chain, or -1 when it is absent.
const indexIn = (chain, sha) => (typeof sha === 'string' ? chain.indexOf(sha) : -1);

// One Phase's facts for the checks: its Plan lane, whether its Gate has a mutation step, its Late Fix Cards, and its
// record with the positions of the step head and of the late measurement.
function recordOf(port, { slug, phase, chain }) {
  const phaseFile = `.workflow/plans/${slug}/phase-${String(Number(phase.slice(1))).padStart(2, '0')}.md`;
  const planText = port.read(`.workflow/plans/${slug}/plan.md`) ?? '';
  const phaseText = port.read(phaseFile) ?? '';
  const lane = /^- Lane:[ \t]*(\S+)/m.exec(planText)?.[1] ?? null;
  const gate = /^[ \t]+- mutation:[ \t]*(.*?)[ \t]*$/m.exec(phaseText)?.[1] ?? '';
  const state = port.readRecord(slug, phase);
  return {
    slug,
    lane,
    enabled: gateEnabled(gate),
    cards: lateFixCards(phaseText).map((card) => card.id),
    state,
    headAt: indexIn(chain, state.mutation?.head),
    measuredAt: indexIn(chain, state.late?.measured),
  };
}

function landingLines(port) {
  const products = port.products().filter((product) => product.completed.length > 0);
  if (products.length === 0) return [];
  const chain = port.chain();
  const records = products.flatMap(({ slug, completed }) =>
    completed.map((phase) => recordOf(port, { slug, phase, chain })),
  );
  return finalLines({ multi: products.length > 1, records });
}

// Runs one command line of `landing-checks.mjs` (the words after the script name) against `port`, and returns the exit
// code and the whole stdout and stderr text.
export function landingCommand(args, port) {
  if (args.length > 0) return { code: 2, stdout: '', stderr: `${USAGE}\n` };
  let lines;
  try {
    lines = landingLines(port);
  } catch (err) {
    lines = [`Final checks: not available - ${err.message.replace(/\s+/g, ' ').trim()}`];
  }
  return { code: 0, stdout: lines.map((line) => `${line}\n`).join(''), stderr: '' };
}
