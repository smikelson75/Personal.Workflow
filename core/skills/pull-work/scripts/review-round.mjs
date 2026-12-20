// Review round counter: tells /pull-work whether the next Review is a sweep or a re-review, and opens the next fix round.
// Read-only: it reads the phase file, writes nothing, and runs no git.
// Exit 0: result lines. Exit 2: usage on stderr. Exit 3: stop line. Exit 5: Stall line.
// Usage: node review-round.mjs <status <slug> <PNN>|open <slug> <PNN> <findings>>   (run from the repository root)
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const USAGE = 'usage: node review-round.mjs <status <slug> <PNN>|open <slug> <PNN> <findings>>';
export const MAX_ROUNDS = 5;
const CARD_HEAD = /^## (S\d+) - (.*)$/;
const ROUND_TITLE = /^Review round (\d+) fix: /;
const STOP_TITLE = /^Review (stopped: |stalled after 5 fix rounds)/;
const PRE_FIX = /^- \*\*Pre-fix:\*\*\s*`?([^\s`]+)`?\s*$/;

// A stop (exit 3) or a Stall (exit 5): one line for stdout.
class RoundStop extends Error {
  constructor(code, line) {
    super(line);
    this.code = code;
  }
}

const stopped = (reason) => new RoundStop(3, `Review round stopped: ${reason}`);

// Every `## S<n> - <title>` Card with the lines that follow it.
export function parseCards(text) {
  const cards = [];
  for (const line of text.split(/\r?\n/)) {
    const head = CARD_HEAD.exec(line);
    if (head !== null) cards.push({ id: head[1], title: head[2], body: '' });
    else if (cards.length > 0) {
      const last = cards[cards.length - 1];
      last.body += `${last.body === '' ? '' : '\n'}${line}`;
    }
  }
  return cards;
}

// The highest Review round after the last stop Card, and the Pre-fix of that round's first Card.
export function roundState(text) {
  const cards = parseCards(text);
  let start = 0;
  cards.forEach((card, index) => {
    if (STOP_TITLE.test(card.title)) start = index + 1;
  });
  const rounds = cards
    .slice(start)
    .map((card) => ({ card, n: Number(ROUND_TITLE.exec(card.title)?.[1]) }))
    .filter((entry) => !Number.isNaN(entry.n));
  const round = rounds.reduce((max, entry) => Math.max(max, entry.n), 0);
  if (round === 0) return { round: 0, preFix: null };
  const first = rounds.find((entry) => entry.n === round).card;
  const line = first.body.split(/\r?\n/).map((l) => PRE_FIX.exec(l)).find((m) => m !== null);
  if (line === undefined) throw stopped(`round ${round} has no Pre-fix`);
  return { round, preFix: line[1] };
}

function readPhase(slug, phase) {
  const path = `.workflow/plans/${slug}/phase-${phase.slice(1)}.md`;
  try {
    return readFileSync(path, 'utf8');
  } catch {
    throw stopped(`missing ${path}`);
  }
}

function lines(verb, slug, phase, findings) {
  const { round, preFix } = roundState(readPhase(slug, phase));
  if (verb === 'status') {
    return round === 0 ? ['Review: sweep'] : [`Review: refix ${preFix}`, `Review round: ${round} of ${MAX_ROUNDS}`];
  }
  if (round >= MAX_ROUNDS) {
    throw new RoundStop(5, `Stall: review did not converge after ${MAX_ROUNDS} fix rounds - ${findings} findings remain`);
  }
  return [`Review round: ${round + 1} of ${MAX_ROUNDS}`];
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  const [verb, slug, phase, findings] = argv;
  const common = /^[a-z0-9][a-z0-9-]*$/.test(slug ?? '') && /^P\d{2,}$/.test(phase ?? '');
  const ok =
    common && ((verb === 'status' && argv.length === 3) || (verb === 'open' && argv.length === 4 && /^[1-9]\d*$/.test(findings)));
  if (!ok) {
    process.stderr.write(`${USAGE}\n`);
    process.exitCode = 2;
  } else {
    try {
      process.stdout.write(`${lines(verb, slug, phase, findings).join('\n')}\n`);
    } catch (err) {
      if (err instanceof RoundStop) {
        process.stdout.write(`${err.message}\n`);
        process.exitCode = err.code;
      } else {
        process.stderr.write(`${err.message}\n`);
        process.exitCode = 1;
      }
    }
  }
}
