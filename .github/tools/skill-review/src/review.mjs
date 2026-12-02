import { existsSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { addSpend, draftHashes, draftRecordHash, fileHash } from './approve.mjs';
import { reviewRecord } from './causes.mjs';
import { parseAreas } from './classify.mjs';
import { checkQuote, contentHashOf, renderLocked } from './lock.mjs';
import {
  MISSING_LOG_NOTICE,
  moveText,
  openingOf,
  readConversation,
  recheckMove,
  renderSummary,
  reviewSections,
  workflowVersion,
} from './executive-summary.mjs';
import { conversationAgents, modelsLine, quotePair, ranOnLine } from './models.mjs';
import { mapStrings, privacyProblems, rewriteProposals, rewriteRecord, rewriteText } from './privacy.mjs';
import { recordPath } from './home.mjs';
import { locateQuote } from './quotes.mjs';
import { scanLogs, tableLines } from './record-types.mjs';
import { readReviewRecord } from './review-record.mjs';
import { pairKey, readSeenTypes, seenTypesPath } from './seen-types.mjs';
import { reviewerSpend } from './reviewer-spend.mjs';
import { maskLines, maskSecrets } from './secrets.mjs';
import { STE_REWRITES, steNotice, steProblems } from './ste.mjs';
import { renderView } from './view.mjs';

const USAGE = 'skill-review observation-review <input folder> [--pool <file>] [--rewrites <0|1|2|3>]';
const INPUTS = ['meta.json', 'locked-report.json', 'recheck-questions.json', 'matches.json'];
const DRAFTS = ['review-draft.json', 'summary-draft.md', 'ledger-draft.md'];

const isRewrite = (r) => r !== null && typeof r === 'object' && typeof r.from === 'string' && typeof r.to === 'string';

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
  // The Developer's rewrites are optional; a rewrites.json that is not a list of {from, to} strings is a bad input.
  const rewritesFile = join(dir, 'rewrites.json');
  if (existsSync(rewritesFile)) {
    let parsed;
    try {
      parsed = JSON.parse(readFileSync(rewritesFile, 'utf8'));
    } catch {
      return { failure: invalid('rewrites.json', 'not JSON') };
    }
    if (!Array.isArray(parsed?.rewrites) || !parsed.rewrites.every(isRewrite)) {
      return { failure: invalid('rewrites.json', 'not a list of {from, to} strings') };
    }
    inputs['rewrites.json'] = parsed;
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
  const lockedFile = join(dir, 'locked-report.md');
  if (!existsSync(lockedFile)) return { failure: fail('input-missing', lockedFile) };
  inputs['locked-report.md'] = readFileSync(lockedFile, 'utf8');
  return { inputs };
}

// `--rewrites` is how many rewrite rounds the Developer has made; any value but 0 to 3 is a usage failure.
function parseArgs(args) {
  const out = { dir: null, poolFile: null, rewrites: 0, usage: false };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--pool') out.poolFile = args[++i] ?? '';
    else if (args[i] === '--rewrites') {
      const value = args[++i] ?? '';
      if (/^[0-3]$/.test(value)) out.rewrites = Number(value);
      else out.usage = true;
    } else if (!args[i].startsWith('--') && out.dir === null) out.dir = args[i];
  }
  return out;
}

// The Developer's changes with each reason rewritten by rewrites.json; the same object when there is none.
function rewriteReasons(changes, rewrites) {
  if (!changes || typeof changes !== 'object' || rewrites.length === 0) return changes;
  const groupOf = (group) => {
    if (!group || typeof group !== 'object') return group;
    return Object.fromEntries(
      Object.entries(group).map(([key, change]) => [
        key,
        typeof change?.reason === 'string' ? { ...change, reason: rewriteText(change.reason, rewrites) } : change,
      ]),
    );
  };
  return { ...changes, observations: groupOf(changes.observations), recheck: groupOf(changes.recheck) };
}

// The draft's record and proposals with the rewrites applied and every secret masked.
function cleanReview(result, rewrites) {
  const rewritten = { ...result, record: rewriteRecord(result.record, rewrites), proposals: rewriteProposals(result.proposals, rewrites) };
  return mapStrings(rewritten, (text) => maskSecrets(text).text);
}

// The pick values `pick` writes: `random`, `search`, `triage <digits>`, or `tokens <digits>`.
const PICK_FROM = /^(random|search|triage \d+|tokens \d+)$/;

// Which list the pool file says this Conversation was picked from, or null when it names no such pick.
function pickedFrom(poolFile, meta) {
  try {
    const picked = JSON.parse(readFileSync(resolve(poolFile), 'utf8'))?.picked;
    const same = picked?.harness === meta.harness && picked?.id === meta.conversation;
    return same && typeof picked.from === 'string' && PICK_FROM.test(picked.from) ? picked.from : null;
  } catch {
    return null;
  }
}

