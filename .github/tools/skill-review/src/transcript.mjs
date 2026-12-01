import { basename } from 'node:path';
import { readFileSync } from 'node:fs';
import { parseLine, splitLines } from './logs.mjs';
import { classify } from './records.mjs';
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

function claudeLines(rec, seen) {
  const content = rec.message?.content;
  if (rec.type === 'user') {
    if (typeof content === 'string') {
      if (content.startsWith(MODEL_SETTING_PREFIX)) return [];
      return [`user: ${flat(content)}`];
    }
    if (!Array.isArray(content)) return [`other: ${rec.type}`];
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
    return out.length ? out : [`other: ${rec.type}`];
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
    return out.length ? out : [`other: ${rec.type}`];
  }
  return [`other: ${str(rec.type)}`];
}

function copilotLines(rec) {
  const data = rec.data ?? {};
  switch (rec.type) {
    case 'user.message':
      return [`user: ${flat(data.content)}`];
    case 'assistant.message':
      return [`assistant: ${flat(data.content)}`];
    case 'tool.execution_start':
      return [`tool: ${str(data.toolName)} ${flat(json(data.arguments))}`];
    case 'tool.execution_complete': {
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
    default:
      return [`other: ${str(rec.type)}`];
  }
}

// The `<label>: <content>` strings of one record; seenMessageIds keeps Claude Code usage to once per message.id.
export function transcriptLines(rec, harness, seenMessageIds = new Set()) {
  if (rec === null || typeof rec !== 'object') return ['other: unparseable'];
  return harness === 'Claude Code' ? claudeLines(rec, seenMessageIds) : copilotLines(rec);
}

// files: absolute log paths, main log first. Returns {text, records}; text is masked once and never truncated.
export function renderTranscript(files, harness) {
  const out = [];
  let records = 0;
  const seen = new Set();
  files.forEach((file, i) => {
    if (i > 0) out.push('', `## Subagent ${basename(file)}`, '');
    splitLines(readFileSync(file, 'utf8')).forEach((line, n) => {
      const rec = parseLine(line);
      records++;
      const stamp = `[${n + 1}] ${clockOf(rec)}`;
      for (const item of transcriptLines(rec, harness, seen)) out.push(`${stamp} ${item}`);
    });
  });
  return { text: maskLines(`${out.join('\n')}\n`).text, records };
}
