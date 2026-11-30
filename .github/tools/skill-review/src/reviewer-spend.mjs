// The tokens and minutes this run's skill-reviewer agents spent (R75), read from the Harness subagent logs.
import { readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { parseLine, splitLines } from './logs.mjs';

const GAP_MS = 15 * 60 * 1000;
const REVIEWER = 'skill-reviewer';

// Paths compare with `/` and ignore case.
const slash = (s) => String(s).replace(/\\/g, '/').toLowerCase();

// Whether `text` names the folder `dirNorm`: the folder is not followed by a letter, digit, `_`, or `-`.
function namesDir(text, dirNorm) {
  if (typeof text !== 'string' || !dirNorm) return false;
  const t = slash(text);
  let at = t.indexOf(dirNorm);
  while (at >= 0) {
    if (!/[A-Za-z0-9_-]/.test(t.charAt(at + dirNorm.length))) return true;
    at = t.indexOf(dirNorm, at + 1);
  }
  return false;
}

// Names of the entries of `dir` that pass `keep` (an entry is a Dirent); empty when unreadable.
function entriesOf(dir, keep) {
  try {
    return readdirSync(dir, { withFileTypes: true }).filter(keep).map((e) => e.name);
  } catch {
    return [];
  }
}

const dirsOf = (dir) => entriesOf(dir, (e) => e.isDirectory());
const filesOf = (dir) => entriesOf(dir, (e) => e.isFile());

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

// The parsed records of a JSONL file; bad lines are skipped.
function readJsonl(file) {
  try {
    return splitLines(readFileSync(file, 'utf8'))
      .map(parseLine)
      .filter((r) => r !== null);
  } catch {
    return [];
  }
}

function timeOf(rec) {
  const t = typeof rec?.timestamp === 'string' ? Date.parse(rec.timestamp) : NaN;
  return Number.isNaN(t) ? null : t;
}

// The text of a Claude Code message content: a string, or the text items joined.
function textOf(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .filter((i) => i?.type === 'text' && typeof i.text === 'string')
    .map((i) => i.text)
    .join('\n');
}

function claudeUsage(rec) {
  const u = rec?.message?.usage;
  if (!u || typeof u !== 'object') return 0;
  const n = (v) => (Number.isFinite(v) ? v : 0);
  return n(u.input_tokens) + n(u.cache_creation_input_tokens) + n(u.cache_read_input_tokens) + n(u.output_tokens);
}

function isClaudePrompt(rec) {
  if (rec?.type !== 'user') return false;
  const content = rec.message?.content;
  return !(Array.isArray(content) && content.some((i) => i?.type === 'tool_result'));
}

// One Claude Code subagent log: its tokens once per message.id, and its timed records.
function claudeAgent(lines) {
  let tokens = 0;
  const seen = new Set();
  const events = [];
  for (const rec of lines) {
    if (rec.type === 'assistant') {
      const id = rec.message?.id;
      if (typeof id !== 'string' || !seen.has(id)) {
        if (typeof id === 'string') seen.add(id);
        tokens += claudeUsage(rec);
      }
    }
    const time = timeOf(rec);
    if (time !== null) events.push({ time, prompt: isClaudePrompt(rec) });
  }
  return { tokens, events };
}

// True when `value` is the wanted agent type; a null `agentType` wants every agent.
const wanted = (value, agentType) => agentType === null || value === agentType;

// Claude Code: <claudeHome>/projects/*/*/subagents/agent-*.jsonl of agents naming the folder.
function claudeAgents(claudeHome, dirNorm, agentType) {
  const out = [];
  const projects = join(claudeHome, 'projects');
  for (const p of dirsOf(projects)) {
    for (const s of dirsOf(join(projects, p))) {
      const sub = join(projects, p, s, 'subagents');
      for (const name of filesOf(sub)) {
        if (!/^agent-.*\.jsonl$/.test(name)) continue;
        const meta = readJson(join(sub, name.replace(/\.jsonl$/, '.meta.json')));
        if (agentType !== null && meta?.agentType !== agentType) continue;
        const lines = readJsonl(join(sub, name));
        const first = lines.find((r) => r.type === 'user');
        if (!first || !namesDir(textOf(first.message?.content), dirNorm)) continue;
        out.push(claudeAgent(lines));
      }
    }
  }
  return out;
}

// Copilot CLI: in <copilotHome>/session-state/*/events.jsonl, the agent tasks naming the folder.
function copilotAgents(copilotHome, dirNorm, agentType) {
  const out = [];
  const base = join(copilotHome, 'session-state');
  for (const s of dirsOf(base)) {
    const recs = readJsonl(join(base, s, 'events.jsonl'));
    const calls = new Set();
    for (const r of recs) {
      const args = r.data?.arguments;
      if (r.type === 'tool.execution_start' && r.data?.toolName === 'task' && wanted(args?.agent_type, agentType) && namesDir(args.prompt, dirNorm)) {
        calls.add(r.data.toolCallId);
      }
    }
    const agentIds = new Set();
    for (const r of recs) {
      if (r.type === 'subagent.started' && calls.has(r.data?.toolCallId) && typeof r.agentId === 'string') agentIds.add(r.agentId);
    }
    for (const id of agentIds) {
      let tokens = 0;
      const events = [];
      for (const r of recs) {
        if (r.agentId !== id) continue;
        if (r.type === 'session.usage_record') {
          const u = r.data?.usage ?? {};
          tokens += (Number.isFinite(u.inputTokens) ? u.inputTokens : 0) + (Number.isFinite(u.outputTokens) ? u.outputTokens : 0);
        }
        const time = timeOf(r);
        if (time !== null) events.push({ time, prompt: r.type === 'user.message' });
      }
      out.push({ tokens, events });
    }
  }
  return out;
}

// One agent's counted tokens and active milliseconds, or null when it is skipped (it began before `notBefore`).
function spentBy({ tokens, events }, notBefore) {
  if (events.length && notBefore !== null && Math.min(...events.map((e) => e.time)) < notBefore) return null;
  let ms = 0;
  for (let i = 1; i < events.length; i++) {
    const gap = events[i].time - events[i - 1].time;
    if (!events[i].prompt && gap >= 0 && gap <= GAP_MS) ms += gap;
  }
  return { tokens, ms };
}

// `{tokens, minutes}` of the subagents of type `agentType` (null: any type) whose prompt names the folder `dir`,
// that began at or after `createdAt`; null when none is counted.
export function agentSpend(dir, createdAt, agentType, env = process.env) {
  const dirNorm = slash(dir).replace(/\/+$/, '');
  const created = typeof createdAt === 'string' ? Date.parse(createdAt) : NaN;
  const notBefore = Number.isNaN(created) ? null : created;
  const claudeHome = env.SKILL_REVIEW_CLAUDE_HOME || join(homedir(), '.claude');
  const copilotHome = env.SKILL_REVIEW_COPILOT_HOME || join(homedir(), '.copilot');
  const agents = [...claudeAgents(claudeHome, dirNorm, agentType), ...copilotAgents(copilotHome, dirNorm, agentType)];

  let tokens = 0;
  let ms = 0;
  let counted = false;
  for (const agent of agents) {
    const spent = spentBy(agent, notBefore);
    if (!spent) continue;
    counted = true;
    tokens += spent.tokens;
    ms += spent.ms;
  }
  return counted ? { tokens, minutes: Math.round(ms / 60000) } : null;
}

// `{tokens, minutes}` of this run's skill-reviewer agents for the input folder `dir`, or null when none is counted.
export function reviewerSpend(dir, meta, env = process.env) {
  return agentSpend(dir, meta?.createdAt, REVIEWER, env);
}
