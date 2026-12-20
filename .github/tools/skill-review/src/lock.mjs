import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { classifyEntry, parseAreas } from './classify.mjs';
import { findQuote } from './quotes.mjs';
import { selectRecheck } from './recheck.mjs';
import { readReviewRecord } from './review-record.mjs';
import { maskSecrets, SECRET_MARK } from './secrets.mjs';
import { aiuOf, bandOf, tokenSum } from './spend.mjs';

const USAGE = 'skill-review lock <input folder>';
const IMPACTS = ['Critical', 'High', 'Medium', 'Low'];
const VERDICT_WORD = { Critical: 'Critical problems', High: 'High problems', Medium: 'Medium problems', Low: 'Low problems' };
const QUOTE_WORDS = 25;
const CAUSE_ID = /\bC\d{2,}\b/;
const TIME = /^\d{2}:\d{2}:\d{2}$/;
const CLAUDE_NOT_CHECKED = 'The Conversation Log holds no Harness instructions, so a finding may come from the Harness.';
const UNKNOWN_VERSION_NOT_CHECKED = 'The skill version was not found, so the review used the skill text from the Conversation Log.';
const UNKNOWN_VERSION_NO_TEXT_NOT_CHECKED = 'The skill version was not found, and the Conversation Log holds no skill text.';
const RULES_INSTALLED_NOT_CHECKED = 'The question rules at that version were not found, so the review used the installed question rules.';
const SKILL_TEXT_VERSION_NOT_CHECKED = 'No install record matches this Conversation. Its version was found by its skill text, so the question rules may be newer.';
const NO_RULES_NOT_CHECKED = 'This version holds no question rules, so none were checked.';

function fail(category, detail) {
  return { lines: [`skill-review failed: ${category}: ${detail}`], code: 1 };
}

