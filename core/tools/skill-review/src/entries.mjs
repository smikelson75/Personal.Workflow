import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { installedAt } from './causes.mjs';
import { parseLine, splitLines } from './logs.mjs';
import { mainSettings } from './models.mjs';
import { classify, leftOutCommands } from './records.mjs';
import { maskSecrets } from './secrets.mjs';

const GAP_MS = 15 * 60 * 1000;
const QUOTE_WORDS = 25;
const CORRECTION = /^(no|stop|wrong|don't|do not|that's not|that is not)\b/i;
const QUESTION_TOOLS = new Set(['AskUserQuestion', 'ask_user']);

// Triage signals in rank order: [name, reason].
const SIGNALS = [
  ['correction', 'The Developer corrected the assistant during this work.'],
  ['toolErrors', 'Several tool calls failed during this work.'],
  ['questions', 'The assistant asked the Developer many questions.'],
  ['longReply', 'The assistant wrote some very long replies.'],
  ['stalled', 'The work stopped for long times and then went on.'],
  ['resumed', 'The Conversation ended and then went on later.'],
];
const NO_SIGNAL = 'No warning signs; this is among the newest work in the Pool.';

function timeOf(rec) {
  const t = typeof rec?.timestamp === 'string' ? Date.parse(rec.timestamp) : NaN;
  return Number.isNaN(t) ? null : t;
}

function str(v) {
  return typeof v === 'string' ? v : '';
}

// Parsed records of lines from..to (1-based, inclusive), with their line numbers.
function recordsIn(conv, from, to) {
  const out = [];
  for (let n = from; n <= to; n++) out.push({ line: n, rec: parseLine(conv.lines[n - 1]) });
  return out;
}

function firstTime(lines) {
  for (const line of lines) {
    const t = timeOf(parseLine(line));
    if (t !== null) return t;
  }
  return null;
}

function claudeUsage(rec) {
  const u = rec?.message?.usage;
  if (!u || typeof u !== 'object') return 0;
  const n = (v) => (Number.isFinite(v) ? v : 0);
  return n(u.input_tokens) + n(u.cache_creation_input_tokens) + n(u.cache_read_input_tokens) + n(u.output_tokens);
}

// Sums Claude Code assistant usage once per message.id.
function claudeTokens(recs, seen) {
  let sum = 0;
  for (const rec of recs) {
    if (rec?.type !== 'assistant') continue;
    const id = rec.message?.id;
    if (typeof id === 'string') {
      if (seen.has(id)) continue;
      seen.add(id);
    }
    sum += claudeUsage(rec);
  }
  return sum;
}

function subagentFiles(conv) {
  const dir = join(dirname(conv.file), conv.id, 'subagents');
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile() && e.name.endsWith('.jsonl'))
    .map((e) => join(dir, e.name))
    .sort();
}

function commandText(content) {
  const name = /<command-name>\/?([^<]*)<\/command-name>/.exec(content);
  if (!name) return null;
  const args = /<command-args>([\s\S]*?)<\/command-args>/.exec(content);
  const rest = args ? args[1].trim() : '';
  return `/${name[1].trim()}${rest ? ` ${rest}` : ''}`;
}

function isTypedClaudeUser(rec) {
  if (rec?.type !== 'user' || rec.isMeta === true || rec.isCompactSummary === true) return false;
  if (classify(rec, 'Claude Code').role === 'interrupt') return false;
  const content = rec.message?.content;
  if (Array.isArray(content) && content.some((i) => i?.type === 'tool_result')) return false;
  return typeof content === 'string' || Array.isArray(content);
}

export function openingRequest(conv, use) {
  if (conv.harness === 'Claude Code') {
    const recs = conv.lines.map((line) => parseLine(line));
    const leftOut = leftOutCommands(recs);
    for (let n = use.start; n <= conv.lines.length; n++) {
      if (leftOut.has(n - 1)) continue;
      const rec = recs[n - 1];
      if (!isTypedClaudeUser(rec)) continue;
      const content = rec.message.content;
      if (typeof content === 'string') return commandText(content) ?? content;
      return classify(rec, conv.harness).text;
    }
    return '';
  }
  let before = null;
  for (let n = 1; n <= use.start; n++) {
    const rec = parseLine(conv.lines[n - 1]);
    if (rec?.type === 'user.message') before = str(rec.data?.content);
  }
  if (before !== null) return before;
  for (let n = use.start + 1; n <= conv.lines.length; n++) {
    const rec = parseLine(conv.lines[n - 1]);
    if (rec?.type === 'user.message') return str(rec.data?.content);
  }
  return '';
}

