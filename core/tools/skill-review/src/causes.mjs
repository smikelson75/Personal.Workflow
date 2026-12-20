// The lifecycle of Observations and Causes in a format 2 Review Record. Pure: no files, no clock;
// `now` and the quote lookup are passed in, and the given record is never changed.
import { higherImpact } from './lock.mjs';
import { ReviewProblem, checkShape, observationChanges, recheckChange, replacedTraces } from './changes.mjs';
import { STE_BEHAVIOR, STE_FIX, STE_OUTCOME, STE_SENTENCE, STE_SKILL, STE_STEP } from './ste.mjs';

export const OUTCOMES = ['part change', 'Developer note', 'no action'];
export const FIX_TYPES = ['check or script', 'clarified rule', 'removed rule', 'new prose'];

const MATCH_FIELDS = ['outcome', 'outcomeReason', 'fixType', 'fixReason'];
const NEW_MATCH = /^new(:.+)?$/;
const STAYS_DISMISSED = ['model habit', 'Harness limit'];
const PROPOSED = ['seen', 'partial'];

export const idText = (prefix, number) => `${prefix}${String(number).padStart(2, '0')}`;

export const conversationKey = (meta) => `${meta.harness}:${meta.conversation}`;

const isText = (v) => typeof v === 'string' && v.length > 0;

function localDate(iso) {
  const d = new Date(iso);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function newCause(id, trace, match) {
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
      return { ref, key: ref, k: k + 1, part: c.part, step: c.step, sentence: c.sentence, match: matches?.causes?.[ref] };
    }),
  }));
}

// The review's view of the Causes it touches: id -> {cause, ref, before, steps, why, counted}.
function tracker() {
  const entries = new Map();
  // improved Cause ID -> the one new Cause this review starts for it.
  const followers = new Map();
  // `new:<key>` -> the one new Cause the whole review gives that key, blind and Recheck proposals alike.
  const keyed = new Map();
  return {
    entries,
    followers,
    keyed,
    of(cause, ref = cause.id, before = cause.state) {
      if (!entries.has(cause.id)) {
        entries.set(cause.id, { cause, ref, before, steps: [], why: null, counted: null, given: new Set() });
      }
      return entries.get(cause.id);
    },
  };
}

// The checks every matches entry read from matches.json gets, under the key it was read from (`W<n>.<k>` or a
// Recheck `C<nn>`). A trace from a Developer change has no key; it gets only the outcome and Fix type checks.
function checkMatch(trace, where) {
  const match = trace.match;
  if (match.outcome !== undefined && !OUTCOMES.includes(match.outcome)) throw new ReviewProblem(where, 'unknown outcome');
  if (match.fixType !== undefined && match.fixType !== null && !FIX_TYPES.includes(match.fixType)) {
    throw new ReviewProblem(where, 'unknown Fix type');
  }
  if (trace.key !== undefined && match.dismiss !== undefined) {
    throw new ReviewProblem(where, 'dismiss belongs in changes.json');
  }
}

// An existing Cause whose outcome or fix fields a match changes must stay valid after the change.
function checkCauseFields(cause, match, where) {
  if ((match.outcome !== undefined || match.outcomeReason !== undefined) && cause.outcome === 'no action' && !isText(cause.outcomeReason)) {
    throw new ReviewProblem(where, 'no action needs a reason');
  }
  const fixGiven = match.outcome !== undefined || match.fixType !== undefined || match.fixReason !== undefined;
  const confirmed = cause.state === 'confirmed' || cause.state === 'changed';
  if (fixGiven && confirmed && cause.outcome === 'part change' && !(FIX_TYPES.includes(cause.fixType) && isText(cause.fixReason))) {
    throw new ReviewProblem(where, 'part change needs Fix type and reason');
  }
}

// Sets `trace.cause` for every trace: an existing Cause by its ID, or a new one (shared per `new:<key>`).
// `trace.matched` is set to the existing Cause a trace names, before any `improved` follow-up.
function resolveTraces(record, proposals, touched) {
  const keyed = touched.keyed;
  for (const proposal of proposals) {
    for (const trace of proposal.traces) {
      const where = `matches ${trace.key ?? trace.ref}`;
      const match = trace.match;
      if (!match || typeof match !== 'object') throw new ReviewProblem(where, 'missing');
      checkMatch(trace, where);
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
        trace.matched = cause;
        if (cause.state === 'improved') {
          entry = followerOf(record, cause, { part: cause.part, step: cause.step, sentence: trace.sentence }, match, trace.ref, touched);
        } else {
          entry = touched.of(cause);
          giveFields(cause, match, entry);
          checkCauseFields(cause, match, where);
        }
      }
      if (match.dismiss) dismissCause(entry, match.dismiss, trace.ref);
      trace.cause = entry.cause;
    }
  }
}

