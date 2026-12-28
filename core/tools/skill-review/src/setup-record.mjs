// Turns the findings of the matched hand reviews into Observation and Cause records for setup-draft (R78).
// Pure apart from `git`, which reads the project's commits; the draft record is changed only in memory.
import { spawnSync } from 'node:child_process';
import { FIX_TYPES, OUTCOMES, idText, newCause } from './causes.mjs';
import { KINDS } from './classify.mjs';
import { higherImpact } from './lock.mjs';
import { parseLine } from './logs.mjs';
import { privacyProblems } from './privacy.mjs';
import { sentencesOf, wordsIn } from './ste.mjs';

const IMPACTS = ['Critical', 'High', 'Medium', 'Low'];
const MATCH_FIELDS = ['outcome', 'outcomeReason', 'fixType', 'fixReason'];
const DISMISS_REASONS = ['model habit', 'Harness limit'];
const CHANGE = /^[0-9a-f]{7,40}$/;
const CLOCK_WINDOW_MS = 60 * 1000;
const SUMMARY_WORDS = 25;

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isText = (v) => typeof v === 'string' && v.trim() !== '';
const given = (v) => v !== undefined && v !== null;
const pad = (n) => String(n).padStart(2, '0');

// The committer time of a commit of the project, or null when git does not know the commit.
function commitTime(projectRoot, sha) {
  const verify = spawnSync('git', ['rev-parse', '--verify', '--short=7', `${sha}^{commit}`], {
    cwd: projectRoot,
    encoding: 'utf8',
  });
  if (verify.status !== 0) return null;
  const show = spawnSync('git', ['show', '-s', '--no-show-signature', '--format=%cI', sha], {
    cwd: projectRoot,
    encoding: 'utf8',
  });
  return show.status === 0 ? show.stdout.trim() : null;
}

function changeProblem(change, document, projectRoot) {
  if (typeof change !== 'string' || !CHANGE.test(change)) return 'not a commit hash';
  if (!document.includes(change.slice(0, 7))) return 'not in the hand reviews';
  if (!commitTime(projectRoot, change)) return 'unknown commit';
  return null;
}

// The first problem in one cause of findings.json as {where, problem}, or null. `known` holds the keys of the
// causes checked before it; `matched` maps each existing Cause ID a cause before it matches to that cause's key.
function causeProblem(c, at, { document, projectRoot, record, known, matched }) {
  const bad = (field, problem) => ({ where: `${at}.${field}`, problem });
  if (!isText(c.key)) return bad('key', 'needs text');
  if (known.has(c.key)) return bad('key', 'already used');
  for (const field of ['part', 'step', 'sentence']) {
    if (!isText(c[field])) return bad(field, 'needs text');
  }
  if (!OUTCOMES.includes(c.outcome)) return bad('outcome', 'unknown outcome');
  if (c.outcome === 'no action' && !isText(c.outcomeReason)) return bad('outcomeReason', 'no action needs a reason');
  if (given(c.fixType) && !FIX_TYPES.includes(c.fixType)) return bad('fixType', 'unknown Fix type');
  if (given(c.change) && given(c.dismiss)) return bad('dismiss', 'not with change');
  if (given(c.dismiss)) {
    if (!DISMISS_REASONS.includes(c.dismiss.reason)) return bad('dismiss.reason', 'unknown reason');
    if (!isText(c.dismiss.name)) return bad('dismiss.name', 'needs a name');
  }
  if (given(c.change)) {
    const problem = changeProblem(c.change, document, projectRoot);
    if (problem) return bad('change', problem);
  }
  if (given(c.match) && !(record.causes ?? []).some((x) => x.id === c.match)) return bad('match', 'unknown Cause');
  if (given(c.match) && matched.has(c.match))
    return bad('match', `${c.match} already matched by ${matched.get(c.match)}`);
  return null;
}

// The first problem in one observation of findings.json as {where, problem}, or null. `seen` maps each review to
// the cause keys its findings already used.
function observationProblem(o, at, { reviews, known, seen }) {
  const bad = (field, problem) => ({ where: `${at}.${field}`, problem });
  if (!isObj(o)) return { where: at, problem: 'not an object' };
  if (!reviews.has(o.review)) return bad('review', 'unknown review');
  if (!Array.isArray(o.causes)) return bad('causes', 'needs a list');
  if (!o.causes.length) return bad('causes', 'needs a cause');
  if (!seen.has(o.review)) seen.set(o.review, new Set());
  const used = seen.get(o.review);
  for (const key of o.causes) {
    if (!known.has(key)) return bad('causes', `unknown cause key ${key}`);
    if (used.has(key)) return bad('causes', `${key} already used by this review`);
    used.add(key);
  }
  if (!isText(o.behavior)) return bad('behavior', 'needs text');
  if (!KINDS.includes(o.kind)) return bad('kind', 'unknown kind');
  if (!Array.isArray(o.outcomes) || !o.outcomes.length) return bad('outcomes', 'needs outcomes');
  for (const out of o.outcomes) {
    if (!isObj(out) || !IMPACTS.includes(out.impact)) return bad('outcomes', 'unknown Impact');
    if (!isText(out.outcome) || !isText(out.reason)) return bad('outcomes', 'needs text');
  }
  if (given(o.time) && (typeof o.time !== 'string' || Number.isNaN(Date.parse(o.time))))
    return bad('time', 'needs a time or null');
  if (!isText(o.change)) return bad('change', 'needs text');
  if (sentencesOf(o.change).length > 1) return bad('change', 'needs one sentence');
  return null;
}

