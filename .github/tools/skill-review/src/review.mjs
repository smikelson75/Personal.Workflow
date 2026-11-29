import { existsSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { reviewRecord } from './causes.mjs';
import { parseAreas } from './classify.mjs';
import { locateQuote } from './quotes.mjs';
import { readReviewRecord } from './review-record.mjs';

const USAGE = 'skill-review observation-review <input folder>';
const INPUTS = ['meta.json', 'locked-report.json', 'recheck-questions.json', 'matches.json'];

function fail(category, detail) {
  return { lines: [`skill-review failed: ${category}: ${detail}`], code: 1 };
}

function invalid(where, problem) {
  return { lines: [`skill-review: review-invalid: ${where}: ${problem}`], code: 1 };
}

// Reads the input folder's files, or returns {failure}.
function readInputs(dir) {
  const inputs = {};
  for (const name of INPUTS) {
    const file = join(dir, name);
    if (!existsSync(file)) return { failure: fail('input-missing', file) };
    try {
      inputs[name] = JSON.parse(readFileSync(file, 'utf8'));
    } catch {
      return { failure: name === 'matches.json' ? invalid(name, 'not JSON') : fail('input-missing', file) };
    }
  }
  // The Developer's changes are optional; a changes.json that is not JSON is a bad input.
  const changesFile = join(dir, 'changes.json');
  if (existsSync(changesFile)) {
    try {
      inputs['changes.json'] = JSON.parse(readFileSync(changesFile, 'utf8'));
    } catch {
      return { failure: invalid('changes.json', 'not JSON') };
    }
  }
  // The locked Recheck is needed only when Causes were asked.
  if (inputs['recheck-questions.json']?.asked?.length) {
    const file = join(dir, 'locked-recheck.json');
    if (!existsSync(file)) return { failure: fail('input-missing', file) };
    try {
      inputs['locked-recheck.json'] = JSON.parse(readFileSync(file, 'utf8'));
    } catch {
      return { failure: fail('input-missing', file) };
    }
  }
  return { inputs };
}

// Where a quote sits in the Conversation Log; `agentLog` names a subagent file.
function locator(meta) {
  return (quote) => {
    const found = locateQuote(meta, quote.time, quote.text);
    if (!found) return null;
    return { line: found.line, agentLog: found.file === meta.logFiles[0] ? null : basename(found.file) };
  };
}

const stateLine = (c) => `- ${c.ref} ${c.before} -> ${c.steps.join(' -> ')}${c.why ? ` (${c.why})` : ''}`;

function classifierLines(o) {
  const lines = [];
  if (o.kind) lines.push(`- Kind: ${o.kind}`);
  if (o.missLabel) lines.push(`- Miss Label: ${o.missLabel}`);
  if (o.efficiency) lines.push(`- Efficiency: ${o.efficiency}`);
  if (o.side) lines.push(`- Side: ${o.side}`);
  if (o.area?.length) lines.push(`- Area: ${o.area.join(', ')}`);
  return lines;
}

// The block of one proposed Observation: what it is, what it traces to, and what that does.
function proposalLines(proposal, causes) {
  const o = proposal.observation;
  const lines = [`${proposal.label} - ${o.impact}`, o.behavior];
  for (const out of o.outcomes) lines.push(`- ${out.impact}: ${out.outcome} - ${out.reason}`);
  const traced = [];
  for (const trace of proposal.traces) {
    const state = causes.find((c) => c.id === trace.cause.id);
    const ref = state.before === 'new' ? 'new' : state.id;
    lines.push(`- Cause ${trace.k}: ${ref} ${trace.cause.part} ${trace.cause.step}: ${trace.sentence}`);
    if (!traced.includes(state)) traced.push(state);
  }
  lines.push(...classifierLines(o), ...traced.map(stateLine));
  return lines;
}

const section = (name, body) => [name, ...(body.length ? body : ['- None.'])];

function recheckLine(r) {
  if (r.effective === 'no') return `- ${r.id}: no`;
  return `- ${r.id}: ${r.effective} -> ${r.mergedInto ? `counted with ${r.mergedInto}` : r.label}`;
}

function reviewLines(result, recheckNotices) {
  return [
    ...section('Developer changes', result.changes.map((c) => `- ${c}`)),
    ...result.proposals.flatMap((p) => proposalLines(p, result.causes)),
    ...section('Recheck', [...result.recheck.map(recheckLine), ...recheckNotices]),
    ...section('Causes', result.causes.map(stateLine)),
    ...section('Handoffs reviewed', result.handoffs.map((id) => `- ${id}`)),
    ...section('Deep mark', [`- ${result.deep.key} deep for ${result.deep.skill}`]),
  ];
}

// `observation-review <input folder>`: shows every proposed Observation and the state changes it
// would make, and writes the would-be Review Record to review-draft.json. The Home Repo is only read.
export function observationReviewCommand(args, env) {
  const [dirArg] = args;
  if (!dirArg) return fail('usage', USAGE);
  const dir = resolve(dirArg);
  const draftFile = join(dir, 'review-draft.json');
  // A draft from an earlier run must never survive a run that fails.
  rmSync(draftFile, { force: true });

  const home = env.WORKFLOW_HOME;
  if (!home || !existsSync(home) || !statSync(home).isDirectory()) {
    return fail('home-layout-required', 'start the Harness with the Launch Script');
  }
  let record;
  try {
    record = readReviewRecord(home);
  } catch (err) {
    if (err.category) return fail(err.category, err.detail);
    throw err;
  }
  const { inputs, failure } = readInputs(dir);
  if (failure) return failure;
  const meta = inputs['meta.json'];
  const locked = inputs['locked-report.json'];

  const questions = inputs['recheck-questions.json'];
  const lockedRecheck = inputs['locked-recheck.json'] ?? { answers: [], notices: [] };
  const areasFile = join(dir, 'areas.md');
  const areas = existsSync(areasFile) ? parseAreas(readFileSync(areasFile, 'utf8')) : null;
  const result = reviewRecord({
    record,
    meta,
    observations: locked.observations ?? [],
    matches: inputs['matches.json'],
    recheck: { asked: (questions?.asked ?? []).map((c) => c.id), answers: lockedRecheck.answers ?? [] },
    changes: inputs['changes.json'] ?? null,
    areas,
    now: env.SKILL_REVIEW_NOW || new Date().toISOString(),
    locate: locator(meta),
  });
  if (result.problem) return invalid(result.problem.where, result.problem.problem);

  const recheckNotices = lockedRecheck.notices ?? [];
  const draft = {
    record: result.record,
    observations: result.proposals.map((p) => ({ label: p.label, id: p.id })),
    causes: result.causes.map(({ steps, ...c }) => c),
    recheck: result.recheck,
    changes: result.changes,
    handoffs: result.handoffs,
    deep: result.deep,
    notices: [...(locked.notices ?? []), ...recheckNotices],
  };
  writeFileSync(draftFile, `${JSON.stringify(draft, null, 2)}\n`);
  return {
    lines: [`skill-review: Observation Review draft: ${draftFile}`, ...reviewLines(result, recheckNotices)],
    code: 0,
  };
}