function invalid(path, problem) {
  return { lines: [`skill-review: report-invalid: ${path}: ${problem}`], code: 1 };
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const str = (v) => (typeof v === 'string' ? v : '');

function rank(impact) {
  return IMPACTS.indexOf(impact);
}

// The higher of two Impact levels (lower index is higher).
export function higherImpact(a, b) {
  if (!b) return a;
  if (!a) return b;
  return rank(a) <= rank(b) ? a : b;
}

// Returns [path, problem] for a bad quote, or null.
export function checkQuote(q, path) {
  if (!isObj(q)) return [path, 'missing'];
  if (typeof q.time !== 'string' || !TIME.test(q.time)) return [`${path}.time`, 'not HH:mm:ss'];
  if (typeof q.text !== 'string') return [`${path}.text`, 'missing'];
  return null;
}

// Returns [path, problem] for the first problem, or null.
export function validateReport(r) {
  if (!isObj(r)) return ['report', 'missing'];
  for (const key of ['wentWrong', 'wentWell', 'notChecked']) {
    if (!Array.isArray(r[key])) return [key, 'missing'];
  }
  if (typeof r.verdict !== 'string') return ['verdict', 'missing'];
  for (const [i, e] of r.wentWrong.entries()) {
    const p = `wentWrong[${i}]`;
    if (!isObj(e)) return [p, 'missing'];
    if (!Array.isArray(e.outcomes)) return [`${p}.outcomes`, 'missing'];
    if (!e.outcomes.length) return [`${p}.outcomes`, 'empty'];
    for (const [j, o] of e.outcomes.entries()) {
      if (!isObj(o) || !IMPACTS.includes(o.impact)) return [`${p}.outcomes[${j}].impact`, 'unknown Impact'];
    }
    const causes = Array.isArray(e.causes) ? e.causes : [];
    const area = Array.isArray(e.area) ? e.area : [];
    if (!causes.length && !area.length) return [p, 'no Cause and no Area'];
    for (const [k, c] of causes.entries()) {
      const cp = `${p}.causes[${k}]`;
      if (!isObj(c)) return [cp, 'missing'];
      if ([c.part, c.step, c.sentence].some((v) => CAUSE_ID.test(str(v)))) return [cp, 'names a Cause ID'];
      if (/not visible/i.test(str(c.sentence))) return [cp, 'Cause not visible'];
    }
    for (const [k, q] of (Array.isArray(e.quotes) ? e.quotes : []).entries()) {
      const bad = checkQuote(q, `${p}.quotes[${k}]`);
      if (bad) return bad;
    }
  }
  for (const [i, w] of r.wentWell.entries()) {
    if (!isObj(w)) return [`wentWell[${i}]`, 'missing'];
    if (w.quote !== undefined && w.quote !== null) {
      const bad = checkQuote(w.quote, `wentWell[${i}].quote`);
      if (bad) return bad;
    }
  }
  return null;
}

// Collapse whitespace, mask secrets, and cut to 25 words plus `...`.
export function quoteText(text) {
  const masked = maskSecrets(str(text).replace(/\s+/g, ' ').trim()).text;
  const words = masked.split(' ').filter(Boolean);
  return words.length > QUOTE_WORDS ? `${words.slice(0, QUOTE_WORDS).join(' ')}...` : words.join(' ');
}

// Masks secrets in a free-text field.
const mask = (v) => maskSecrets(str(v)).text;

const fmt = (n) => Math.round(n).toLocaleString('en-US');

// The Extra spend text and the AIU it stands for (null when unknown or none).
export function spendOf(extraSpend, meta, env) {
  if (!isObj(extraSpend)) return { text: 'none', aiu: null };
  const aiu = aiuOf(extraSpend, meta, env);
  if (aiu !== null) return { text: `${fmt(aiu)} AIU`, aiu };
  return { text: `${fmt(tokenSum(extraSpend.tokens))} tokens, AIU unknown`, aiu: null };
}

// Normalized Observations in W order: Impact desc, then report order. Impact is raised to the Extra spend band.
// `classes` holds the classifyEntry result per entry, in report order.
export function observationsOf(report, meta, env, classes = []) {
  const list = report.wentWrong.map((e, index) => {
    const highest = e.outcomes.map((o) => o.impact).reduce(higherImpact);
    const s = spendOf(e.extraSpend, meta, env);
    const c = classes[index] ?? {};
    return {
      index,
      impact: higherImpact(highest, bandOf(s.aiu)),
      kind: c.kind ?? null,
      missLabel: c.missLabel ?? null,
      efficiency: c.efficiency ?? null,
      handoff: c.handoff ?? null,
      side: c.side ?? null,
      behavior: mask(e.behavior),
      outcomes: e.outcomes.map((o) => ({ impact: o.impact, outcome: mask(o.outcome), reason: mask(o.reason) })),
      quotes: (e.quotes ?? []).map((q) => ({ time: q.time, text: quoteText(q.text) })),
      rule: { file: mask(e.rule?.file), rule: mask(e.rule?.rule) },
      extraSpend: mask(s.text),
      causes: (e.causes ?? []).map((c) => ({ part: mask(c.part), step: mask(c.step), sentence: mask(c.sentence) })),
      area: (e.area ?? []).map((a) => mask(a)),
      change: mask(e.change),
    };
  });
  list.sort((a, b) => rank(a.impact) - rank(b.impact) || a.index - b.index);
  return list.map(({ index, ...o }, i) => ({ id: `W${i + 1}`, ...o }));
}

function entryLines(o, ranOnOf) {
  const lines = [`${o.id} - ${o.impact}`, o.behavior];
  for (const out of o.outcomes) lines.push(`- ${out.impact}: ${out.outcome} - ${out.reason}`);
  for (const q of o.quotes) lines.push(`- Quote ${q.time}: "${q.text}"`);
  if (ranOnOf) lines.push(`- ${ranOnOf(o)}`);
  lines.push(`- Rule: ${o.rule.file}: ${o.rule.rule}`);
  lines.push(`- Extra spend: ${o.extraSpend}`);
  if (o.causes.length) for (const c of o.causes) lines.push(`- Cause: ${c.part} ${c.step}: ${c.sentence}`);
  else lines.push(`- Area: ${o.area.join(', ')}`);
  if (o.missLabel) lines.push(`- Miss Label: ${o.missLabel}`);
  else if (o.efficiency) lines.push(`- Efficiency: ${o.efficiency}`);
  lines.push(`- Change to consider: ${o.change}`);
  return lines;
}

function section(name, bodyLines) {
  return [`## ${name}`, '', ...(bodyLines.length ? bodyLines : ['None.'])];
}

// The four blind sections as one Markdown text.
export function renderLocked({ observations, wentWell, notChecked, verdict }, ranOnOf = null) {
  const wrong = [];
  observations.forEach((o, i) => {
    if (i > 0) wrong.push('');
    wrong.push(...entryLines(o, ranOnOf));
  });
  const well = wentWell.map((w) => `- ${w.text}${w.quote ? ` Quote ${w.quote.time}: "${w.quote.text}"` : ''}`);
  const parts = [
    section('What went wrong', wrong),
    section('What went well', well),
    section('Not checked', notChecked.map((n) => `- ${n}`)),
    section('Verdict', [verdict.word, ...(verdict.text ? [verdict.text] : [])]),
  ];
  return `${parts.map((p) => p.join('\n')).join('\n\n')}\n`;
}

// The SHA-256 of the locked JSON's content: every field that `observation-review` reads, in a fixed order.
export function contentHashOf({ observations, wentWell, notChecked, verdict, notices }) {
  return createHash('sha256').update(JSON.stringify({ observations, wentWell, notChecked, verdict, notices })).digest('hex');
}

// `lock <input folder>`: validates report.json and writes locked-report.md and locked-report.json once.
export function lockCommand(args, env) {
  const [dirArg] = args;
  if (!dirArg) return fail('usage', USAGE);
  const dir = resolve(dirArg);
  const mdFile = join(dir, 'locked-report.md');
  const jsonFile = join(dir, 'locked-report.json');
  if (existsSync(mdFile) || existsSync(jsonFile)) return fail('already-locked', mdFile);

  let meta;
  try {
    meta = JSON.parse(readFileSync(join(dir, 'meta.json'), 'utf8'));
  } catch {
    return fail('input-missing', dir);
  }
  const reportFile = join(dir, 'report.json');
  if (!existsSync(reportFile)) return fail('review-failed', 'report.json missing');
  let report;
  try {
    report = JSON.parse(readFileSync(reportFile, 'utf8'));
  } catch {
    return invalid('report.json', 'not JSON');
  }
  const problem = validateReport(report);
  if (problem) return invalid(problem[0], problem[1]);

  const areasFile = join(dir, 'areas.md');
  const areas = existsSync(areasFile) ? parseAreas(readFileSync(areasFile, 'utf8')) : null;
  const classes = [];
  for (const [i, e] of report.wentWrong.entries()) {
    const c = classifyEntry(e, meta, areas);
    if (c.problem) return invalid(`wentWrong[${i}]${c.problem[0]}`, c.problem[1]);
    classes.push(c);
  }

  const observations = observationsOf(report, meta, env, classes);
  const wentWell = report.wentWell.map((w) => ({
    text: mask(w.text),
    quote: isObj(w.quote) ? { time: w.quote.time, text: quoteText(w.quote.text) } : null,
  }));
  const notChecked = report.notChecked.map((n) => mask(n));
  if (meta.harness === 'Claude Code') notChecked.push(CLAUDE_NOT_CHECKED);
  if (meta.skillVersion === null || meta.skillVersion === undefined) {
    notChecked.push(meta.skillText === 'none' ? UNKNOWN_VERSION_NO_TEXT_NOT_CHECKED : UNKNOWN_VERSION_NOT_CHECKED);
    notChecked.push(RULES_INSTALLED_NOT_CHECKED);
  } else {
    if (meta.versionFrom === 'skill-text') notChecked.push(SKILL_TEXT_VERSION_NOT_CHECKED);
    if (meta.questionRules === 'none') notChecked.push(NO_RULES_NOT_CHECKED);
  }
  if (env.WORKFLOW_HOME) {
    let record;
    try {
      record = readReviewRecord(env.WORKFLOW_HOME);
    } catch (err) {
      if (err.category) return fail(err.category, err.detail);
      throw err;
    }
    const { notAsked } = selectRecheck(record, meta.skill);
    if (notAsked.length) notChecked.push(`Not asked at the Recheck: ${notAsked.map((c) => c.id).join(', ')}.`);
  }
  const top = observations.length ? observations[0].impact : null;
  const verdict = { word: top ? VERDICT_WORD[top] : 'clean', text: mask(report.verdict) };

  const quotes = [...observations.flatMap((o) => o.quotes), ...wentWell.filter((w) => w.quote).map((w) => w.quote)];
  const masked = quotes.filter((q) => q.text.includes(SECRET_MARK)).length;
  const notices = [];
  if (masked > 0) notices.push(`notice: secret-removed: ${masked} quotes`);
  const quoteNotices = [];
  observations.forEach((o) => {
    for (const q of o.quotes) {
      if (!findQuote(meta, q.time, q.text)) quoteNotices.push(`notice: quote-not-found: ${o.id} ${q.time}`);
    }
  });
  // `well <n>` is the entry's position under What went well, so the notice points at the entry shown.
  wentWell.forEach((w, i) => {
    if (w.quote && !findQuote(meta, w.quote.time, w.quote.text)) {
      quoteNotices.push(`notice: quote-not-found: well ${i + 1} ${w.quote.time}`);
    }
  });
  notices.push(...quoteNotices);

  const md = renderLocked({ observations, wentWell, notChecked, verdict });
  const sha256 = createHash('sha256').update(md).digest('hex');
  writeFileSync(mdFile, md);
  const contentSha256 = contentHashOf({ observations, wentWell, notChecked, verdict, notices });
  writeFileSync(jsonFile, `${JSON.stringify({ sha256, contentSha256, observations, wentWell, notChecked, verdict, notices }, null, 2)}\n`);
  return {
    lines: [`skill-review: report locked: ${mdFile}`, `verdict: ${verdict.word}`],
    code: 0,
  };
}