function notProposedProblem(p, at) {
  if (!isObj(p)) return { where: at, problem: 'not an object' };
  for (const field of ['heading', 'summary']) {
    if (!isText(p[field])) return { where: `${at}.${field}`, problem: 'needs text' };
  }
  return null;
}

// The first problem in the causes and observations of findings.json as {where, problem}, or null. A cause that no
// observation uses is not checked. `record` is the Review Record a cause's `match` names a Cause of.
export function findingsProblem(findings, { document, projectRoot, record }) {
  const used = new Set();
  for (const o of findings.observations) {
    if (isObj(o) && Array.isArray(o.causes)) o.causes.forEach((key) => used.add(key));
  }
  const known = new Set();
  const matched = new Map();
  for (const [i, c] of findings.causes.entries()) {
    if (!isObj(c)) return { where: `causes.${i + 1}`, problem: 'not an object' };
    if (!used.has(c.key)) continue;
    const bad = causeProblem(c, `causes.${i + 1}`, { document, projectRoot, record, known, matched });
    if (bad) return bad;
    known.add(c.key);
    if (given(c.match)) matched.set(c.match, c.key);
  }
  const reviews = new Set(findings.reviews.map((r) => r.label));
  const seen = new Map();
  for (const [i, o] of findings.observations.entries()) {
    const bad = observationProblem(o, `observations.${i + 1}`, { reviews, known, seen });
    if (bad) return bad;
  }
  for (const [i, p] of findings.notProposed.entries()) {
    const bad = notProposedProblem(p, `notProposed.${i + 1}`);
    if (bad) return bad;
  }
  return null;
}

// The 1-based line of the first main-log record in the minute from `iso`, or null.
function positionOf(conv, iso) {
  if (!iso) return null;
  const at = Date.parse(iso);
  const index = conv.lines.findIndex((line) => {
    const t = Date.parse(parseLine(line)?.timestamp);
    return t >= at && t < at + CLOCK_WINDOW_MS;
  });
  return index < 0 ? null : index + 1;
}

