import { basename } from 'node:path';
import { readFileSync } from 'node:fs';
import { parseLine, splitLines } from './logs.mjs';
import { classify, claudeFormAnswers, copilotFormAnswer, leftOutCommands } from './records.mjs';
import { recordClass } from './record-types.mjs';
import { maskLines } from './secrets.mjs';

function str(v) {
  return typeof v === 'string' ? v : '';
}

function num(v) {
  return Number.isFinite(v) ? v : 0;
}

// Newlines become one space, so each transcript line holds one record item.
function flat(text) {
  return str(text).replace(/\r\n|\r|\n/g, ' ');
}

function two(n) {
  return String(n).padStart(2, '0');
}

// Local HH:mm:ss of a record's timestamp, or --:--:-- when it has none.
export function clockOf(rec) {
  const t = typeof rec?.timestamp === 'string' ? Date.parse(rec.timestamp) : NaN;
  if (Number.isNaN(t)) return '--:--:--';
  const d = new Date(t);
  return `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
}

function json(value) {
  return JSON.stringify(value ?? {});
}

function resultText(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.filter((i) => i?.type === 'text').map((i) => str(i.text)).join('');
}

// Claude Code prints the reply to a /model command as a user record; it holds a Model Setting, so it is not transcript text.
const MODEL_SETTING_PREFIX = '<local-command-stdout>Set model to `';

// One fixed line for each interrupt, compaction, and mode change; the summary text of a compaction never shows.
const INTERRUPT_LINE = "Developer interrupt: the agent's turn ended early.";
const COMPACTION_LINE = "Compaction: earlier records left the agent's context here; later re-reads are expected.";
const INTERRUPT_MARKS = new Set(['[Request interrupted by user]', '[Request interrupted by user for tool use]']);
const isInterrupt = (text) => typeof text === 'string' && INTERRUPT_MARKS.has(text.trim());

function claudeLines(rec, seen) {
  const content = rec.message?.content;
  if (rec.type === 'user') {
    if (rec.isCompactSummary === true) return [];
    const forms = claudeFormAnswers(rec);
    if (forms) {
      return forms.map((f) => `Developer form answer${f.header ? ` (${flat(f.header)})` : ''}: ${flat(f.answer)}${f.note ? ` (note: ${flat(f.note)})` : ''}`);
    }
    if (typeof content === 'string') {
      if (isInterrupt(content)) return [INTERRUPT_LINE];
      if (content.startsWith(MODEL_SETTING_PREFIX)) return [];
      return [`user: ${flat(content)}`];
    }
    if (!Array.isArray(content)) return [];
    const texts = content.map((i) => {
      if (i?.type === 'text') return i.text;
      if (i?.type === 'tool_result') return resultText(i.content);
      return undefined;
    });
    if (texts.some(isInterrupt)) return [INTERRUPT_LINE];
    const firstText = content.find((i) => i?.type === 'text');
    if (typeof firstText?.text === 'string' && firstText.text.startsWith(MODEL_SETTING_PREFIX)) return [];
    const out = [];
    for (const item of content) {
      if (item?.type === 'tool_result') {
        out.push(`tool-result: ${item.is_error === true ? 'ERROR ' : ''}${flat(resultText(item.content))}`);
      } else if (item?.type === 'text') {
        out.push(`user: ${flat(item.text)}`);
      }
    }
    return out;
  }
  if (rec.type === 'assistant') {
    const out = [];
    for (const item of Array.isArray(content) ? content : []) {
      if (item?.type === 'text') out.push(`assistant: ${flat(item.text)}`);
      else if (item?.type === 'thinking') out.push(`thinking: ${flat(item.thinking)}`);
      else if (item?.type === 'tool_use') out.push(`tool: ${str(item.name)} ${flat(json(item.input))}`);
    }
    const id = rec.message?.id;
    const u = rec.message?.usage;
    if (u && typeof u === 'object' && !(typeof id === 'string' && seen.has(id))) {
      if (typeof id === 'string') seen.add(id);
      out.push(
        `usage: input ${num(u.input_tokens)}, cache read ${num(u.cache_read_input_tokens)}, ` +
          `cache write ${num(u.cache_creation_input_tokens)}, output ${num(u.output_tokens)}`,
      );
    }
    return out;
  }
  if (rec.type === 'system') return rec.subtype === 'compact_boundary' ? [COMPACTION_LINE] : [];
  return [];
}

// Key prefix in the shared seen set for a Copilot CLI toolCallId whose form was answered.
const FORM_KEY = 'form:';

function copilotLines(rec, answered) {
  const data = rec.data ?? {};
  switch (rec.type) {
    case 'user.message':
      return [`user: ${flat(data.content)}`];
    case 'assistant.message':
      return [`assistant: ${flat(data.content)}`];
    case 'tool.execution_start':
      return [`tool: ${str(data.toolName)} ${flat(json(data.arguments))}`];
    case 'human_response.recorded': {
      const form = copilotFormAnswer(rec);
      if (!form) return [];
      if (form.toolCallId !== null) answered.add(`${FORM_KEY}${form.toolCallId}`);
      return [`Developer form answer: ${flat(form.answer)}`];
    }
    case 'tool.execution_complete': {
      if (typeof data.toolCallId === 'string' && answered.has(`${FORM_KEY}${data.toolCallId}`)) return [];
      const { text, toolError } = classify(rec, 'Copilot CLI');
      return [`tool-result: ${toolError ? 'ERROR ' : ''}${flat(text)}`];
    }
    case 'skill.invoked':
      return [`skill: ${str(data.name)}`];
    case 'system.message':
      return [`system: ${flat(data.content)}`];
    case 'session.usage_record': {
      const u = data.usage ?? {};
      const aiu = (num(u.copilotUsage?.totalNanoAiu) / 1e9).toFixed(2);
      return [
        `usage: ${aiu} AIU, input ${num(u.inputTokens)}, cache read ${num(u.cacheReadTokens)}, ` +
          `cache write ${num(u.cacheWriteTokens)}, output ${num(u.outputTokens)}`,
      ];
    }
    // A session.model_change record holds a Model Setting, so it prints no line.
    case 'session.model_change':
      return [];
    case 'abort': {
      if (data.reason === 'user_initiated') return [INTERRUPT_LINE];
      return [`Turn ended early: ${flat(data.reason) || 'unknown'}.`];
    }
    // The summary of a compaction is never shown; only the fixed Compaction line is.
    case 'session.compaction_complete':
      return [COMPACTION_LINE];
    case 'session.compaction_start':
      return [];
    case 'session.mode_changed':
      return [`Mode changed: ${flat(data.previousMode) || 'unknown'} -> ${flat(data.newMode) || 'unknown'}.`];
    default:
      return [];
  }
}

// The `<label>: <content>` strings of one record; seenMessageIds keeps Claude Code usage to once per message.id.
// Only `use` records render; `ignore`, `unknown`, and unreadable records give no line.
export function transcriptLines(rec, harness, seenMessageIds = new Set()) {
  if (rec === null || typeof rec !== 'object') return [];
  if (recordClass(harness, rec) !== 'use') return [];
  return harness === 'Claude Code' ? claudeLines(rec, seenMessageIds) : copilotLines(rec, seenMessageIds);
}

// files: absolute log paths, main log first. Returns {text, records}; text is masked once and never truncated.
export function renderTranscript(files, harness) {
  const out = [];
  let records = 0;
  const seen = new Set();
  files.forEach((file, i) => {
    if (i > 0) out.push('', `## Subagent ${basename(file)}`, '');
    const recs = splitLines(readFileSync(file, 'utf8')).map((line) => parseLine(line));
    const leftOut = harness === 'Claude Code' ? leftOutCommands(recs) : new Set();
    recs.forEach((rec, n) => {
      records++;
      if (leftOut.has(n)) return;
      const stamp = `[${n + 1}] ${clockOf(rec)}`;
      for (const item of transcriptLines(rec, harness, seen)) out.push(`${stamp} ${item}`);
    });
  });
  return { text: maskLines(`${out.join('\n')}\n`).text, records };
}
