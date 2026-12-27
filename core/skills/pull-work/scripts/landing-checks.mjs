// Landing checks: prints the final-check lines of R207 for the Working Branch from the local records. Read-only.
// Exit 0: lines on stdout, or none. Exit 2: usage on stderr.
// Usage: node landing-checks.mjs   (run from the repository root)
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { finalLines, gateEnabled } from './landing-checks-core.mjs';
import { lateFixCards } from './late-fix-core.mjs';
import { modifiedProducts, productState } from './land.mjs';
import { readRecord } from './phase-record.mjs';

const USAGE = 'usage: node landing-checks.mjs';

// The text of a file, or '' when it cannot be read.
function readText(path) {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return '';
  }
}

// The first-parent commits of HEAD, newest first.
function chainOfHead() {
  const res = spawnSync('git', ['rev-list', '--first-parent', 'HEAD'], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (res.status !== 0) throw new Error(`git rev-list failed: ${res.stderr.trim()}`);
  return res.stdout.split(/\r?\n/).filter((sha) => sha !== '');
}

// The index of a commit in the chain, or -1 when it is absent.
const indexIn = (chain, sha) => (typeof sha === 'string' ? chain.indexOf(sha) : -1);

// One Phase's facts for the checks: its Plan lane, whether its Gate has a mutation step, its Late Fix Cards, and its
// record with the positions of the step head and of the late measurement.
function recordOf(slug, phase, chain) {
  const phaseFile = `.workflow/plans/${slug}/phase-${String(Number(phase.slice(1))).padStart(2, '0')}.md`;
  const planText = readText(`.workflow/plans/${slug}/plan.md`);
  const phaseText = readText(phaseFile);
  const lane = /^- Lane:[ \t]*(\S+)/m.exec(planText)?.[1] ?? null;
  const gate = /^[ \t]+- mutation:[ \t]*(.*?)[ \t]*$/m.exec(phaseText)?.[1] ?? '';
  const state = readRecord(slug, phase);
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

function landingLines() {
  const products = modifiedProducts()
    .map(productState)
    .filter((product) => product.completed.length > 0);
  if (products.length === 0) return [];
  const chain = chainOfHead();
  const records = products.flatMap(({ slug, completed }) => completed.map((phase) => recordOf(slug, phase, chain)));
  return finalLines({ multi: products.length > 1, records });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length > 2) {
    process.stderr.write(`${USAGE}\n`);
    process.exitCode = 2;
  } else {
    let lines;
    try {
      lines = landingLines();
    } catch (err) {
      lines = [`Final checks: not available - ${err.message.replace(/\s+/g, ' ').trim()}`];
    }
    process.stdout.write(lines.map((line) => `${line}\n`).join(''));
  }
}
