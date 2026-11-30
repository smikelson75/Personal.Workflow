import { readFileSync } from 'node:fs';
import { splitLines } from './logs.mjs';

const WINDOW = 8;
const SECRET_SHAPE = /^[A-Za-z0-9_-]{12,}$/;
const HEX_ID = /^[0-9a-f]{7,40}$/;
const COPIED = 'copies Conversation Log text';
const SECRET = 'holds a secret from the Conversation Log';

function words(text) {
  return text.toLowerCase().match(/[a-z0-9']+/g) ?? [];
}

function stripTrailing(token) {
  return token.replace(/[.,;]+$/, '');
}

// Every string value at any depth of a parsed JSON value.
function collectStrings(value, out) {
  if (typeof value === 'string') {
    out.push(value);
  } else if (Array.isArray(value)) {
    for (const item of value) collectStrings(item, out);
  } else if (value !== null && typeof value === 'object') {
    for (const item of Object.values(value)) collectStrings(item, out);
  }
  return out;
}

// The strings of one Conversation Log file; a line that is not JSON counts as one string. Unreadable files add nothing.
function logStrings(file) {
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    return [];
  }
  const out = [];
  for (const line of splitLines(text)) {
    let value;
    try {
      value = JSON.parse(line);
    } catch {
      out.push(line);
      continue;
    }
    collectStrings(value, out);
  }
  return out;
}

// Indexes the log text of the Conversation's log files: every run of 8 consecutive words and every token.
function logIndex(files) {
  const windows = new Set();
  const tokens = new Set();
  for (const file of files) {
    for (const text of logStrings(file)) {
      const w = words(text);
      for (let i = 0; i + WINDOW <= w.length; i++) windows.add(w.slice(i, i + WINDOW).join(' '));
      for (const raw of text.split(/\s+/)) {
        const token = stripTrailing(raw);
        if (token !== '') tokens.add(token);
      }
    }
  }
  return { windows, tokens };
}

function copiesWords(text, windows) {
  const w = words(text);
  for (let i = 0; i + WINDOW <= w.length; i++) {
    if (windows.has(w.slice(i, i + WINDOW).join(' '))) return true;
  }
  return false;
}

function holdsSecret(text, tokens, exempt) {
  for (const raw of text.split(/\s+/)) {
    const token = stripTrailing(raw);
    if (!SECRET_SHAPE.test(token)) continue;
    if (!/[A-Za-z]/.test(token) || !/[0-9]/.test(token)) continue;
    if (HEX_ID.test(token) || exempt.has(token)) continue;
    if (tokens.has(token)) return true;
  }
  return false;
}

// The problem a text field has, or null. A field with `secretCheck` also fails on a secret the log holds.
function problemOf(text, index, exempt, secretCheck) {
  if (copiesWords(text, index.windows)) return COPIED;
  if (secretCheck && holdsSecret(text, index.tokens, exempt)) return SECRET;
  return null;
}

// The new or changed entries of one list, compared with the stored list by ID.
function changedEntries(list, stored) {
  const before = new Map((stored ?? []).map((e) => [e.id, JSON.stringify(e)]));
  return (list ?? []).filter((e) => before.get(e.id) !== JSON.stringify(e));
}

// Every failing text field of the Observations and Causes this review adds or changes, as {id, field, problem}.
// `record` is the rewritten and masked draft record; `stored` is the Review Record as it was before the review.
// Each Conversation Log file of `meta` is the source: 8 consecutive words of it, or a secret it holds, fail.
export function privacyProblems(record, stored, meta) {
  const index = logIndex(meta.logFiles ?? []);
  const exempt = new Set([String(meta.conversation)]);
  const problems = [];
  const check = (id, field, text, secretCheck) => {
    if (text === undefined || text === null) return;
    if (typeof text !== 'string') {
      problems.push({ id, field, problem: 'not text' });
      return;
    }
    const problem = problemOf(text, index, exempt, secretCheck);
    if (problem) problems.push({ id, field, problem });
  };

  for (const o of changedEntries(record.observations, stored.observations)) {
    check(o.id, 'description', o.description, true);
    check(o.id, 'change', o.change, true);
    (o.outcomes ?? []).forEach((out, i) => {
      check(o.id, `outcomes.${i + 1}.outcome`, out?.outcome, true);
      check(o.id, `outcomes.${i + 1}.reason`, out?.reason, true);
    });
    (o.area ?? []).forEach((a, i) => check(o.id, `area.${i + 1}`, a, true));
  }
  for (const c of changedEntries(record.causes, stored.causes)) {
    check(c.id, 'description', c.description, true);
    check(c.id, 'part', c.part, true);
    check(c.id, 'step', c.step, true);
    check(c.id, 'gapArea', c.gapArea, true);
    check(c.id, 'outcomeReason', c.outcomeReason, true);
    check(c.id, 'fixReason', c.fixReason, true);
    // A dismissal name is a model or Harness name the log naturally holds, so only the 8-word check applies.
    check(c.id, 'name', c.dismissed?.name, false);
  }
  return problems;
}

// The text with the first rewrite whose `from` equals it replaced by its `to`; otherwise the text itself.
export function rewriteText(text, rewrites) {
  const hit = rewrites.find((r) => r.from === text);
  return hit ? hit.to : text;
}

// A copy of `obj` with the named string fields rewritten; other fields are kept.
function rewriteFields(obj, keys, rewrites) {
  const out = { ...obj };
  for (const k of keys) if (typeof out[k] === 'string') out[k] = rewriteText(out[k], rewrites);
  return out;
}

// A copy of the Review Record with rewrites applied only to its record text fields: Observation description,
// change, area, outcome, and reason; Cause description, part, step, gapArea, outcomeReason, fixReason, and dismissed.name.
export function rewriteRecord(record, rewrites) {
  if (rewrites.length === 0) return record;
  const observations = (record.observations ?? []).map((o) => ({
    ...rewriteFields(o, ['description', 'change'], rewrites),
    ...(Array.isArray(o.area) ? { area: o.area.map((a) => rewriteText(a, rewrites)) } : {}),
    outcomes: (o.outcomes ?? []).map((out) => rewriteFields(out, ['outcome', 'reason'], rewrites)),
  }));
  const causes = (record.causes ?? []).map((c) => {
    const next = rewriteFields(c, ['description', 'part', 'step', 'gapArea', 'outcomeReason', 'fixReason'], rewrites);
    return c.dismissed ? { ...next, dismissed: rewriteFields(c.dismissed, ['name'], rewrites) } : next;
  });
  return { ...record, observations, causes };
}

// A copy of the review's proposals with rewrites applied to the text they show: each proposal's behavior and
// outcomes (the Observation's description, outcome, reason) and each trace sentence (the Cause's description).
export function rewriteProposals(proposals, rewrites) {
  if (rewrites.length === 0) return proposals;
  return proposals.map((p) => ({
    ...p,
    observation: {
      ...rewriteFields(p.observation, ['behavior', 'change'], rewrites),
      outcomes: (p.observation.outcomes ?? []).map((out) => rewriteFields(out, ['outcome', 'reason'], rewrites)),
    },
    traces: p.traces.map((t) => rewriteFields(t, ['sentence'], rewrites)),
  }));
}

// A copy of any value with every string value replaced by fn(string); keys and other values are kept.
export function mapStrings(value, fn) {
  if (typeof value === 'string') return fn(value);
  if (Array.isArray(value)) return value.map((item) => mapStrings(item, fn));
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, mapStrings(v, fn)]));
  }
  return value;
}