// Collapses whitespace, masks secrets, and cuts to 25 words plus "...".
export function quote(text) {
  const masked = maskSecrets(String(text).replace(/\s+/g, ' ').trim()).text;
  const words = masked.split(' ').filter(Boolean);
  return words.length > QUOTE_WORDS ? `${words.slice(0, QUOTE_WORDS).join(' ')}...` : words.join(' ');
}

export function formatTokens(n) {
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M tokens`;
  if (n >= 1e3) return `${Math.round(n / 1e3)}K tokens`;
  return `${n} tokens`;
}

function pad(n) {
  return String(n).padStart(2, '0');
}

// Local `YYYY-MM-DD HH:mm`.
export function localTime(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// Cause IDs of the skill whose change was installed (else tracked) before `start`.
function afterCauses(record, skill, start) {
  const ids = [];
  for (const cause of record.causes ?? []) {
    if (cause?.part !== skill) continue;
    const at = installedAt(record, cause);
    if (at !== null && at < start) ids.push(cause.id);
  }
  return ids.sort();
}

// Facts of one Pool member over all its uses of the skill.
export function conversationFacts(conv, skill, record) {
  const start = firstTime(conv.lines) ?? 0;
  let activeMs = 0;
  let wallMs = 0;
  let tokens = 0;
  let toolErrors = 0;
  let questions = 0;
  let correction = false;
  let longReply = false;
  const seen = new Set();
  let resumed = false;
  if (conv.harness === 'Copilot CLI') {
    resumed = conv.lines.some((l) => parseLine(l)?.type === 'session.resume');
  }

  for (const use of conv.uses) {
    const recs = recordsIn(conv, use.start, use.end);
    const times = recs.map((r) => timeOf(r.rec)).filter((t) => t !== null);
    for (let i = 1; i < times.length; i++) {
      const gap = times[i] - times[i - 1];
      if (gap >= 0 && gap <= GAP_MS) activeMs += gap;
    }
    if (times.length) wallMs += times[times.length - 1] - times[0];

    for (const { rec } of recs) {
      if (!rec) continue;
      const c = classify(rec, conv.harness);
      if (c.role === 'user' && !rec.isMeta && rec.isCompactSummary !== true && CORRECTION.test(c.text.trim())) correction = true;
      if (c.role === 'interrupt') correction = true;
      if (c.role === 'form-answer' && c.text.split('\n').some((line) => CORRECTION.test(line.trim()))) correction = true;
      if (c.toolError) toolErrors++;
      for (const t of c.tools) if (QUESTION_TOOLS.has(t)) questions++;
      if (c.role === 'assistant' && c.text.length > 4000) longReply = true;
      if (conv.harness === 'Copilot CLI' && rec.type === 'session.usage_record') {
        const u = rec.data?.usage ?? {};
        tokens += (Number.isFinite(u.inputTokens) ? u.inputTokens : 0) + (Number.isFinite(u.outputTokens) ? u.outputTokens : 0);
      }
    }
    if (conv.harness === 'Claude Code') {
      tokens += claudeTokens(recs.map((r) => r.rec), seen);
      if (times.length) {
        const [first, last] = [times[0], times[times.length - 1]];
        for (const file of subagentFiles(conv)) {
          const lines = splitLines(readFileSync(file, 'utf8'));
          const t = firstTime(lines);
          if (t !== null && t >= first && t <= last) tokens += claudeTokens(lines.map(parseLine), new Set());
        }
      }
    }
  }

  const minutes = Math.round(activeMs / 60000);
  const present = {
    correction,
    toolErrors: toolErrors >= 2,
    questions: questions >= 5,
    longReply,
    stalled: wallMs >= 60 * 60000 && wallMs >= 4 * activeMs,
    resumed,
  };
  const hits = SIGNALS.filter(([name]) => present[name]);
  const after = afterCauses(record, skill, start);
  const settings = mainSettings(conv);
  const text =
    `${localTime(start)} ${conv.harness} ${conv.id.slice(0, 8)} "${quote(openingRequest(conv, conv.uses[0]))}"` +
    ` - ${minutes} min${resumed ? ', resumed' : ''}, after: ${after.length ? after.join(', ') : 'none'}` +
    `, models: ${settings.length ? settings.join(', ') : 'unknown'}`;
  return {
    harness: conv.harness,
    id: conv.id,
    start,
    tokens,
    score: hits.length,
    reason: hits.length ? hits[0][1] : NO_SIGNAL,
    text,
  };
}

function byIdAsc(a, b) {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export function triageOrder(a, b) {
  return b.score - a.score || b.start - a.start || byIdAsc(a, b);
}

export function tokensOrder(a, b) {
  return b.tokens - a.tokens || b.start - a.start || byIdAsc(a, b);
}
