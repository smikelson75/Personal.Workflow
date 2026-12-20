import { existsSync, readFileSync } from 'node:fs';
import { parseLine, splitLines } from './logs.mjs';
import { locateQuote } from './quotes.mjs';

const UNKNOWN = 'unknown';

// A log-supplied name is kept only when it is 1 to 64 safe characters; anything else is dropped (null).
const SAFE_PART = /^[A-Za-z0-9._:[\]-]+$/;

function part(v) {
  if (typeof v !== 'string') return null;
  const trimmed = v.trim();
  return trimmed.length >= 1 && trimmed.length <= 64 && SAFE_PART.test(trimmed) ? trimmed : null;
}

// `claude-opus-5-5` -> `opus-5.5`; `gpt-5.4-nano-2026-03-17` -> `gpt-5.4-nano`.
export function shownModel(id) {
  const raw = part(id);
  if (raw === null) return UNKNOWN;
  const name = raw
    .toLowerCase()
    .replace(/^claude-/, '')
    .replace(/-\d{4}-\d{2}-\d{2}$|-\d{8}$/, '')
    .replace(/(\d)-(?=\d)/g, '$1.');
  return name === '' ? UNKNOWN : name;
}

export function shownSetting(model, effort) {
  return `${shownModel(model)}/${part(effort) ?? UNKNOWN}`;
}

// Model replies of one log file, in file order: [{ line, agentId, setting }].
export function modelReplies(file, harness) {
  const lines = splitLines(readFileSync(file, 'utf8'));
  const out = [];
  const efforts = new Map(); // Copilot CLI: agentId (or null) -> latest reasoningEffort
  lines.forEach((text, i) => {
    const rec = parseLine(text);
    if (!rec) return;
    if (harness === 'Claude Code') {
      if (rec.type !== 'assistant') return;
      const model = rec.message?.model;
      if (model === '<synthetic>') return;
      out.push({ line: i + 1, agentId: null, at: timeOf(rec), setting: shownSetting(model, rec.effort) });
      return;
    }
    const agentId = typeof rec.agentId === 'string' ? rec.agentId : null;
    if (rec.type === 'assistant.message') {
      out.push({ line: i + 1, agentId, at: timeOf(rec), setting: shownSetting(rec.data?.model, efforts.get(agentId)) });
    }
    if (typeof rec.data?.reasoningEffort === 'string') efforts.set(agentId, rec.data.reasoningEffort);
  });
  return out;
}

export function inOrderOfFirstUse(settings) {
  return [...new Set(settings)];
}

// Model Settings of the main session over the whole Conversation.
export function mainSettings(conv) {
  return inOrderOfFirstUse(
    modelReplies(conv.file, conv.harness)
      .filter((r) => r.agentId === null)
      .map((r) => r.setting),
  );
}

const MAIN = 'main';
const SUBAGENT = 'subagent';

function timeOf(rec) {
  return typeof rec.timestamp === 'string' ? rec.timestamp : '';
}

// Records of one log file that parse as JSON objects.
function recordsOf(file) {
  return splitLines(readFileSync(file, 'utf8')).map(parseLine).filter((r) => r !== null);
}

// Claude Code subagent name: the sibling `<agent>.meta.json` agentType, else `subagent`.
function claudeSubagentName(file) {
  const metaFile = file.replace(/\.jsonl$/, '.meta.json');
  if (!existsSync(metaFile)) return SUBAGENT;
  try {
    return part(JSON.parse(readFileSync(metaFile, 'utf8')).agentType) ?? SUBAGENT;
  } catch {
    return SUBAGENT;
  }
}

// Every run of the Conversation: { key, agent, at, replies }. The main run comes first.
function runsOf(meta) {
  if (meta.harness === 'Claude Code') {
    return meta.logFiles.map((file, i) => ({
      key: file,
      agent: i === 0 ? MAIN : claudeSubagentName(file),
      at: i === 0 ? '' : (recordsOf(file).map(timeOf).find((t) => t !== '') ?? ''),
      replies: modelReplies(file, meta.harness),
    }));
  }
  // Copilot CLI: one log file; each subagent run is the records of one agentId.
  const file = meta.logFiles[0];
  const recs = recordsOf(file);
  const replies = modelReplies(file, meta.harness);
  const names = new Map();
  for (const r of recs) {
    if (r.type === 'subagent.started' && typeof r.agentId === 'string') {
      names.set(r.agentId, part(r.data?.agentName) ?? SUBAGENT);
    }
  }
  const runs = [{ key: MAIN, agent: MAIN, at: '', replies: replies.filter((r) => r.agentId === null) }];
  const firstTimes = new Map();
  for (const r of recs) {
    if (typeof r.agentId !== 'string' || firstTimes.has(r.agentId)) continue;
    firstTimes.set(r.agentId, timeOf(r));
  }
  for (const [id, at] of firstTimes) {
    runs.push({
      key: id,
      agent: names.get(id) ?? SUBAGENT,
      at,
      replies: replies.filter((r) => r.agentId === id),
    });
  }
  return runs;
}

