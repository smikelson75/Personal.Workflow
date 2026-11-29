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
  // improved Cause ID -> the one new Cause this review starts for it.
  const followers = new Map();
  return {
    entries,
    followers,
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
        if (cause.state === 'improved') {
          const sentence = trace.sentence;
          entry = followerOf(record, cause, { part: cause.part, step: cause.step, sentence }, match, trace.ref, touched);
          trace.origin = cause.id;
        } else {
          entry = touched.of(cause);
          giveFields(cause, match, entry);
        }
      }
      trace.cause = entry.cause;
    }
  }
}

// The new Cause a trace to an `improved` Cause starts: same part and step, the proposal's sentence, `follows`
// the improved one. One per review and improved Cause; its outcome is the match's, else copied.
function followerOf(record, improved, trace, match, ref, touched) {
  const shared = touched.followers.get(improved.id);
  if (shared) return shared;
  const cause = newCause(idText('C', record.nextCause), trace, {
    outcome: match.outcome ?? improved.outcome,
    outcomeReason: match.outcomeReason ?? improved.outcomeReason,
    fixType: match.fixType,
    fixReason: match.fixReason,
  });
  if (!OUTCOMES.includes(cause.outcome)) throw new ReviewProblem(ref, 'new Cause needs outcome');
  if (cause.outcome === 'no action' && !isText(cause.outcomeReason)) {
    throw new ReviewProblem(ref, 'no action needs a reason');
  }
  cause.follows = improved.id;
  record.nextCause += 1;
  record.causes.push(cause);
  const entry = touched.of(cause, ref, 'new');
  touched.followers.set(improved.id, entry);
  return entry;
}

// Sets the match fields a Cause has not got yet; the first match in W order that gives one supplies it.
function giveFields(cause, match, entry) {
  for (const field of MATCH_FIELDS) {
    if (match[field] === undefined || entry.given.has(field)) continue;
    cause[field] = match[field];
    entry.given.add(field);
  }
}

// The asked Causes in asked order, each with the label W<n> reserved for it whatever its answer.
function rechecksOf(recheck, blindCount) {
  const answers = new Map(recheck.answers.map((a) => [a.id, a]));
  return recheck.asked.map((id, index) => {
    const a = answers.get(id);
    if (!a) throw new ReviewProblem(`recheck ${id}`, 'missing');
    return {
      id,
      answer: a.answer,
      effective: a.effective,
      label: `W${blindCount + index + 1}`,
      quote: a.quote,
      outcome: a.outcome,
      impact: a.impact,
    };
  });
}

// Settles each asked Cause's Recheck answer. A `seen` or `partial` one merges into the blind Observation that
// counts for its Cause, which takes the answer's outcome and quote when the answer is higher; otherwise it
// proposes the reserved W. Returns the draft rows in asked order.
function applyRechecks(record, rows, proposals, matches, touched) {
  const blinds = [...proposals];
  return rows.map((row) => {
    const cause = record.causes.find((c) => c.id === row.id);
    if (!cause) throw new ReviewProblem(`recheck ${row.id}`, 'unknown Cause');
    // An improved Cause gets no count and no answer; a seen one starts its follower.
    if (cause.state !== 'improved') touched.of(cause);
    const out = {
      id: row.id,
      answer: row.answer,
      effective: row.effective,
      label: row.label,
      mergedInto: null,
      quote: row.quote,
      outcome: row.outcome,
    };
    if (row.effective === 'no') return out;
    const blind = blinds.find((p) => p.traces.some((t) => t.cause.id === cause.id || t.origin === cause.id));
    if (!blind) {
      const target =
        cause.state === 'improved'
          ? followerOf(
              record,
              cause,
              { part: cause.part, step: cause.step, sentence: cause.description },
              matches?.causes?.[cause.id] ?? {},
              `${row.label}.1`,
              touched,
            ).cause
          : cause;
      proposals.push(recheckProposal(row, target, matches, touched.of(target), cause.id));
      return out;
    }
    const o = blind.observation;
    const impact = higherImpact(o.impact, row.impact);
    out.mergedInto = blind.label;
    if (impact !== o.impact) {
      blind.observation = {
        ...o,
        impact,
        outcomes: [...o.outcomes, row.outcome],
        quotes: [...(o.quotes ?? []), row.quote],
      };
    }
    return out;
  });
}

