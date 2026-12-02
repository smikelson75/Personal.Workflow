import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { conversationFacts, quote } from './entries.mjs';
import { parseLine } from './logs.mjs';
import { buildPools, gitToplevel, knownSkills, nowOf } from './pool.mjs';
import { findQuote } from './quotes.mjs';
import { homeFor } from './home.mjs';
import { readReviewRecord } from './review-record.mjs';
import { maskLines, maskSecrets } from './secrets.mjs';
import { sentencesOf, wordsIn } from './ste.mjs';
import { agentSpend } from './reviewer-spend.mjs';
import { classify } from './records.mjs';
import { clockOf } from './transcript.mjs';

const USAGE = 'skill-review search-input <skill> <statement> [--out <dir>]';
const SHOW_USAGE = 'skill-review search-show <dir> [--out <pool file>]';
const NO_MATCH = 'skill-review: no Conversation matches the statement';
const NO_PICK = 'skill-review: no Conversation picked; nothing reviewed';
const RESULT = 'search-result.json';
const MAX_CANDIDATES = 3;
const REASON_WORDS = 20;
const REASON_SENTENCES = 1;
const RULES = fileURLToPath(new URL('./search-rules.md', import.meta.url));

function fail(category, detail) {
  return { lines: [`skill-review failed: ${category}: ${detail}`], code: 1 };
}

function parseArgs(args) {
  const out = { positional: [], outDir: null };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--out') out.outDir = args[++i] ?? null;
    else out.positional.push(args[i]);
  }
  return out;
}

function two(n) {
  return String(n).padStart(2, '0');
}

// Epoch ms of the first record that carries a valid timestamp, or null.
function startOf(lines) {
  for (const line of lines) {
    const rec = parseLine(line);
    const t = typeof rec?.timestamp === 'string' ? Date.parse(rec.timestamp) : NaN;
    if (!Number.isNaN(t)) return t;
  }
  return null;
}