const byTimeThenKey = (a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.key < b.key ? -1 : a.key > b.key ? 1 : 0);

// The agents of a Conversation: [{agent, runs, settings}], `main` first, then subagent names in order of
// each run's first record time. A name's runs join into one entry; `settings` are in order of first use.
export function conversationAgents(meta) {
  const [main, ...subs] = runsOf(meta);
  const groups = new Map();
  for (const run of [...subs].sort(byTimeThenKey)) {
    if (!groups.has(run.agent)) groups.set(run.agent, { agent: run.agent, runs: 0, replies: [] });
    const group = groups.get(run.agent);
    group.runs += 1;
    group.replies.push(...run.replies);
  }
  const settingsOf = (replies) =>
    inOrderOfFirstUse(
      replies
        .map((r, i) => ({ ...r, i }))
        .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.i - b.i))
        .map((r) => r.setting),
    );
  return [
    { agent: MAIN, runs: 1, settings: settingsOf(main.replies) },
    ...[...groups.values()].map((g) => ({ agent: g.agent, runs: g.runs, settings: settingsOf(g.replies) })),
  ];
}

// The Copilot CLI mode at a line of one log file: the newMode of the last `session.mode_changed` before it,
// else the previousMode of the first one after it, else `interactive`.
export function activeMode(file, line) {
  const changes = splitLines(readFileSync(file, 'utf8'))
    .map((text, i) => ({ n: i + 1, rec: parseLine(text) }))
    .filter((x) => x.rec?.type === 'session.mode_changed');
  const modeOf = (v) => part(v) ?? UNKNOWN;
  const before = changes.findLast((c) => c.n < line);
  if (before) return modeOf(before.rec.data?.newMode);
  const after = changes.find((c) => c.n > line);
  if (after) return modeOf(after.rec.data?.previousMode);
  return 'interactive';
}

// The agent and Model Setting a quote ran on: `<agent> <setting>`, or `unknown`. A found Copilot CLI quote
// also shows its active mode: `<agent> <setting> (<mode>)`.
export function quotePair(meta, quote) {
  const found = locateQuote(meta, quote?.time, quote?.text);
  if (!found) return UNKNOWN;
  const runs = runsOf(meta);
  let run;
  if (meta.harness === 'Claude Code') {
    run = runs.find((r) => r.key === found.file);
  } else {
    const rec = parseLine(splitLines(readFileSync(found.file, 'utf8'))[found.line - 1] ?? '');
    const agentId = typeof rec?.agentId === 'string' ? rec.agentId : MAIN;
    run = runs.find((r) => r.key === agentId);
  }
  if (!run) return UNKNOWN;
  const replies = run.replies;
  const own = replies.find((r) => r.line === found.line);
  const after = replies.find((r) => r.line > found.line);
  const before = replies.findLast((r) => r.line < found.line);
  const setting = (own ?? after ?? before)?.setting;
  if (setting === undefined) return UNKNOWN;
  const pair = `${run.agent} ${setting}`;
  return meta.harness === 'Claude Code' ? pair : `${pair} (${activeMode(found.file, found.line)})`;
}

// `Ran on: main opus-5.5/high; junior-engineer haiku-5.5/low`; `Ran on: unknown` without quotes.
export function ranOnLine(meta, quotes) {
  const pairs = inOrderOfFirstUse((quotes ?? []).map((q) => quotePair(meta, q)));
  return `Ran on: ${pairs.length ? pairs.join('; ') : UNKNOWN}`;
}

// `Models: main: sonnet-5.5/medium; junior-engineer (3 runs): haiku-5.5/low`.
export function modelsLine(agents) {
  const parts = agents.map(({ agent, runs, settings }) => {
    const name = runs > 1 ? `${agent} (${runs} runs)` : agent;
    return `${name}: ${settings.length ? settings.join(', ') : UNKNOWN}`;
  });
  return `Models: ${parts.join('; ')}`;
}
