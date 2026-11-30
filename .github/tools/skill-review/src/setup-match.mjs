// Matches the hand reviews that setup reads (`findings.json` `reviews`) to local Conversations (R78).
import { parseLine, splitLines } from './logs.mjs';
import { claudeSkillStart, copilotSkillStart, segmentUses } from './uses.mjs';

const SKILL = 'incubate';
const MIN_ID_PREFIX = 8;
const MAX_START_GAP_MS = 300 * 1000;
const START_OF = { 'Copilot CLI': copilotSkillStart, 'Claude Code': claudeSkillStart };

const isText = (value) => typeof value === 'string' && value.trim() !== '';

// A document heading without its `#` marks; lines inside a code fence are not headings.
function headingsOf(document) {
  const headings = new Set();
  let fenced = false;
  for (const line of splitLines(document)) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    const m = fenced ? null : /^#{1,6}\s+(.*)$/.exec(line);
    if (m) headings.add(m[1].trim());
  }
  return headings;
}

function isDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
}

// The first problem in the reviews list as {where, problem}, or null.
export function reviewProblem(reviews, document) {
  const headings = headingsOf(document);
  const labels = new Set();
  for (const [i, review] of reviews.entries()) {
    const at = `reviews.${i + 1}`;
    const bad = (field, problem) => ({ where: `${at}.${field}`, problem });
    if (review === null || typeof review !== 'object' || Array.isArray(review)) return { where: at, problem: 'not an object' };
    if (!isText(review.label)) return bad('label', 'needs text');
    if (labels.has(review.label)) return bad('label', 'already used');
    labels.add(review.label);
    if (!headings.has(review.heading)) return bad('heading', 'not a heading of the hand reviews');
    if ((review.conversation ?? null) !== null && typeof review.conversation !== 'string') return bad('conversation', 'needs text or null');
    if ((review.start ?? null) !== null && (typeof review.start !== 'string' || Number.isNaN(Date.parse(review.start)))) {
      return bad('start', 'needs a time or null');
    }
    if ((review.date ?? null) !== null && !isDate(review.date)) return bad('date', 'needs YYYY-MM-DD or null');
  }
  return null;
}

// True when a use of the skill starts within the allowed gap of `time` (milliseconds).
function usedNear(conv, time) {
  return segmentUses(conv, START_OF[conv.harness]).some((use) => {
    if (use.skill !== SKILL) return false;
    const at = Date.parse(parseLine(conv.lines[use.start - 1])?.timestamp);
    return Math.abs(at - time) <= MAX_START_GAP_MS;
  });
}

// The Conversations a review points to, or null when it names neither an ID nor a start time.
function candidatesOf(review, convs) {
  const id = review.conversation ?? '';
  if (id.length >= MIN_ID_PREFIX) return convs.filter((c) => c.id.toLowerCase().startsWith(id.toLowerCase()));
  if ((review.start ?? null) === null) return null;
  const time = Date.parse(review.start);
  return convs.filter((c) => usedNear(c, time));
}

// Per review, in order: {review, conv, key} for the one Conversation it matches, else {review, reason}.
// A Conversation belongs to the first review that matches it.
export function matchReviews(reviews, convs) {
  const owners = new Map();
  return reviews.map((review) => {
    const found = candidatesOf(review, convs);
    const unmatched = (reason) => ({ review, reason: `${review.label} ${reason}` });
    if (found === null) return unmatched('no Conversation ID or start time');
    if (!found.length) return unmatched('no Conversation matches');
    if (found.length > 1) return unmatched(`${found.length} Conversations match`);
    const [conv] = found;
    const key = `${conv.harness}:${conv.id}`;
    if (owners.has(key)) return unmatched(`matches the same Conversation as ${owners.get(key)}`);
    owners.set(key, review.label);
    return { review, conv, key };
  });
}
