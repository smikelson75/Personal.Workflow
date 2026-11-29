// Developer changes at the Observation Review, read from changes.json. Each change is checked here and turned
// into the terms the review applies; causes.mjs applies them in order. Every function is pure: it returns new
// values, never changes its inputs, and returns the change lines the review shows.
import { classifyEntry } from './classify.mjs';
import { higherImpact } from './lock.mjs';

export const IMPACTS = ['Critical', 'High', 'Medium', 'Low'];
const DISMISS_REASONS = ['model habit', 'Harness limit'];
const CLASSIFIERS = ['kind', 'missLabel', 'efficiency'];
const NAMES = { kind: 'Kind', missLabel: 'Miss Label', efficiency: 'Efficiency', side: 'side', area: 'Area' };
const NEW = /^new(:.+)?$/;

// A review that cannot be applied; `where` names the change or Cause at fault.
export class ReviewProblem extends Error {
  constructor(where, problem) {
    super(`${where}: ${problem}`);
    this.where = where;
    this.problem = problem;
  }
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isText = (v) => typeof v === 'string' && v.trim() !== '';
const tail = (reason) => (isText(reason) ? ` - ${reason}` : '');
const shown = (v) => (Array.isArray(v) ? v.join(', ') : v) || 'none';
const present = (obj) => Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined && v !== null));

// `new` and `new:<key>` both name a new Cause; any other match is a Cause ID.
export const refOf = (match) => (typeof match === 'string' && NEW.test(match) ? 'new' : match);

// Throws for a changes.json that is not an object holding objects per Observation and per Recheck answer.
export function checkShape(changes) {
  if (changes === null) return;
  if (!isObj(changes)) throw new ReviewProblem('changes.json', 'not an object');
  for (const group of ['observations', 'recheck']) {
    if (changes[group] === undefined) continue;
    if (!isObj(changes[group])) throw new ReviewProblem('changes.json', `${group} not an object`);
    for (const [key, change] of Object.entries(changes[group])) {
      if (!isObj(change)) throw new ReviewProblem(`changes ${key}`, 'not an object');
    }
  }
}

// The dismiss of a Cause as checked terms, or null when none is given.
function dismissOf(where, dismiss) {
  if (dismiss === undefined || dismiss === null) return null;
  if (!isObj(dismiss) || !DISMISS_REASONS.includes(dismiss.reason) || !isText(dismiss.name)) {
    throw new ReviewProblem(where, 'dismiss needs a reason (model habit or Harness limit) and a name');
  }
  return { reason: dismiss.reason, name: dismiss.name };
}

// The traces a Developer's `causes` list gives in place of the proposal's. A `C<nn>` item takes its part, step,
// and sentence from that Cause; a new item must give all of them and an outcome. Returns {traces, lines}.
export function replacedTraces({ label, traces, items, causeOf, reason }) {
  const where = `changes ${label}`;
  if (!Array.isArray(items)) throw new ReviewProblem(where, 'causes is not a list');
  const next = items.map((item, index) => {
    const k = index + 1;
    if (!isObj(item) || typeof item.match !== 'string') throw new ReviewProblem(where, `Cause ${k} needs a match`);
    const dismiss = dismissOf(where, item.dismiss);
    const match = present({
      match: item.match,
      outcome: item.outcome,
      outcomeReason: item.outcomeReason,
      fixType: item.fixType,
      fixReason: item.fixReason,
      dismiss,
    });
    if (NEW.test(item.match)) {
      if (!isText(item.part) || !isText(item.step) || !isText(item.sentence) || !item.outcome) {
        throw new ReviewProblem(where, `Cause ${k} needs part, step, sentence, outcome`);
      }
      return { ref: `${label}.${k}`, k, part: item.part, step: item.step, sentence: item.sentence, match };
    }
    const cause = causeOf(item.match);
    return { ref: `${label}.${k}`, k, part: cause?.part, step: cause?.step, sentence: cause?.description, match };
  });

  const lines = [];
  const count = Math.max(traces.length, next.length);
  for (let i = 0; i < count; i++) {
    const head = `${label} Cause ${i + 1}`;
    const was = traces[i];
    const now = next[i];
    if (was && now) {
      const a = refOf(was.match?.match);
      const b = refOf(now.match.match);
      if (a !== b) lines.push(`${head} ${a} -> ${b}`);
      else if (b === 'new' && (was.part !== now.part || was.step !== now.step || was.sentence !== now.sentence)) {
        lines.push(`${head} description changed`);
      }
    } else if (now) {
      lines.push(`${head} added ${refOf(now.match.match)}`);
    } else {
      lines.push(`${head} removed ${refOf(was.match?.match)}`);
    }
    if (now?.match.dismiss) lines.push(`${head} dismissed (${now.match.dismiss.reason}: ${now.match.dismiss.name})`);
  }
  return { traces: next, lines: lines.map((l) => `${l}${tail(reason)}`) };
}