// When the Observation has a side, each Cause its trace resolves to must have the trace's part: an existing Cause
// it names, or a new Cause shared by `new:<key>`. Health and Recheck Observations have no side and match any part.
function checkSides(proposals) {
  for (const proposal of proposals) {
    const side = proposal.observation.side;
    if (!side) continue;
    for (const trace of proposal.traces) {
      if (trace.matched && trace.matched.part !== trace.part) {
        throw new ReviewProblem(`matches ${trace.key ?? trace.ref}`, `Cause ${trace.matched.id} is not on side ${side}`);
      }
      const key = trace.match?.match;
      if (typeof key === 'string' && NEW_MATCH.test(key) && trace.cause && trace.cause.part !== trace.part) {
        const where = trace.key !== undefined ? `matches ${trace.key}` : `changes ${proposal.label}`;
        throw new ReviewProblem(where, `${key} is not on side ${side}`);
      }
    }
  }
}

// A Developer dismissal: only a new, watching, or confirmed Cause. It becomes dismissed and still counts.
function dismissCause(entry, dismiss, ref) {
  const state = entry.before;
  if (!['new', 'watching', 'confirmed'].includes(state)) {
    const article = /^[aeiou]/.test(state) ? 'an' : 'a';
    throw new ReviewProblem(`changes ${ref.split('.')[0]}`, `cannot dismiss ${article} ${state} Cause`);
  }
  entry.cause.state = 'dismissed';
  entry.cause.dismissed = { reason: dismiss.reason, name: dismiss.name };
  entry.why = `${dismiss.reason}: ${dismiss.name}`;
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

// The asked Causes in asked order, each with the label W<n> reserved for it whatever its answer. A Developer
// change sets the effective answer; its lines go to `developer`.
function rowsOf(recheck, blindCount, changes, developer) {
  const answers = new Map(recheck.answers.map((a) => [a.id, a]));
  for (const key of Object.keys(changes)) {
    if (!recheck.asked.includes(key)) throw new ReviewProblem(`changes ${key}`, 'unknown');
  }
  return recheck.asked.map((id, index) => {
    const a = answers.get(id);
    if (!a) throw new ReviewProblem(`recheck ${id}`, 'missing');
    let row = {
      id,
      answer: a.answer,
      effective: a.effective,
      label: `W${blindCount + index + 1}`,
      quote: a.quote,
      outcome: a.outcome,
      impact: a.impact,
    };
    if (changes[id]) {
      const changed = recheckChange(row, changes[id]);
      row = changed.row;
      developer.push(...changed.lines);
    }
    return row;
  });
}

// The proposed W of a `seen` or `partial` Recheck answer, traced to its asked Cause. The Cause's matches entry,
// when there is one, gives its outcome and fix fields.
function recheckProposal(row, cause, matches) {
  return {
    label: row.label,
    observation: {
      behavior: cause.description,
      outcomes: [row.outcome],
      impact: row.impact,
      quotes: row.quote ? [row.quote] : [],
      kind: null,
      missLabel: null,
      efficiency: null,
      side: null,
      handoff: null,
      area: [],
    },
    traces: [
      {
        ref: `${row.label}.1`,
        key: row.id,
        k: 1,
        part: cause.part,
        step: cause.step,
        sentence: cause.description,
        match: { ...(matches?.causes?.[row.id] ?? {}), match: row.id },
      },
    ],
  };
}

function observationRecord(id, proposal, meta, now, locate, pairsOf) {
  const o = proposal.observation;
  const quotes = o.quotes ?? [];
  let found = null;
  for (const q of quotes) {
    found = locate(q);
    if (found) break;
  }
  const ranOn = pairsOf(o.ranOnQuotes ?? o.quotes ?? []);
  return {
    id,
    skill: o.skill ?? meta.skill,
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
    ...(o.change ? { change: o.change } : {}),
    causes: [...new Set(proposal.traces.map((t) => t.cause.id))],
    ranOn: ranOn.length ? ranOn : ['unknown'],
    recordedAt: now,
  };
}

// Records each proposal in W order (IDs follow W order). A Cause counts only one Observation of the review: the
// traced one with the highest Impact after the Developer's changes; equal Impact keeps the lowest W.
function recordObservations(record, proposals, meta, now, locate, touched, pairsOf) {
  const recorded = proposals.map((proposal) => {
    const observation = observationRecord(idText('O', record.nextObservation), proposal, meta, now, locate, pairsOf);
    record.nextObservation += 1;
    record.observations.push(observation);
    proposal.id = observation.id;
    return observation;
  });
  const best = new Map();
  for (const observation of recorded) {
    for (const causeId of observation.causes) {
      const current = best.get(causeId);
      const beats = current === undefined || (observation.impact !== current.impact && higherImpact(observation.impact, current.impact) === observation.impact);
      if (beats) best.set(causeId, observation);
    }
  }
  for (const [causeId, observation] of best) {
    const entry = touched.entries.get(causeId);
    entry.counted = observation;
    entry.cause.observations = [...(entry.cause.observations ?? []), observation.id];
  }
  return recorded;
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
// answer, else `seen`) and to each asked Cause whose effective answer is `no` and that counted nothing (`no`).
// An effective `seen` or `partial` that counted nothing appends nothing.
function recordAnswers(touched, rows, meta, now) {
  const byId = new Map(rows.map((r) => [r.id, r]));
  for (const entry of touched.entries.values()) {
    const row = byId.get(entry.cause.id);
    let answer;
    if (entry.counted) {
      answer = row && PROPOSED.includes(row.effective) ? row.effective : 'seen';
    } else if (row?.effective === 'no') {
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

const isRequirementsMiss = (o) => o.missLabel === 'requirements miss';
const askingOf = (o) => o.handoff?.writingSkill ?? null;
const areasOf = (o) => o.area ?? [];
const idNumber = (id) => Number(id.slice(1));

// The question gap of an asking skill in one Area: the highest-ID Cause with that part and Area.
function gapOf(record, askingSkill, area) {
  return record.causes
    .filter((c) => c.part === askingSkill && c.gapArea === area)
    .sort((a, b) => idNumber(b.id) - idNumber(a.id))[0];
}

// The proposal of the STE check: a Low `skill-review` Observation traced to the highest Cause with that part and
// step, else to a new Cause. Its label is the one after every Recheck label.
function steProposalOf(label, record) {
  const existing = record.causes
    .filter((c) => c.part === STE_SKILL && c.step === STE_STEP)
    .sort((a, b) => idNumber(b.id) - idNumber(a.id))[0];
  const match = existing ? { match: existing.id } : { match: 'new', outcome: 'part change', ...STE_FIX };
  return {
    label,
    observation: {
      skill: STE_SKILL,
      behavior: STE_BEHAVIOR,
      outcomes: [{ ...STE_OUTCOME }],
      impact: STE_OUTCOME.impact,
      quotes: [],
      kind: 'rule adherence',
      missLabel: null,
      efficiency: null,
      side: null,
      handoff: null,
      area: [],
    },
    traces: [{ ref: `${label}.1`, k: 1, part: STE_SKILL, step: STE_STEP, sentence: STE_SENTENCE, match }],
  };
}

// Lists a Cause on a proposal as its next trace (`W<n>.<k>`), with the sentence it is traced under.
function traceTo(proposal, entry, sentence) {
  const k = proposal.traces.length + 1;
  proposal.traces.push({
    ref: `${proposal.label}.${k}`,
    k,
    part: entry.cause.part,
    step: entry.cause.step,
    sentence,
    match: undefined,
    cause: entry.cause,
  });
}

// A trace to an `improved` question gap starts its follow-up, which copies the description and takes Fix type
// only from matches.gaps[area]; the follow-up keeps the Area.
function followUpOf(record, improved, area, matches, touched) {
  const fix = matches?.gaps?.[area];
  if (fix?.fixType !== undefined && fix?.fixType !== null && !FIX_TYPES.includes(fix.fixType)) {
    throw new ReviewProblem(`gaps ${area}`, 'unknown Fix type');
  }
  const entry = followerOf(
    record,
    improved,
    { part: improved.part, step: improved.step, sentence: improved.description },
    { outcome: 'part change', fixType: fix?.fixType, fixReason: fix?.fixReason },
    `gap ${area}`,
    touched,
  );
  entry.cause.gapArea = area;
  return entry;
}

// Pairs each requirements miss with the question gap of each of its Areas, in W order. A miss traces to the
// existing gap of its asking skill; else, when another stored or current miss of that asking skill lists the
// Area, it opens one confirmed gap. Returns the entries of the gaps it opened (their state line says so).
function pairRequirementsMisses(record, proposals, matches, touched) {
  const opened = new Set();
  for (const proposal of proposals) {
    const o = proposal.observation;
    const askingSkill = askingOf(o);
    if (!isRequirementsMiss(o) || askingSkill === null) continue;
    for (const area of areasOf(o)) {
      const existing = gapOf(record, askingSkill, area);
      if (existing) {
        const entry = existing.state === 'improved' ? followUpOf(record, existing, area, matches, touched) : touched.of(existing);
        traceTo(proposal, entry, entry.cause.description);
        continue;
      }
      const stored = record.observations.filter((p) => isRequirementsMiss(p) && askingOf(p) === askingSkill && areasOf(p).includes(area));
      const current = proposals.filter(
        (p) => p !== proposal && isRequirementsMiss(p.observation) && askingOf(p.observation) === askingSkill && areasOf(p.observation).includes(area),
      );
      if (!stored.length && !current.length) continue;

      const fix = matches?.gaps?.[area];
      if (!FIX_TYPES.includes(fix?.fixType) || !isText(fix?.fixReason)) {
        throw new ReviewProblem(`gaps ${area}`, 'part change needs Fix type and reason');
      }
      const description = `Requirements misses in ${area} go with a question gap in ${askingSkill}. This is a correlation.`;
      const gap = newCause(idText('C', record.nextCause), { part: askingSkill, step: `question gap ${area}`, sentence: description }, {
        outcome: 'part change',
        fixType: fix.fixType,
        fixReason: fix.fixReason,
      });
      gap.state = 'confirmed';
      gap.gapArea = area;
      gap.observations = stored.map((p) => p.id);
      for (const p of stored) p.causes = [...(p.causes ?? []), gap.id];
      record.nextCause += 1;
      record.causes.push(gap);
      const entry = touched.of(gap, `gap ${area}`, 'new');
      opened.add(entry);
      traceTo(proposal, entry, description);
    }
  }
  return opened;
}

// The would-be Review Record of one approved review, with what the review shows.
// `observations` are the locked report's, `matches` is matches.json, `recheck` is {asked: [ID], answers}
// from the Recheck (answers are the locked rows), `changes` is the Developer's changes.json or null,
// `areas` is the parsed areas.md or null, and `locate(quote)` returns {line, agentLog} or null.
// `steProposal` adds the STE check's proposal after the Recheck labels; the Developer may reject it.
// Returns {problem: {where, problem}} when the review cannot be applied.
export function reviewRecord({
  record: given,
  meta,
  observations,
  matches,
  recheck = { asked: [], answers: [] },
  changes = null,
  areas = null,
  steProposal = false,
  now,
  locate,
  pairsOf = () => [],
  agents = [],
}) {
  const record = structuredClone(given);
  for (const key of ['handoffs', 'observations', 'causes', 'installs']) record[key] ??= [];
  record.deep ??= {};
  record.nextObservation ??= 1;
  record.nextCause ??= 1;

  const touched = tracker();
  const developer = [];
  const steLabel = `W${observations.length + recheck.asked.length + 1}`;
  const edits = changes?.observations ?? {};
  const causeOf = (id) => record.causes.find((c) => c.id === id);
  let rows = [];
  let proposals = [];
  let shown = [];
  try {
    checkShape(changes);
    rows = rowsOf(recheck, observations.length, changes?.recheck ?? {}, developer);

    // Blind proposals: a rejected one takes no ID and is not traced; a `causes` change replaces its traces.
    const blind = proposalsOf(observations, matches);
    const rejected = new Set(Object.keys(edits).filter((k) => edits[k]?.reject === true));
    for (const p of blind) {
      const change = edits[p.label];
      if (!change || rejected.has(p.label)) continue;
      if (change.causes !== undefined) {
        const replaced = replacedTraces({ label: p.label, traces: p.traces, items: change.causes, causeOf, reason: change.reason });
        p.traces = replaced.traces;
        developer.push(...replaced.lines);
      }
    }
    const live = blind.filter((p) => !rejected.has(p.label));
    const isMerged = (row) => live.some((p) => p.traces.some((t) => t.match?.match === row.id));
    const asked = rows.filter((r) => PROPOSED.includes(r.effective) && !isMerged(r));
    const known = new Set([...blind.map((p) => p.label), ...asked.map((r) => r.label)]);
    if (steProposal) known.add(steLabel);
    for (const key of Object.keys(edits)) {
      if (!known.has(key)) throw new ReviewProblem(`changes ${key}`, 'unknown');
    }
    for (const label of rejected) {
      developer.push(`${label} rejected by the Developer${edits[label].reason ? ` - ${edits[label].reason}` : ''}`);
    }

    resolveTraces(record, live, touched);

    // A Recheck answer counts only for a Cause it asks about; a rejected proposed one counts nowhere.
    const rejectedRows = asked.filter((r) => rejected.has(r.label));
    for (const row of rows) {
      if (rejectedRows.includes(row)) continue;
      const cause = causeOf(row.id);
      if (!cause) throw new ReviewProblem(`recheck ${row.id}`, 'unknown Cause');
      if (cause.state !== 'improved') touched.of(cause);
    }

    // A `seen` or `partial` answer for a Cause a blind Observation counts merges into that Observation.
    const mergedInto = new Map();
    for (const row of rows.filter((r) => PROPOSED.includes(r.effective) && !asked.includes(r))) {
      const target = live.find((p) => p.traces.some((t) => t.match?.match === row.id));
      mergedInto.set(row.id, target.label);
      const o = target.observation;
      const impact = higherImpact(o.impact, row.impact);
      const ranOnQuotes = [...(o.ranOnQuotes ?? o.quotes ?? []), ...(row.quote ? [row.quote] : [])]
        .map((q, i) => ({ q, i }))
        .sort((a, b) => (a.q.time < b.q.time ? -1 : a.q.time > b.q.time ? 1 : a.i - b.i))
        .map(({ q }) => q);
      target.observation =
        impact !== o.impact
          ? {
              ...o,
              impact,
              outcomes: [...o.outcomes, row.outcome],
              quotes: [...(o.quotes ?? []), ...(row.quote ? [row.quote] : [])],
              ranOnQuotes,
            }
          : { ...o, ranOnQuotes };
    }

    // Each other `seen` or `partial` answer proposes its reserved W, traced to its Cause.
    const rechecked = [];
    for (const row of asked) {
      if (rejected.has(row.label)) continue;
      let proposal = recheckProposal(row, causeOf(row.id), matches);
      const change = edits[row.label];
      if (change?.causes !== undefined) {
        const replaced = replacedTraces({ label: row.label, traces: proposal.traces, items: change.causes, causeOf, reason: change.reason });
        proposal = { ...proposal, traces: replaced.traces };
        developer.push(...replaced.lines);
      }
      resolveTraces(record, [proposal], touched);
      rechecked.push(proposal);
    }

    // The STE proposal comes last; a Developer change to it is applied like any other proposal's.
    const ste = [];
    if (steProposal && !rejected.has(steLabel)) {
      let proposal = steProposalOf(steLabel, record);
      const change = edits[steLabel];
      if (change?.causes !== undefined) {
        const replaced = replacedTraces({ label: steLabel, traces: proposal.traces, items: change.causes, causeOf, reason: change.reason });
        proposal = { ...proposal, traces: replaced.traces };
        developer.push(...replaced.lines);
      }
      resolveTraces(record, [proposal], touched);
      ste.push(proposal);
    }

    // Observation changes apply to every proposal that is left; the lifecycle runs on the result.
    proposals = [...live, ...rechecked, ...ste];
    for (const p of proposals) {
      const change = edits[p.label];
      if (!change) continue;
      const edited = observationChanges({
        label: p.label,
        observation: p.observation,
        traces: p.traces,
        change,
        causesChanged: change.causes !== undefined,
        meta,
        areas,
        reason: change.reason,
      });
      p.observation = edited.observation;
      developer.push(...edited.lines);
    }
    checkSides(proposals);

    const opened = pairRequirementsMisses(record, proposals, matches, touched);

    recordObservations(record, proposals, meta, now, locate, touched, pairsOf);
    shown = rows.map((row) => ({
      id: row.id,
      answer: row.answer,
      effective: row.effective,
      label: row.label,
      mergedInto: mergedInto.get(row.id) ?? null,
      quote: row.quote,
      outcome: row.outcome,
    }));
    recordAnswers(touched, shown, meta, now);
    const rowOf = new Map(shown.map((r) => [r.id, r]));
    for (const entry of touched.entries.values()) settle(record, entry, meta, now, rowOf.get(entry.cause.id));
    for (const entry of opened) entry.why = 'question gap';
    for (const entry of touched.entries.values()) dismissNotRecurring(entry);
  } catch (err) {
    if (err instanceof ReviewProblem) return { problem: { where: err.where, problem: err.problem } };
    throw err;
  }

  const handoffs = reviewHandoffs(record, meta, now);
  const key = conversationKey(meta);
  record.deep[meta.skill] = { ...record.deep[meta.skill], [key]: { date: localDate(now), path: null, models: agents } };

  return {
    record,
    proposals,
    recheck: shown,
    causes: [...touched.entries.values()].map(causeState),
    handoffs,
    deep: { skill: meta.skill, key },
    changes: developer,
  };
}