// The search spend the pool file holds as `{tokens, minutes}`, or null when it holds none.
function searchSpendOf(poolFile) {
  try {
    const spend = JSON.parse(readFileSync(resolve(poolFile), 'utf8'))?.search?.spend;
    return Number.isFinite(spend?.tokens) && Number.isFinite(spend?.minutes) ? { tokens: spend.tokens, minutes: spend.minutes } : null;
  } catch {
    return null;
  }
}

// One notice line with each run of line breaks made one space, then its secrets masked.
const noticeLine = (line) => maskSecrets(line.replace(/[\r\n]+/g, ' ')).text;

// The notice lines of a list, each as `noticeLine` makes it; none when the list is not a list.
const noticesOf = (list) => (Array.isArray(list) ? list.filter((n) => typeof n === 'string').map(noticeLine) : []);

// The notice lines the pool file holds; none when there is no pool file or it cannot be read.
function poolNotices(poolFile) {
  if (poolFile === null) return [];
  try {
    return noticesOf(JSON.parse(readFileSync(resolve(poolFile), 'utf8'))?.notices);
  } catch {
    return [];
  }
}

// Where a quote sits in the Conversation Log; `agentLog` names a subagent file.
function locator(meta) {
  return (quote) => {
    const found = locateQuote(meta, quote.time, quote.text);
    if (!found) return null;
    return { line: found.line, agentLog: found.file === meta.logFiles[0] ? null : basename(found.file) };
  };
}