// Local `YYYY-MM-DD HH:mm` of epoch ms.
function startedLabel(t) {
  const d = new Date(t);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

// The digest of one Conversation: its start and the typed Developer and assistant text, masked.
function digest(conv, n, start) {
  const out = [`# K${n}`, `Started: ${start === null ? 'unknown' : startedLabel(start)}`];
  for (const line of conv.lines) {
    const rec = parseLine(line);
    if (rec === null) continue;
    const { role, text } = classify(rec, conv.harness);
    if (text === '') continue;
    const flat = text.replace(/\r\n|\r|\n/g, ' ');
    if (role === 'user' && rec.isMeta !== true) out.push(`${clockOf(rec)} user: ${flat}`);
    else if (role === 'assistant') out.push(`${clockOf(rec)} assistant: ${flat}`);
  }
  return maskLines(`${out.join('\n')}\n`).text;
}

// True when <dir> holds a meta.json whose kind is `search`.
function isSearchFolder(dir) {
  const file = join(dir, 'meta.json');
  if (!existsSync(file)) return false;
  try {
    return JSON.parse(readFileSync(file, 'utf8'))?.kind === 'search';
  } catch {
    return false;
  }
}

// Newest start first; ties by Conversation ID.
function newestFirst(a, b) {
  const ka = a.start ?? -Infinity;
  const kb = b.start ?? -Infinity;
  if (ka !== kb) return ka > kb ? -1 : 1;
  return a.conv.id < b.conv.id ? -1 : a.conv.id > b.conv.id ? 1 : 0;
}

// `search-input <skill> <statement> [--out <dir>]`: writes the search folder for matching Conversations.
export function searchInputCommand(args, env, cwd) {
  const { positional, outDir: outArg } = parseArgs(args);
  const home = homeFor(env);
  if (!home) return fail('home-layout-required', 'start the Harness with the Launch Script');

  let record;
  try {
    record = readReviewRecord(home);
  } catch (err) {
    if (err.category) return fail(err.category, err.detail);
    throw err;
  }

  const [skill, statementArg] = positional;
  if (skill === undefined || statementArg === undefined) return fail('usage', USAGE);
  const known = knownSkills(home);
  if (!known.includes(skill)) {
    return { lines: [`skill-review failed: unknown-skill: ${skill}`, `known skills: ${known.join(', ')}`], code: 1 };
  }
  const statement = statementArg.trim();
  if (statement === '') return { lines: ['skill-review failed: empty-statement'], code: 1 };

  const projectRoot = gitToplevel(cwd);
  const now = nowOf(env);
  const { notices, missing, pools } = buildPools({ home, projectRoot, env, now, record, known, includeDeep: true });
  const members = (pools.get(skill) ?? []).map((conv) => ({ conv, start: startOf(conv.lines) })).sort(newestFirst);
  const lines = [];
  if (!members.length) {
    lines.push(NO_MATCH);
    return { lines, code: 0 };
  }

  const outDir = resolve(outArg ?? join(tmpdir(), `skill-review-search-${basename(projectRoot ?? cwd)}-${skill}`));
  // Replace only a folder this command made earlier; never delete anything else.
  if (existsSync(outDir)) {
    if (!statSync(outDir).isDirectory()) return fail('out-not-empty', outDir);
    const empty = readdirSync(outDir).length === 0;
    if (!empty && !isSearchFolder(outDir)) return fail('out-not-empty', outDir);
    rmSync(outDir, { recursive: true, force: true });
  }

  const candidates = {};
  const digests = {};
  members.forEach(({ conv, start }, i) => {
    const ref = `K${i + 1}`;
    candidates[ref] = { harness: conv.harness, id: conv.id, file: conv.file };
    digests[`${ref}.md`] = digest(conv, i + 1, start);
  });

  const meta = {
    kind: 'search',
    skill,
    projectRoot,
    createdAt: new Date(now).toISOString(),
    notices,
    missing,
    candidates,
  };
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`);
  writeFileSync(join(outDir, 'statement.txt'), `${statement}\n`);
  copyFileSync(RULES, join(outDir, 'instructions.md'));
  for (const [name, text] of Object.entries(digests)) writeFileSync(join(outDir, name), text);

  lines.push(`skill-review: search folder: ${outDir}`, `skill-review: ${members.length} Conversations to compare`);
  return { lines, code: 0 };
}

// `search-show <dir> [--out <pool file>]`: the search folder's candidates, numbered for `pick`.
function parseShowArgs(args) {
  const out = { dir: null, outFile: null };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--out') out.outFile = args[++i] ?? null;
    else if (out.dir === null) out.dir = args[i];
  }
  return out;
}

// The parsed search folder meta.json when <dir> is a search folder, else null.
function readMeta(dir) {
  try {
    const meta = JSON.parse(readFileSync(join(dir, 'meta.json'), 'utf8'));
    return meta?.kind === 'search' && typeof meta.skill === 'string' ? meta : null;
  } catch {
    return null;
  }
}

// The text of one search-result.json failure, in the review-invalid form.
const invalid = (where, problem) => ({ lines: [`skill-review: review-invalid: ${where}: ${problem}`], code: 1 });

// The STE failure of a candidate reason: more than one sentence, or a sentence over the word limit; else null.
function reasonProblem(text, n) {
  const where = `ste candidates.${n}.reason`;
  const sentences = sentencesOf(text);
  if (sentences.length > REASON_SENTENCES) {
    return `skill-review: review-invalid: ${where}: ${sentences.length} sentences, limit ${REASON_SENTENCES}`;
  }
  for (const s of sentences) {
    const words = wordsIn(s);
    if (words > REASON_WORDS) return `skill-review: review-invalid: ${where}: ${words} words, limit ${REASON_WORDS}`;
  }
  return null;
}

// Checks search-result.json against the folder's candidates: {picks} in result order, or {lines, code} on failure.
function checkResult(result, candidates) {
  if (result === undefined || result === null || typeof result !== 'object' || !Array.isArray(result.candidates)) {
    return invalid(RESULT, 'missing, not JSON, or no candidates list');
  }
  const list = result.candidates;
  if (list.length > MAX_CANDIDATES) return invalid(`${RESULT} candidates`, `${list.length} candidates, limit ${MAX_CANDIDATES}`);
  const seen = new Set();
  const picks = [];
  for (let i = 0; i < list.length; i++) {
    const item = list[i] ?? {};
    const where = `${RESULT} candidates.${i + 1}`;
    const { ref } = item;
    if (typeof ref !== 'string' || !Object.prototype.hasOwnProperty.call(candidates, ref)) {
      return invalid(`${where}.ref`, `unknown ${String(ref)}`);
    }
    if (seen.has(ref)) return invalid(`${where}.ref`, `repeated ${ref}`);
    seen.add(ref);
    if (typeof item.reason !== 'string' || item.reason.trim() === '') return invalid(`${where}.reason`, 'missing');
    const failed = reasonProblem(item.reason, i + 1);
    if (failed !== null) return { lines: [failed], code: 1 };
    if (item.quote !== undefined && (typeof item.quote?.time !== 'string' || typeof item.quote?.text !== 'string')) {
      return invalid(`${where}.quote`, 'needs time and text');
    }
    picks.push({ ref, reason: item.reason, quote: item.quote ?? null });
  }
  return { picks };
}

// The quote shown with a reason, or null when none is given; `notices` collects quote-not-found.
function quoteOf(pick, cand, notices) {
  if (pick.quote === null) return null;
  const { time, text } = pick.quote;
  const found = findQuote({ harness: cand.harness, logFiles: [cand.file] }, time, maskSecrets(text).text);
  if (!found) {
    notices.push(`notice: quote-not-found: ${pick.ref} ${time}`);
    return null;
  }
  return `"${quote(text)}" (${time})`;
}

// `search-show <dir> [--out <pool file>]`: checks the search result and lists its candidates and the search spend.
export function searchShowCommand(args, env, cwd) {
  const { dir: dirArg, outFile: outArg } = parseShowArgs(args);
  const home = homeFor(env);
  if (!home) return fail('home-layout-required', 'start the Harness with the Launch Script');

  let record;
  try {
    record = readReviewRecord(home);
  } catch (err) {
    if (err.category) return fail(err.category, err.detail);
    throw err;
  }
  if (dirArg === null) return fail('usage', SHOW_USAGE);

  const dir = resolve(dirArg);
  const meta = readMeta(dir);
  if (meta === null) return fail('search-missing', dir);

  const projectRoot = gitToplevel(cwd);
  const poolFile = resolve(outArg ?? join(tmpdir(), `skill-review-pool-${basename(projectRoot ?? cwd)}-${meta.skill}.json`));
  rmSync(poolFile, { force: true });

  let result;
  try {
    result = JSON.parse(readFileSync(join(dir, RESULT), 'utf8'));
  } catch {
    result = undefined;
  }
  const checked = checkResult(result, meta.candidates ?? {});
  if (checked.lines) return checked;

  const spend = agentSpend(dir, meta.createdAt, null, env);
  const spendLine = spend ? `skill-review: search spend: ${spend.tokens} tokens` : 'skill-review: search spend: unknown';
  const notices = [...(meta.notices ?? [])];
  const missing = meta.missing ?? [];
  if (!checked.picks.length) return { lines: [...missing, spendLine, NO_MATCH], code: 0 };

  const known = knownSkills(home);
  const { pools } = buildPools({ home, projectRoot, env, now: nowOf(env), record, known, includeDeep: true });
  const convs = pools.get(meta.skill) ?? [];

  const body = [];
  const quoteNotices = [];
  const entries = {};
  let number = 0;
  for (const pick of checked.picks) {
    const cand = meta.candidates[pick.ref];
    const conv = convs.find((c) => c.harness === cand.harness && c.id === cand.id);
    if (!conv) return fail('search-missing', `${cand.harness} ${cand.id} is not in the Pool`);
    const facts = conversationFacts(conv, meta.skill, record);
    const reason = maskSecrets(pick.reason).text;
    const quoted = quoteOf(pick, cand, quoteNotices);
    const because = `   Why it matched: ${reason}${quoted ? ` ${quoted}` : ''}`;
    const mark = record.deep?.[meta.skill]?.[`${cand.harness}:${cand.id}`];
    if (mark) {
      body.push(`- ${facts.text}`, because, `   reviewed deep ${mark.date} in ${mark.path}; it cannot be reviewed again`);
    } else {
      number += 1;
      entries[String(number)] = { harness: cand.harness, id: cand.id };
      body.push(`${number}. ${facts.text}`, because);
    }
  }
  if (!number) return { lines: [...missing, spendLine, ...body, NO_PICK], code: 0 };

  mkdirSync(dirname(poolFile), { recursive: true });
  const pool = { skill: meta.skill, entries, pool: [], notices: [...notices, ...quoteNotices], search: { dir, spend } };
  writeFileSync(poolFile, `${JSON.stringify(pool, null, 2)}\n`);
  return {
    lines: [...missing, spendLine, ...body, `skill-review: pool file: ${poolFile}`],
    code: 0,
  };
}
