// The lifecycle of Observations and Causes in a format 2 Review Record. Pure: no files, no clock;
// `now` and the quote lookup are passed in, and the given record is never changed.
import { higherImpact } from './lock.mjs';

export const OUTCOMES = ['part change', 'Developer note', 'no action'];
export const FIX_TYPES = ['check or script', 'clarified rule', 'removed rule', 'new prose'];

const MATCH_FIELDS = ['outcome', 'outcomeReason', 'fixType', 'fixReason'];
const NEW_MATCH = /^new(:.+)?$/;
const STAYS_DISMISSED = ['model habit', 'Harness limit'];

export const idText = (prefix, number) => `${prefix}${String(number).padStart(2, '0')}`;

export const conversationKey = (meta) => `${meta.harness}:${meta.conversation}`;

const isText = (v) => typeof v === 'string' && v.length > 0;

function localDate(iso) {
  const d = new Date(iso);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// A review that cannot be applied; `where` names the match key or Cause at fault.
class ReviewProblem extends Error {
  constructor(where, problem) {
    super(`${where}: ${problem}`);
    this.where = where;
    this.problem = problem;
  }
}

function newCause(id, trace, match) {
  return {
    id,
    part: trace.part,
    step: trace.step,
    description: trace.sentence,
    state: 'watching',
    impact: null,
    observations: [],
    outcome: match.outcome,
    outcomeReason: match.outcomeReason ?? null,
    fixType: match.fixType ?? null,
    fixReason: match.fixReason ?? null,
    dismissed: null,
    answers: [],
    changeCommit: null,
    trackerCommitAt: null,
    confidence: null,
    chances: [],
    fixes: [],
    gapArea: null,
    follows: null,
  };
}

// One proposal per Observation in W order, each with its traces keyed `W<n>.<k>`.
function proposalsOf(observations, matches) {
  return observations.map((o) => ({
    label: o.id,
    observation: o,
    traces: (o.causes ?? []).map((c, k) => {
      const ref = `${o.id}.${k + 1}`;
      return { ref, k: k + 1, part: c.part, step: c.step, sentence: c.sentence, match: matches?.causes?.[ref] };
    }),
  }));
}

// The review's view of the Causes it touches: id -> {cause, ref, before, steps, why, counted}.
function tracker() {
  const entries = new Map();
  return {
    entries,
    of(cause, ref = cause.id, before = cause.state) {
      if (!entries.has(cause.id)) {
        entries.set(cause.id, { cause, ref, before, steps: [], why: null, counted: null, given: new Set() });
      }
      return entries.get(cause.id);
    },
  };
}

// Sets `trace.cause` for every trace: an existing Cause by its ID, or a new one (shared per `new:<key>`).
function resolveTraces(record, proposals, touched) {
  const keyed = new Map();
  for (const proposal of proposals) {
    for (const trace of proposal.traces) {
      const where = `matches ${trace.ref}`;
      const match = trace.match;
      if (!match || typeof match !== 'object') throw new ReviewProblem(where, 'missing');
      if (match.outcome !== undefined && !OUTCOMES.includes(match.outcome)) {
        throw new ReviewProblem(where, 'unknown outcome');
      }
      let entry;
      if (typeof match.match === 'string' && NEW_MATCH.test(match.match)) {
        entry = keyed.get(match.match);
        if (!entry) {
          if (!OUTCOMES.includes(match.outcome)) throw new ReviewProblem(where, 'new Cause needs outcome');
          if (match.outcome === 'no action' && !isText(match.outcomeReason)) {
            throw new ReviewProblem(where, 'no action needs a reason');
          }
          const cause = newCause(idText('C', record.nextCause), trace, match);
          record.nextCause += 1;
          record.causes.push(cause);
          entry = touched.of(cause, trace.ref, 'new');
          if (match.match !== 'new') keyed.set(match.match, entry);
        }
      } else {
        const cause = record.causes.find((c) => c.id === match.match);
        if (!cause) throw new ReviewProblem(where, `unknown Cause ${match.match}`);
        entry = touched.of(cause);
        // The first match in W order that gives a field supplies it.
        for (const field of MATCH_FIELDS) {
          if (match[field] === undefined || entry.given.has(field)) continue;
          cause[field] = match[field];
          entry.given.add(field);
        }
      }
      trace.cause = entry.cause;
    }
  }
}

function observationRecord(id, proposal, meta, now, locate) {
  const o = proposal.observation;
  const quotes = o.quotes ?? [];
  let found = null;
  for (const q of quotes) {
    found = locate(q);
    if (found) break;
  }
  return {
    id,
    skill: meta.skill,
    harness: meta.harness,
    conversation: meta.conversation,
    time: quotes[0]?.time ?? null,
    position: found?.line ?? null,
    agentLog: found?.agentLog ?? null,
    description: o.behavior,
    outcomes: o.outcomes,
    impact: o.impact,
    kind: o.kind ?? null,
    missLabel: o.missLabel ?? null,
    efficiency: o.efficiency ?? null,
    side: o.side ?? null,
    handoff: o.handoff ?? null,
    askingSkill: o.handoff?.writingSkill ?? null,
    area: o.area ?? [],
    causes: [...new Set(proposal.traces.map((t) => t.cause.id))],
    recordedAt: now,
  };
}

// Records each proposal in W order. A Cause counts only the first Observation of the review.
function recordObservations(record, proposals, meta, now, locate, touched) {
  return proposals.map((proposal) => {
    const observation = observationRecord(idText('O', record.nextObservation), proposal, meta, now, locate);
    record.nextObservation += 1;
    record.observations.push(observation);
    proposal.id = observation.id;
    for (const causeId of observation.causes) {
      const entry = touched.entries.get(causeId);
      if (entry.counted) continue;
      entry.counted = observation;
      entry.cause.observations = [...(entry.cause.observations ?? []), observation.id];
    }
    return observation;
  });
}

const observationsOfCause = (record, cause) =>
  (cause.observations ?? []).map((id) => record.observations.find((o) => o.id === id)).filter(Boolean);

// Applies Impact and state to a Cause that counted an Observation.
function settle(record, entry) {
  const { cause, counted } = entry;
  if (!counted) return;
  const all = observationsOfCause(record, cause);
  cause.impact = all.map((o) => o.impact).reduce(higherImpact, null) ?? cause.impact;

  if (cause.state === 'dismissed') {
    if (STAYS_DISMISSED.includes(cause.dismissed?.reason)) return;
    cause.state = 'watching';
    cause.dismissed = null;
  }
  if (cause.state === 'watching' && (counted.impact === 'Critical' || cause.observations.length >= 2)) {
    cause.state = 'confirmed';
  }
  if (cause.state !== 'confirmed' || entry.before === 'confirmed') return;
  entry.why = all.some((o) => o.impact === 'Critical') ? 'Critical' : `${cause.observations.length} Observations`;
  if (cause.outcome === 'part change' && !(FIX_TYPES.includes(cause.fixType) && isText(cause.fixReason))) {
    throw new ReviewProblem(entry.ref, 'part change needs Fix type and reason');
  }
}

// Marks every Handoff of the Conversation reviewed; returns their IDs.
function reviewHandoffs(record, meta, now) {
  return (meta.handoffs ?? []).map(({ writingSkill, artifact }) => {
    const id = `${writingSkill}:${artifact}`;
    const index = record.handoffs.findIndex((h) => h.id === id);
    const entry = {
      id,
      writingSkill,
      usingSkill: meta.skill,
      artifact,
      state: 'reviewed',
      writtenAt: record.handoffs[index]?.writtenAt ?? null,
      reviewedAt: now,
      conversation: conversationKey(meta),
    };
    if (index < 0) record.handoffs.push(entry);
    else record.handoffs[index] = entry;
    return id;
  });
}

// The state line parts of one touched Cause: `<ref> <before> -> <steps...> (<why>)`.
function causeState(entry) {
  const { cause, ref, before, why, steps } = entry;
  return {
    ref,
    id: cause.id,
    before,
    after: cause.state,
    steps: steps.length ? steps : [cause.state],
    why,
    impact: cause.impact,
    count: (cause.observations ?? []).length,
  };
}

// The would-be Review Record of one approved review, with what the review shows.
// `observations` are the locked report's, `matches` is matches.json, and `locate(quote)` returns
// {line, agentLog} or null. Returns {problem: {where, problem}} when the review cannot be applied.
export function reviewRecord({ record: given, meta, observations, matches, now, locate }) {
  const record = structuredClone(given);
  for (const key of ['handoffs', 'observations', 'causes', 'installs']) record[key] ??= [];
  record.deep ??= {};
  record.nextObservation ??= 1;
  record.nextCause ??= 1;

  const touched = tracker();
  const proposals = proposalsOf(observations, matches);
  try {
    resolveTraces(record, proposals, touched);
    recordObservations(record, proposals, meta, now, locate, touched);
    for (const entry of touched.entries.values()) settle(record, entry);
  } catch (err) {
    if (err instanceof ReviewProblem) return { problem: { where: err.where, problem: err.problem } };
    throw err;
  }

  const handoffs = reviewHandoffs(record, meta, now);
  const key = conversationKey(meta);
  record.deep[meta.skill] = { ...record.deep[meta.skill], [key]: { date: localDate(now), path: null } };

  return {
    record,
    proposals,
    causes: [...touched.entries.values()].map(causeState),
    handoffs,
    deep: { skill: meta.skill, key },
  };
}