// True when the locked Markdown is what `lock` renders from the locked JSON, its bytes match the stored hash, and
// the locked JSON's content matches the stored content hash.
function lockedUnchanged(locked, markdown, file) {
  try {
    return (
      renderLocked(locked) === markdown &&
      fileHash(file) === locked.sha256 &&
      typeof locked.contentSha256 === 'string' &&
      contentHashOf(locked) === locked.contentSha256
    );
  } catch {
    return false;
  }
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const IMPACTS = ['Critical', 'High', 'Medium', 'Low'];
const ANSWER_WORDS = ['seen', 'partial', 'no'];
const RECHECK_QUOTE_KEYS = ['time', 'text'];
const RECHECK_QUOTE_WORDS = 25;
const RECHECK_OUTCOME_KEYS = ['impact', 'outcome', 'reason'];

// The first secret-holding part of meta.json, as a problem text, or null. The skill and the last folder of the
// Project Repo are the only meta.json fields that reach the Home Repo.
function metaProblem(meta) {
  const folder = typeof meta?.projectRoot === 'string' ? basename(meta.projectRoot) : '';
  const skill = typeof meta?.skill === 'string' ? meta.skill : '';
  return maskSecrets(skill).count || maskSecrets(folder).count ? 'holds a secret' : null;
}

// Returns [path, problem] for the first problem in one row of the locked Recheck, or null.
function recheckRowProblem(row, p) {
  if (!isObj(row)) return [p, 'missing'];
  if (!ANSWER_WORDS.includes(row.answer)) return [`${p}.answer`, 'unknown'];
  if (!ANSWER_WORDS.includes(row.effective)) return [`${p}.effective`, 'unknown'];
  if (row.impact !== null && !IMPACTS.includes(row.impact)) return [`${p}.impact`, 'unknown Impact'];
  // A seen or partial row carries its evidence; only a no row may leave it null.
  const evidence = row.effective !== 'no';
  if (evidence && row.impact === null) return [`${p}.impact`, 'missing'];
  if (row.quote !== null) {
    if (!isObj(row.quote)) return [`${p}.quote`, 'missing'];
    const extra = Object.keys(row.quote).find((k) => !RECHECK_QUOTE_KEYS.includes(k));
    if (extra !== undefined) return [`${p}.quote.${extra}`, 'unknown field'];
    const bad = checkQuote(row.quote, `${p}.quote`);
    if (bad) return bad;
    if (/[\r\n]/.test(row.quote.text)) return [`${p}.quote.text`, 'not one line'];
    if (row.quote.text.split(' ').filter(Boolean).length > RECHECK_QUOTE_WORDS) {
      return [`${p}.quote.text`, `more than ${RECHECK_QUOTE_WORDS} words`];
    }
  } else if (evidence) return [`${p}.quote`, 'missing'];
  if (row.outcome !== null) {
    if (!isObj(row.outcome)) return [`${p}.outcome`, 'missing'];
    const extra = Object.keys(row.outcome).find((k) => !RECHECK_OUTCOME_KEYS.includes(k));
    if (extra !== undefined) return [`${p}.outcome.${extra}`, 'unknown field'];
    if (!IMPACTS.includes(row.outcome.impact)) return [`${p}.outcome.impact`, 'unknown Impact'];
  } else if (evidence) return [`${p}.outcome`, 'missing'];
  return null;
}

// Returns [path, problem] for the first problem in the locked Recheck's answers, or null.
function recheckProblem(locked) {
  if (!Array.isArray(locked?.answers)) return ['answers', 'missing'];
  for (const [i, row] of locked.answers.entries()) {
    const bad = recheckRowProblem(row, `answers[${i}]`);
    if (bad) return bad;
  }
  return null;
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

function recheckLine(r, result, changes) {
  if (r.effective === 'no') return `- ${r.id}: no`;
  const move = moveText(recheckMove(r, result, changes));
  return `- ${r.id}: ${r.effective} -> ${r.mergedInto ? `counted with ${r.mergedInto}` : r.label}${move}`;
}

function reviewLines(result, changes, recheckNotices) {
  return [
    ...section('Developer changes', result.changes.map((c) => `- ${c}`)),
    ...result.proposals.flatMap((p) => proposalLines(p, result.causes)),
    ...section('Recheck', [...result.recheck.map((r) => recheckLine(r, result, changes)), ...recheckNotices]),
    ...section('Causes', result.causes.map(stateLine)),
    ...section('Handoffs reviewed', result.handoffs.map((id) => `- ${id}`)),
    ...section('Deep mark', [`- ${result.deep.key} deep for ${result.deep.skill}`]),
  ];
}

// `observation-review <input folder> [--pool <file>]`: shows every proposed Observation and the state
// changes it would make, and writes the drafts into the input folder: the would-be Review Record
// (review-draft.json) and the Executive Summary (summary-draft.md). The Home Repo is only read.
export function observationReviewCommand(args, env) {
  const { dir: dirArg, poolFile, rewrites: attempts, usage } = parseArgs(args);
  if (!dirArg || usage) return fail('usage', USAGE);
  const dir = resolve(dirArg);
  const draftFile = join(dir, 'review-draft.json');
  const summaryFile = join(dir, 'summary-draft.md');
  // A draft from an earlier run must never survive a run that fails.
  for (const name of DRAFTS) rmSync(join(dir, name), { force: true });

  const home = env.WORKFLOW_HOME;
  if (!home || !existsSync(home) || !statSync(home).isDirectory()) {
    return fail('home-layout-required', 'start the Harness with the Launch Script');
  }
  // The hash is taken immediately before the Review Record is read, so the draft stores the bytes it was built from.
  const recordHash = fileHash(recordPath(home));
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
  const metaBad = metaProblem(meta);
  if (metaBad) return invalid('meta.json', metaBad);
  // The locked Recheck is checked only when Causes were asked, the same as when it is read.
  if (inputs['locked-recheck.json'] !== undefined) {
    const bad = recheckProblem(inputs['locked-recheck.json']);
    if (bad) return invalid(`locked-recheck.json: ${bad[0]}`, bad[1]);
  }
  const locked = inputs['locked-report.json'];
  // The locked report must still be what `lock` wrote: the Markdown, the JSON it renders from, and the stored hash agree.
  if (!lockedUnchanged(locked, inputs['locked-report.md'], join(dir, 'locked-report.md'))) {
    return invalid('locked-report.md', 'changed since lock');
  }

  const from = poolFile === null ? 'unknown' : pickedFrom(poolFile, meta);
  if (from === null) return invalid('pool', 'no pick for this Conversation');
  const conversation = readConversation(meta);
  if (!conversation) return fail('log-missing', `${meta.harness} ${meta.conversation}`);
  const now = env.SKILL_REVIEW_NOW || new Date().toISOString();
  // A search pick adds the search spend the pool file holds; `approve` adds the same stored value again.
  const search = from === 'search' ? searchSpendOf(poolFile) : undefined;
  const spend = addSpend(reviewerSpend(dir, meta, env), search);

  const questions = inputs['recheck-questions.json'];
  const lockedRecheck = inputs['locked-recheck.json'] ?? { answers: [], notices: [] };
  const areasFile = join(dir, 'areas.md');
  const areas = existsSync(areasFile) ? parseAreas(readFileSync(areasFile, 'utf8')) : null;
  const rewrites = inputs['rewrites.json']?.rewrites ?? [];
  const changes = rewriteReasons(inputs['changes.json'] ?? null, rewrites);
  const reviewArgs = {
    record,
    meta,
    observations: locked.observations ?? [],
    matches: inputs['matches.json'],
    recheck: { asked: (questions?.asked ?? []).map((c) => c.id), answers: lockedRecheck.answers ?? [] },
    changes,
    areas,
    now,
    locate: locator(meta),
    pairsOf: (quotes) => [...new Set((quotes ?? []).map((q) => quotePair(meta, q)))],
    agents: conversationAgents(meta),
  };
  // The STE proposal is offered on every pass, so a Developer change to it is known; it is dropped below when
  // no STE field fails.
  let result = reviewRecord({ ...reviewArgs, steProposal: true });
  if (result.problem) return invalid(result.problem.where, result.problem.problem);

  // The STE check reads the rewritten and masked review. A failing rewritable field stops the review until the
  // Developer has rewritten it three times; after that, or for a locked field, the notice and the STE proposal follow.
  let cleaned = cleanReview(result, rewrites);
  const ste = steProblems({ locked, record: cleaned.record, stored: record, changes });
  const blocking = ste.filter((p) => p.rewritable);
  if (attempts < STE_REWRITES && blocking.length) {
    return {
      lines: blocking.map((p) => `skill-review: review-invalid: ste ${p.where}: ${p.count} ${p.kind}, limit ${p.limit}`),
      code: 1,
    };
  }
  const steNotices = steNotice(ste);
  if (steNotices.length === 0) {
    result = reviewRecord(reviewArgs);
    if (result.problem) return invalid(result.problem.where, result.problem.problem);
    cleaned = cleanReview(result, rewrites);
  }

  // Every output is built from the rewritten and masked review. A Conversation Log copy or a secret that
  // remains in a new or changed Observation or Cause fails the review before anything is written.
  const privacy = privacyProblems(cleaned.record, record, meta);
  if (privacy.length) {
    return {
      lines: privacy.map((p) => `skill-review: review-invalid: privacy ${p.id} ${p.field}: ${p.problem}`),
      code: 1,
    };
  }

  // Each row is new unless the seen-types file holds its pair; new rows come first.
  const seenTypes = readSeenTypes(home);
  const harnessOrder = (h) => (h === 'Copilot CLI' ? 0 : 1);
  const unknownRows = scanLogs({ projectRoot: meta.projectRoot, env })
    .map((r) => ({ ...r, new: !seenTypes.pairs.has(pairKey(r.harness, r.type)) }))
    .sort(
      (a, b) =>
        Number(b.new) - Number(a.new) ||
        harnessOrder(a.harness) - harnessOrder(b.harness) ||
        b.records - a.records ||
        (a.type < b.type ? -1 : a.type > b.type ? 1 : 0),
    );
  writeFileSync(join(dir, 'unknown-types.json'), `${JSON.stringify({ rows: unknownRows }, null, 2)}\n`);
  const seenNotices = seenTypes.unreadable ? [`notice: seen-types-unreadable: ${seenTypesPath(home)}`] : [];
  const recheckNotices = noticesOf(lockedRecheck.notices);
  const lockedNotices = noticesOf(locked.notices);
  const draft = {
    record: cleaned.record,
    observations: cleaned.proposals.map((p) => ({ label: p.label, id: p.id })),
    causes: cleaned.causes.map(({ steps, ...c }) => c),
    recheck: cleaned.recheck,
    changes: cleaned.changes,
    handoffs: cleaned.handoffs,
    deep: cleaned.deep,
    notices: [...lockedNotices, ...recheckNotices, ...steNotices, ...seenNotices],
  };
  const summary = renderSummary({
    meta,
    now,
    pickedFrom: from,
    opening: openingOf(conversation, meta.skill),
    workflow: workflowVersion(home, record),
    locked: renderLocked(locked, (o) => ranOnLine(meta, o.quotes)),
    models: modelsLine(conversationAgents(meta)),
    spend,
    sections: reviewSections({
      result: cleaned,
      changes,
      ranOnOf: (quotes) => ranOnLine(meta, quotes),
      unknownTypes: tableLines(unknownRows),
      notices: {
        pool: poolNotices(poolFile),
        locked: lockedNotices,
        recheck: recheckNotices,
        spend: spend === null ? [MISSING_LOG_NOTICE] : [],
        ste: [...steNotices, ...seenNotices],
      },
    }),
  });
  // The last check: the summary and the view text are masked as they are written.
  writeFileSync(summaryFile, maskLines(summary).text);
  writeFileSync(join(dir, 'ledger-draft.md'), maskLines(renderView(cleaned.record, now)).text);
  // Written last, so its hashes cover the summary as it stands and a draft never exists without one.
  draft.hashes = draftHashes({ dir, now, pickedFrom: from, record: recordHash, draft: draftRecordHash(draft), search });
  writeFileSync(draftFile, `${JSON.stringify(draft, null, 2)}\n`);
  return {
    lines: [
      `skill-review: Observation Review draft: ${draftFile}`,
      ...reviewLines(cleaned, changes, recheckNotices),
      `skill-review: draft Executive Summary: ${summaryFile}`,
    ],
    code: 0,
  };
}