// Applies an Observation's outcome Impacts and its classifier, side, Area, and (when `causesChanged`) Causes
// changes to its proposal. Returns {observation, lines}; throws ReviewProblem when a rule breaks.
export function observationChanges({ label, observation, traces, change, causesChanged, meta, areas, reason }) {
  const where = `changes ${label}`;
  const lines = [];

  const outcomes = observation.outcomes.map((o) => ({ ...o }));
  const outcomeEdits = Object.entries(change.outcomes ?? {});
  for (const [key, impact] of outcomeEdits) {
    const index = Number(key) - 1;
    if (!Number.isInteger(index) || index < 0 || index >= outcomes.length) {
      throw new ReviewProblem(where, `outcome ${key} unknown`);
    }
    if (!IMPACTS.includes(impact)) throw new ReviewProblem(where, `outcome ${key} unknown Impact`);
    if (outcomes[index].impact !== impact) {
      lines.push(`${label} outcome ${key} Impact ${outcomes[index].impact} -> ${impact}`);
      outcomes[index].impact = impact;
    }
  }
  let impact = observation.impact;
  if (outcomeEdits.length) {
    const highest = outcomes.map((o) => o.impact).reduce((a, b) => higherImpact(a, b));
    if (highest !== impact) lines.push(`${label} Impact ${impact} -> ${highest}`);
    impact = highest;
  }
  let next = { ...observation, outcomes, impact };

  const classifierGiven = CLASSIFIERS.some((k) => k in change);
  if (!classifierGiven && !('side' in change) && !('area' in change) && !causesChanged) {
    return { observation: next, lines: lines.map((l) => `${l}${tail(reason)}`) };
  }

  const cur = observation;
  // A Recheck Observation has no classifier: its causes change alone is checked here, not by classifyEntry.
  const unclassified = CLASSIFIERS.every((k) => (cur[k] ?? null) === null);
  if (causesChanged && unclassified && !classifierGiven && !('side' in change) && !('area' in change)) {
    if (traces.length === 0) throw new ReviewProblem(where, 'needs a Cause');
    return { observation: next, lines: lines.map((l) => `${l}${tail(reason)}`) };
  }

  // A classifier given replaces all three; the ones not given become null.
  const field = (k) => (classifierGiven ? (isText(change[k]) ? change[k] : null) : (cur[k] ?? null));
  const kind = field('kind');
  const missLabel = field('missLabel');
  const efficiency = field('efficiency');
  const moved = classifierGiven && [kind, missLabel, efficiency].some((v, i) => v !== (cur[['kind', 'missLabel', 'efficiency'][i]] ?? null));
  const side = 'side' in change ? (isText(change.side) ? change.side : null) : moved ? null : (cur.side ?? null);
  const area = 'area' in change ? (Array.isArray(change.area) ? change.area.map(String) : []) : cur.area;
  if (causesChanged && traces.length === 0 && missLabel !== 'requirements miss') {
    throw new ReviewProblem(where, 'needs a Cause');
  }
  if (missLabel === 'requirements miss' && area.length === 0) {
    throw new ReviewProblem(where, 'a requirements miss needs an Area');
  }
  // A Handoff given with a changed missLabel or efficiency is the one the Observation now names.
  const handoffArtifact = ('missLabel' in change || 'efficiency' in change) && 'handoff' in change
    ? change.handoff
    : (cur.handoff?.artifact ?? null);
  const result = classifyEntry(
    {
      kind,
      missLabel,
      efficiency,
      handoff: kind !== null ? null : handoffArtifact,
      side,
      area,
      causes: traces.map((t) => ({ part: t.part, step: t.step, sentence: t.sentence })),
    },
    meta,
    areas,
  );
  if (result.problem) {
    const [suffix, problem] = result.problem;
    const value = kind ?? missLabel ?? efficiency;
    throw new ReviewProblem(where, suffix === '.side' ? `side ${side} does not match ${value}` : problem);
  }

  next = {
    ...next,
    kind: result.kind,
    missLabel: result.missLabel,
    efficiency: result.efficiency,
    side: result.side,
    handoff: result.handoff,
    area,
  };
  for (const k of CLASSIFIERS) {
    if ((cur[k] ?? null) !== (next[k] ?? null)) lines.push(`${label} ${NAMES[k]} ${shown(cur[k])} -> ${shown(next[k])}`);
  }
  if ((cur.side ?? null) !== (next.side ?? null)) lines.push(`${label} side ${shown(cur.side)} -> ${shown(next.side)}`);
  if (cur.area.join('|') !== area.join('|')) lines.push(`${label} Area ${shown(cur.area)} -> ${shown(area)}`);
  return { observation: next, lines: lines.map((l) => `${l}${tail(reason)}`) };
}

// The Recheck row after the Developer's answer change. The effective answer changes; a `seen` one needs an
// outcome, which is the locked one or else the change's. Returns {row, lines}.
export function recheckChange(row, change) {
  const where = `changes ${row.id}`;
  if (change.answer !== 'seen' && change.answer !== 'no') throw new ReviewProblem(where, 'answer unknown');
  if (change.answer === row.effective) return { row, lines: [] };
  const next = { ...row, effective: change.answer };
  if (change.answer === 'seen') {
    const given =
      isObj(change.outcome) && IMPACTS.includes(change.outcome.impact) && isText(change.outcome.outcome)
        ? { impact: change.outcome.impact, outcome: change.outcome.outcome, reason: change.outcome.reason ?? '' }
        : null;
    const outcome = row.outcome ?? given;
    if (!outcome) throw new ReviewProblem(where, 'seen needs an outcome');
    next.outcome = outcome;
    next.impact = row.outcome ? (row.impact ?? row.outcome.impact) : outcome.impact;
  }
  return { row: next, lines: [`${row.id} answer ${row.effective} -> ${change.answer}${tail(change.reason)}`] };
}
