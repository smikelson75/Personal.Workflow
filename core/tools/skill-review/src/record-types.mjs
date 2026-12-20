// Record Types (P14): the class of each Conversation Log record and the `## Unknown Record Types` table.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { COPILOT_TYPES, CLAUDE_TYPES, findClaudeConversations, findCopilotConversations, parseLine, splitLines } from './logs.mjs';

const COPILOT_USE = new Set([
  'user.message',
  'assistant.message',
  'tool.execution_start',
  'tool.execution_complete',
  'skill.invoked',
  'system.message',
  'session.usage_record',
  'session.model_change',
  'abort',
  'human_response.recorded',
  'session.compaction_start',
  'session.compaction_complete',
  'session.mode_changed',
]);
const COPILOT_IGNORE = new Set([
  ...COPILOT_TYPES,
  'system.notification',
  'session.binary_asset',
  'session.warning',
  'session.mode_notice_delivered',
  'session.task_complete',
]);
const CLAUDE_USE = new Set(['user', 'assistant', 'system']);

export const UNREADABLE = '(unreadable)';
export const HEADER_LINES = ['| Harness | Record Type | Records | Logs | New |', '|---|---|---|---|---|'];

// The class of one parsed record: `use`, `ignore`, or `unknown`; a null record is `unknown`.
export function recordClass(harness, rec) {
  if (rec === null || typeof rec !== 'object' || typeof rec.type !== 'string') return 'unknown';
  const type = rec.type;
  if (harness === 'Copilot CLI') {
    if (COPILOT_USE.has(type)) return 'use';
    return COPILOT_IGNORE.has(type) ? 'ignore' : 'unknown';
  }
  if (CLAUDE_USE.has(type)) return 'use';
  return CLAUDE_TYPES.has(type) ? 'ignore' : 'unknown';
}

// The record's `type`, or `(unreadable)` when it has none.
export const recordTypeOf = (rec) => (rec !== null && typeof rec === 'object' && typeof rec.type === 'string' ? rec.type : UNREADABLE);

// The Record Type of every complete line of one log file (a last line with no line end after it is skipped).
function typesOf(harness, file) {
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    return [];
  }
  const lines = splitLines(text);
  if (!/\n$/.test(text)) lines.pop();
  const found = [];
  for (const line of lines) {
    const rec = parseLine(line);
    if (recordClass(harness, rec) === 'unknown') found.push(recordTypeOf(rec));
  }
  return found;
}

function subagentFiles(conv) {
  const folder = join(dirname(conv.file), conv.id, 'subagents');
  if (!existsSync(folder)) return [];
  return readdirSync(folder, { withFileTypes: true })
    .filter((e) => e.isFile() && e.name.endsWith('.jsonl'))
    .map((e) => join(folder, e.name))
    .sort();
}

const HARNESS_ORDER = { 'Copilot CLI': 0, 'Claude Code': 1 };
const byCode = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// The unknown Record Types of every Conversation Log of the Project Repo, as [{harness, type, records, logs}].
export function scanLogs({ projectRoot, env }) {
  const copilotHome = env.SKILL_REVIEW_COPILOT_HOME || join(homedir(), '.copilot');
  const claudeHome = env.SKILL_REVIEW_CLAUDE_HOME || join(homedir(), '.claude');
  const files = [];
  if (projectRoot) {
    for (const c of findCopilotConversations(copilotHome, projectRoot)) files.push({ harness: c.harness, file: c.file });
    for (const c of findClaudeConversations(claudeHome, projectRoot)) {
      files.push({ harness: c.harness, file: c.file });
      for (const sub of subagentFiles(c)) files.push({ harness: c.harness, file: sub });
    }
  }
  const counts = new Map();
  for (const { harness, file } of files) {
    const here = new Map();
    for (const type of typesOf(harness, file)) here.set(type, (here.get(type) ?? 0) + 1);
    for (const [type, n] of here) {
      const key = `${harness}\u0000${type}`;
      const row = counts.get(key) ?? { harness, type, records: 0, logs: 0, new: true };
      row.records += n;
      row.logs += 1;
      counts.set(key, row);
    }
  }
  return [...counts.values()].sort(
    (a, b) =>
      Number(b.new === true) - Number(a.new === true) ||
      HARNESS_ORDER[a.harness] - HARNESS_ORDER[b.harness] ||
      b.records - a.records ||
      byCode(a.type, b.type),
  );
}

// A Record Type as one table cell: control characters and line/paragraph separators become one space per run,
// `|` becomes `\|`, a backtick becomes `'`, and text past the first 80 characters becomes `...`.
const CONTROL_RUN = /[\u0000-\u001f\u007f\u2028\u2029]+/g;
const TYPE_MAX = 80;
export function shownType(type) {
  const flat = type.replace(CONTROL_RUN, ' ');
  const chars = Array.from(flat);
  const clipped = chars.length > TYPE_MAX ? `${chars.slice(0, TYPE_MAX).join('')}...` : flat;
  return clipped.replace(/\|/g, '\\|').replace(/`/g, "'");
}

// The body lines of the `## Unknown Record Types` section: the table, or `None.` when there is no row.
export function tableLines(rows) {
  if (rows.length === 0) return ['None.'];
  const lines = rows.map((r) => {
    const type = r.type === UNREADABLE ? r.type : `\`${shownType(r.type)}\``;
    return `| ${r.harness} | ${type} | ${r.records} | ${r.logs} | ${r.new === false ? 'no' : 'yes'} |`;
  });
  return [...HEADER_LINES, ...lines];
}