// Local HH:mm:ss of an ISO time, or null.
function clockOf(iso) {
  if (!iso) return null;
  const d = new Date(Date.parse(iso));
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

// The touched entry of the Cause a finding's key names: the Cause its `match` names, else a new Cause.
function openCause(draft, { c, n }, touched) {
  if (given(c.match)) {
    const cause = draft.causes.find((x) => x.id === c.match);
    if (!touched.has(cause.id)) {
      for (const field of MATCH_FIELDS) {
        if (given(c[field])) cause[field] = c[field];
      }
      touched.set(cause.id, { cause, before: cause.state, isNew: false, c, n });
    }
    return touched.get(cause.id);
  }
  const cause = newCause(idText('C', draft.nextCause), c, c);
  draft.nextCause += 1;
  draft.causes.push(cause);
  const entry = { cause, before: 'new', isNew: true, c, n };
  touched.set(cause.id, entry);
  return entry;
}

// Sets the state of one touched Cause from its Observations. Returns {line} for its state line, or {problem}.
function settleCause(draft, t, projectRoot) {
  const { cause, c, isNew, n } = t;
  const observations = (cause.observations ?? [])
    .map((id) => draft.observations.find((o) => o.id === id))
    .filter(Boolean);
  const critical = observations.some((o) => o.impact === 'Critical');
  cause.impact = observations.map((o) => o.impact).reduce(higherImpact, null);
  const act = given(c.dismiss) ? 'dismiss' : given(c.change) ? 'change' : null;
  if (act && !['new', 'watching', 'confirmed'].includes(t.before)) {
    const article = /^[aeiou]/.test(t.before) ? 'an' : 'a';
    return { problem: { where: `causes.${n}.${act}`, problem: `cannot ${act} ${article} ${t.before} Cause` } };
  }
  let why = null;
  // A not recurring Cause that a matched entry names, without dismiss or change, returns to watching (R58).
  const revived = !act && t.before === 'dismissed' && cause.dismissed?.reason === 'not recurring';
  if (revived) {
    cause.state = 'watching';
    cause.dismissed = null;
  }
  if (given(c.dismiss)) {
    cause.state = 'dismissed';
    cause.dismissed = { reason: c.dismiss.reason, name: c.dismiss.name };
    why = `${c.dismiss.reason}: ${c.dismiss.name}`;
  } else if (given(c.change)) {
    cause.state = 'changed';
    cause.changeCommit = c.change.slice(0, 7);
    cause.trackerCommitAt = commitTime(projectRoot, c.change);
    why = cause.changeCommit;
  } else if ((isNew || revived || t.before === 'watching') && (critical || observations.length >= 2)) {
    cause.state = 'confirmed';
    why = critical ? 'Critical' : `${observations.length} Observations`;
  } else if (isNew || revived) {
    cause.state = 'watching';
  }
  const settled = cause.state === 'confirmed' || cause.state === 'changed';
  if (settled && cause.outcome === 'part change' && !(FIX_TYPES.includes(cause.fixType) && isText(cause.fixReason))) {
    return { problem: { where: `causes.${n}.fixType`, problem: 'part change needs Fix type and reason' } };
  }
  return { line: `- ${cause.id} ${t.before} -> ${cause.state}${why ? ` (${why})` : ''}` };
}

// The STE failures of the notProposed summaries as {where, count, kind, limit}: one per sentence over 25 words.
export function notProposedSteProblems(notProposed) {
  const out = [];
  notProposed.forEach((p, i) => {
    for (const sentence of sentencesOf(p.summary)) {
      const count = wordsIn(sentence);
      if (count > SUMMARY_WORDS)
        out.push({ where: `notProposed.${i + 1}.summary`, count, kind: 'words', limit: SUMMARY_WORDS });
    }
  });
  return out;
}

// The privacy problems of the notProposed summaries as {id, field, problem}. Each summary is checked as a
// description, and its field is reported as `summary`.
export function notProposedPrivacyProblems(notProposed, meta) {
  const probe = {
    observations: notProposed.map((p, i) => ({ id: `notProposed.${i + 1}`, description: p.summary })),
    causes: [],
  };
  return privacyProblems(probe, { observations: [], causes: [] }, meta).map((p) => ({ ...p, field: 'summary' }));
}

// Adds the Observations and Causes of the matched reviews' findings to the draft record, and returns the lines that
// show them. Returns {lines}, or {problem: {where, problem}} when a Cause is confirmed without the fix it needs.
export function proposeFindings({ draft, findings, matched, projectRoot, now }) {
  draft.observations ??= [];
  draft.causes ??= [];
  draft.nextObservation ??= 1;
  draft.nextCause ??= 1;
  const conversationOf = new Map(matched.map((m) => [m.review.label, m.conv]));
  const shown = findings.observations.filter((o) => conversationOf.has(o.review));
  const causeEntries = new Map(findings.causes.map((c, i) => [c.key, { c, n: i + 1 }]));
  const touched = new Map();
  const entryOfKey = new Map();
  const proposals = [];

  for (const [w, o] of shown.entries()) {
    const conv = conversationOf.get(o.review);
    const id = idText('O', draft.nextObservation);
    draft.nextObservation += 1;
    const causeIds = [];
    const refs = o.causes.map((key, k) => {
      if (!entryOfKey.has(key)) entryOfKey.set(key, openCause(draft, causeEntries.get(key), touched));
      const t = entryOfKey.get(key);
      causeIds.push(t.cause.id);
      t.cause.observations = [...(t.cause.observations ?? []), id];
      return { k: k + 1, key, t };
    });
    const outcomes = o.outcomes.map(({ impact, outcome, reason }) => ({ impact, outcome, reason }));
    const observation = {
      id,
      skill: 'incubate',
      harness: conv.harness,
      conversation: conv.id,
      time: clockOf(o.time),
      position: positionOf(conv, o.time),
      agentLog: null,
      description: o.behavior,
      change: o.change,
      outcomes,
      impact: outcomes.map((x) => x.impact).reduce(higherImpact, null),
      kind: o.kind,
      missLabel: null,
      efficiency: null,
      side: null,
      handoff: null,
      askingSkill: null,
      area: [],
      causes: causeIds,
      recordedAt: new Date(now).toISOString(),
    };
    draft.observations.push(observation);
    proposals.push({ label: `W${w + 1}`, observation, refs });
  }

  const lines = findings.notProposed.map((p) => `not proposed: Developer side: ${p.heading}: ${p.summary}`);
  for (const p of proposals) {
    const { observation } = p;
    lines.push(`${p.label} - ${observation.impact}`, observation.description);
    for (const out of observation.outcomes) lines.push(`- ${out.impact}: ${out.outcome} - ${out.reason}`);
    for (const ref of p.refs) {
      const how = ref.t.isNew ? `new:${ref.key}` : 'existing';
      lines.push(
        `- Cause ${ref.k}: ${ref.t.cause.id} (${how}) ${ref.t.cause.part} ${ref.t.cause.step}: ${ref.t.cause.description}`,
      );
    }
    lines.push(`- Change to consider: ${observation.change}`);
  }

  if (touched.size) lines.push('Causes');
  for (const t of touched.values()) {
    const settled = settleCause(draft, t, projectRoot);
    if (settled.problem) return { problem: settled.problem };
    lines.push(settled.line);
  }
  return { lines };
}