// The proposed W of a `seen` or `partial` Recheck answer with no blind Observation for its Cause.
// The Cause's matches entry, when there is one, gives its outcome and fix fields.
function recheckProposal(row, cause, matches, entry, matchId = cause.id) {
  const match = matches?.causes?.[matchId];
  if (match !== undefined) {
    if (match.outcome !== undefined && !OUTCOMES.includes(match.outcome)) {
      throw new ReviewProblem(`matches ${cause.id}`, 'unknown outcome');
    }
    giveFields(cause, match, entry);
  }
  return {
    label: row.label,
    observation: {
      behavior: cause.description,
      outcomes: [row.outcome],
      impact: row.impact,
      quotes: [row.quote],
      kind: null,
      missLabel: null,
      efficiency: null,
      side: null,
      handoff: null,
      area: [],
    },
    traces: [{ ref: `${row.label}.1`, k: 1, part: cause.part, step: cause.step, sentence: cause.description, cause }],
  };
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

const impactOf = (record, cause) => observationsOfCause(record, cause).map((o) => o.impact).reduce(higherImpact, null);

// The time a Cause's change reached the Harness: its earliest install that contains the change commit, else
// the tracker's commit time. Null without a change commit or a time.
export function installedAt(record, cause) {
  if (!cause.changeCommit) return null;
  const installs = (record.installs ?? [])
    .filter((i) => Array.isArray(i.contains) && i.contains.includes(cause.changeCommit))
    .map((i) => Date.parse(i.at))
    .filter((t) => !Number.isNaN(t));
  if (installs.length) return Math.min(...installs);
  const tracked = Date.parse(cause.trackerCommitAt ?? '');
  return Number.isNaN(tracked) ? null : tracked;
}

// A review is a chance for a changed Cause when its change was installed before the reviewed Conversation started.
const isChance = (record, cause, meta) => {
  const at = installedAt(record, cause);
  return at !== null && at < Date.parse(meta.start);
};

// A changed Cause: a counted Observation in a chance makes it unchanged and confirmed; a clean chance
// (asked, answered no, nothing counted) is recorded, and the second makes it improved.
function settleChanged(record, entry, meta, now, row) {
  const { cause, counted } = entry;
  if (counted) cause.impact = impactOf(record, cause) ?? cause.impact;
  if (!isChance(record, cause, meta)) return;
  if (counted) {
    cause.fixes = [...cause.fixes, { commit: cause.changeCommit, confidence: cause.confidence, result: 'unchanged', settledAt: now }];
    cause.state = 'confirmed';
    cause.changeCommit = null;
    cause.trackerCommitAt = null;
    cause.confidence = null;
    cause.chances = [];
    entry.steps = ['unchanged', 'confirmed'];
    return;
  }
  if (row?.effective !== 'no') return;
  cause.chances = [...cause.chances, { conversation: conversationKey(meta), answer: 'no', at: now }];
  if (cause.chances.length < 2) return;
  cause.state = 'improved';
  cause.fixes = [...cause.fixes, { commit: cause.changeCommit, confidence: cause.confidence, result: 'improved', settledAt: now }];
  entry.steps = ['improved'];
  entry.why = '2 clean chances';
}

// Applies Impact and state to a Cause that counted an Observation.
function settle(record, entry, meta, now, row) {
  const { cause, counted } = entry;
  if (cause.state === 'changed') return settleChanged(record, entry, meta, now, row);
  if (!counted) return;
  const all = observationsOfCause(record, cause);
  cause.impact = impactOf(record, cause) ?? cause.impact;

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

// Appends this Conversation's answer to each Cause that counted an Observation (its `seen` or `partial`
// answer, else `seen`) and to each asked Cause that counted nothing (`no`).
function recordAnswers(touched, rows, meta, now) {
  const byId = new Map(rows.map((r) => [r.id, r]));
  for (const entry of touched.entries.values()) {
    const row = byId.get(entry.cause.id);
    let answer;
    if (entry.counted) {
      answer = row && ['seen', 'partial'].includes(row.effective) ? row.effective : 'seen';
    } else if (row) {
      answer = 'no';
    } else {
      continue;
    }
    entry.cause.answers = [...(entry.cause.answers ?? []), { conversation: conversationKey(meta), answer, at: now }];
  }
}

// A watching Cause whose last 3 answers are all `no` is dismissed as not recurring.
function dismissNotRecurring(entry) {
  const { cause } = entry;
  const last = (cause.answers ?? []).slice(-3);
  if (cause.state !== 'watching' || last.length < 3 || !last.every((a) => a.answer === 'no')) return;
  cause.state = 'dismissed';
  cause.dismissed = { reason: 'not recurring', name: null };
  entry.why = 'not recurring';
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
// `observations` are the locked report's, `matches` is matches.json, `recheck` is {asked: [ID], answers}
// from the Recheck (answers are the locked rows), and `locate(quote)` returns {line, agentLog} or null.
// Returns {problem: {where, problem}} when the review cannot be applied.
export function reviewRecord({ record: given, meta, observations, matches, recheck = { asked: [], answers: [] }, now, locate }) {
  const record = structuredClone(given);
  for (const key of ['handoffs', 'observations', 'causes', 'installs']) record[key] ??= [];
  record.deep ??= {};
  record.nextObservation ??= 1;
  record.nextCause ??= 1;

  const touched = tracker();
  const proposals = proposalsOf(observations, matches);
  let rechecks = [];
  try {
    resolveTraces(record, proposals, touched);
    rechecks = applyRechecks(record, rechecksOf(recheck, observations.length), proposals, matches, touched);
    recordObservations(record, proposals, meta, now, locate, touched);
    recordAnswers(touched, rechecks, meta, now);
    const rowOf = new Map(rechecks.map((r) => [r.id, r]));
    for (const entry of touched.entries.values()) settle(record, entry, meta, now, rowOf.get(entry.cause.id));
    for (const entry of touched.entries.values()) dismissNotRecurring(entry);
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
    recheck: rechecks,
    causes: [...touched.entries.values()].map(causeState),
    handoffs,
    deep: { skill: meta.skill, key },
  };
}
