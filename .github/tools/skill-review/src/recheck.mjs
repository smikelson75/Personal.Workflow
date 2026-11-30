import { existsSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { checkQuote, higherImpact, quoteText, spendOf } from './lock.mjs';
import { findQuote } from './quotes.mjs';
import { readReviewRecord } from './review-record.mjs';
import { maskSecrets, SECRET_MARK } from './secrets.mjs';
import { bandOf } from './spend.mjs';

const USAGE = 'skill-review recheck <input folder>';
const LOCK_USAGE = 'skill-review recheck-lock <input folder>';
const IMPACTS = ['Critical', 'High', 'Medium', 'Low'];
const ANSWERS = ['seen', 'partial', 'no'];
const CAP = 10;
const PREAMBLE = 'Did this Conversation show each Cause below? Answer each one as its own item.';

function fail(category, detail) {
  return { lines: [`skill-review failed: ${category}: ${detail}`], code: 1 };
}

function invalid(path, problem) {
  return { lines: [`skill-review: report-invalid: ${path}: ${problem}`], code: 1 };
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const str = (v) => (typeof v === 'string' ? v : '');

// Lower rank sorts first. A Cause with no Impact sorts after Low.
function impactRank(impact) {
  const i = IMPACTS.indexOf(impact);
  return i === -1 ? IMPACTS.length : i;
}

const numberOf = (id) => Number(String(id).slice(1));

// The Causes the Recheck can ask about, in ask order, split at the cap.
// Qualifies: part is the skill and state is changed or watching.
// Order: changed before watching, then Impact, then more Observations, then smaller ID number.
export function selectRecheck(record, skill) {
  const causes = (record.causes ?? []).filter(
    (c) => c.part === skill && (c.state === 'changed' || c.state === 'watching'),
  );
  const stateRank = (c) => (c.state === 'changed' ? 0 : 1);
  causes.sort(
    (a, b) =>
      stateRank(a) - stateRank(b) ||
      impactRank(a.impact) - impactRank(b.impact) ||
      (b.observations ?? []).length - (a.observations ?? []).length ||
      numberOf(a.id) - numberOf(b.id),
  );
  return { asked: causes.slice(0, CAP), notAsked: causes.slice(CAP) };
}

// `recheck <input folder>`: writes the bundled question about the skill's changed and watching Causes.
export function recheckCommand(args, env) {
  const [dirArg] = args;
  if (!dirArg) return fail('usage', USAGE);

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

  const dir = resolve(dirArg);
  if (!existsSync(join(dir, 'locked-report.json'))) return fail('not-locked', dir);
  let meta;
  try {
    meta = JSON.parse(readFileSync(join(dir, 'meta.json'), 'utf8'));
  } catch {
    return fail('input-missing', dir);
  }
  const lockedRecheck = join(dir, 'locked-recheck.json');
  if (existsSync(lockedRecheck)) return fail('already-locked', lockedRecheck);

  const { asked, notAsked } = selectRecheck(record, meta.skill);
  const mdFile = join(dir, 'recheck-questions.md');
  const jsonFile = join(dir, 'recheck-questions.json');
  const askedIds = asked.map((c) => c.id);
  const notAskedIds = notAsked.map((c) => c.id);
  writeFileSync(
    jsonFile,
    `${JSON.stringify(
      {
        skill: meta.skill,
        asked: asked.map((c) => ({ id: c.id, part: c.part, step: c.step, description: c.description })),
        notAsked: notAskedIds,
      },
      null,
      2,
    )}\n`,
  );

  if (!asked.length) {
    rmSync(mdFile, { force: true });
    return { lines: ['skill-review: no Cause to recheck'], code: 0 };
  }

  const blocks = [
    '# Recheck',
    PREAMBLE,
    ...asked.map((c) => `## ${c.id}\n\nPart: ${c.part}\nStep: ${c.step}\n\n${c.description}`),
  ];
  writeFileSync(mdFile, `${blocks.join('\n\n')}\n`);

  const lines = [`skill-review: recheck questions: ${mdFile}`, `asked: ${askedIds.join(', ')}`];
  if (notAskedIds.length) lines.push(`not asked: ${notAskedIds.join(', ')}`);
  return { lines, code: 0 };
}

// Returns [path, problem] for the first problem in the reviewer's answers, or null.
function answersProblem(list, askedIds) {
  if (!Array.isArray(list)) return ['answers', 'missing'];
  const given = new Set();
  for (const [i, a] of list.entries()) {
    const p = `answers[${i}]`;
    if (!isObj(a)) return [p, 'missing'];
    if (!askedIds.includes(a.id)) return [`${p}.id`, 'not asked'];
    if (given.has(a.id)) return [`${p}.id`, 'repeated'];
    given.add(a.id);
    if (!ANSWERS.includes(a.answer)) return [`${p}.answer`, 'unknown'];
    if (a.answer === 'no') continue;
    const bad = checkQuote(a.quote, `${p}.quote`);
    if (bad) return bad;
    if (!isObj(a.outcome) || !IMPACTS.includes(a.outcome.impact)) return [`${p}.outcome.impact`, 'unknown Impact'];
  }
  const missing = askedIds.find((id) => !given.has(id));
  return missing === undefined ? null : ['answers', `${missing} missing`];
}

// `recheck-lock <input folder>`: validates recheck-answers.json, checks quotes, and writes locked-recheck.json once.
export function recheckLockCommand(args, env) {
  const [dirArg] = args;
  if (!dirArg) return fail('usage', LOCK_USAGE);

  const home = env.WORKFLOW_HOME;
  if (!home || !existsSync(home) || !statSync(home).isDirectory()) {
    return fail('home-layout-required', 'start the Harness with the Launch Script');
  }

  const dir = resolve(dirArg);
  const lockedFile = join(dir, 'locked-recheck.json');
  if (existsSync(lockedFile)) return fail('already-locked', lockedFile);

  let meta;
  let questions;
  try {
    meta = JSON.parse(readFileSync(join(dir, 'meta.json'), 'utf8'));
    questions = JSON.parse(readFileSync(join(dir, 'recheck-questions.json'), 'utf8'));
  } catch {
    return fail('input-missing', dir);
  }

  const answersFile = join(dir, 'recheck-answers.json');
  if (!existsSync(answersFile)) return fail('review-failed', 'recheck-answers.json missing');
  let parsed;
  try {
    parsed = JSON.parse(readFileSync(answersFile, 'utf8'));
  } catch {
    return invalid('recheck-answers.json', 'not JSON');
  }

  const askedIds = (Array.isArray(questions.asked) ? questions.asked : []).map((c) => c.id);
  const list = isObj(parsed) ? parsed.answers : undefined;
  const problem = answersProblem(list, askedIds);
  if (problem) return invalid(problem[0], problem[1]);

  const byId = new Map(list.map((a) => [a.id, a]));
  const rows = askedIds.map((id) => {
    const a = byId.get(id);
    if (a.answer === 'no') {
      return { id, answer: 'no', effective: 'no', quote: null, outcome: null, extraSpend: null, impact: null };
    }
    const quote = { time: a.quote.time, text: quoteText(a.quote.text) };
    const s = spendOf(a.extraSpend, meta, env);
    return {
      id,
      answer: a.answer,
      effective: a.answer,
      quote,
      outcome: {
        impact: a.outcome.impact,
        outcome: maskSecrets(str(a.outcome.outcome)).text,
        reason: maskSecrets(str(a.outcome.reason)).text,
      },
      extraSpend: s.text,
      impact: higherImpact(a.outcome.impact, bandOf(s.aiu)),
    };
  });

  const masked = rows.filter((r) => r.quote && r.quote.text.includes(SECRET_MARK)).length;
  const notices = [];
  if (masked > 0) notices.push(`notice: secret-removed: ${masked} quotes`);
  for (const r of rows) {
    if (r.quote && !findQuote(meta, r.quote.time, r.quote.text)) {
      r.effective = 'no';
      notices.push(`notice: quote-not-found: ${r.id} ${r.quote.time}`);
    }
  }

  writeFileSync(lockedFile, `${JSON.stringify({ answers: rows, notices }, null, 2)}\n`);
  return {
    lines: [`skill-review: recheck locked: ${lockedFile}`, ...notices, ...rows.map((r) => `${r.id}: ${r.effective}`)],
    code: 0,
  };
}
