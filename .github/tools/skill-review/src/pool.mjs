import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { conversationFacts, formatTokens, tokensOrder, triageOrder } from './entries.mjs';
import { CLAUDE_TYPES, COPILOT_TYPES, findClaudeConversations, findCopilotConversations, parseLine } from './logs.mjs';
import { homeFor } from './home.mjs';
import { readReviewRecord } from './review-record.mjs';
import { claudeSkillStart, copilotSkillStart, segmentUses } from './uses.mjs';

// A Conversation whose last record is newer than this is running and stays out of every Pool.
export const IDLE_MS = 15 * 60 * 1000;
const LIST_SIZE = 3;

function fail(category, detail) {
  return { lines: [`skill-review failed: ${category}: ${detail}`], code: 1 };
}

function skillDirs(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => ({ name: e.name, path: join(dir, e.name) }));
}

// Sorted names of folders holding SKILL.md under .claude/skills/*/ and .workflow-core/language-addons/*/*/.
export function knownSkills(home) {
  const names = new Set();
  for (const s of skillDirs(join(home, '.claude', 'skills'))) {
    if (existsSync(join(s.path, 'SKILL.md'))) names.add(s.name);
  }
  for (const stack of skillDirs(join(home, '.workflow-core', 'language-addons'))) {
    for (const role of skillDirs(stack.path)) {
      if (existsSync(join(role.path, 'SKILL.md'))) names.add(role.name);
    }
  }
  return [...names].sort();
}

export function gitToplevel(cwd) {
  const res = spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd, encoding: 'utf8' });
  return res.status === 0 ? resolve(res.stdout.trim()) : null;
}

export function nowOf(env) {
  const t = env.SKILL_REVIEW_NOW ? Date.parse(env.SKILL_REVIEW_NOW) : NaN;
  return Number.isNaN(t) ? Date.now() : t;
}

function byId(a, b) {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

// Time of the last record that carries a timestamp, or null.
export function lastTimestamp(conv) {
  for (let i = conv.lines.length - 1; i >= 0; i--) {
    const rec = parseLine(conv.lines[i]);
    const t = typeof rec?.timestamp === 'string' ? Date.parse(rec.timestamp) : NaN;
    if (!Number.isNaN(t)) return t;
  }
  return null;
}

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

// The Home Repo's manifest version when no install records it, else null. Unreadable manifests are ignored.
export function unrecordedInstall(home, record) {
  const file = join(home, '.git', 'personal-workflow', 'manifest.json');
  if (!existsSync(file)) return null;
  const version = readJson(file)?.version;
  if (typeof version !== 'string' || version === 'none') return null;
  if ((record.installs ?? []).some((i) => i.version === version)) return null;
  return version;
}

// Returns {notices, missing, pools: Map<skill, Conversation[]>}; each Conversation carries the uses of that skill.
// includeDeep keeps Conversations already marked deep for their skill.
export function buildPools({ home, projectRoot, env, now, record, known = knownSkills(home), includeDeep = false }) {
  const copilotHome = env.SKILL_REVIEW_COPILOT_HOME || join(homedir(), '.copilot');
  const claudeHome = env.SKILL_REVIEW_CLAUDE_HOME || join(homedir(), '.claude');
  const copilot = projectRoot ? findCopilotConversations(copilotHome, projectRoot).sort(byId) : [];
  const claude = projectRoot ? findClaudeConversations(claudeHome, projectRoot).sort(byId) : [];

  const notices = [];
  const version = unrecordedInstall(home, record);
  if (version) notices.push(`notice: unrecorded-install: ${version}`);
  const missing = [];
  if (!copilot.length) {
    notices.push('notice: no-conversation-log: Copilot CLI');
    missing.push('No Copilot CLI Conversation Log for this Project Repo.');
  }
  if (!claude.length) {
    notices.push('notice: no-conversation-log: Claude Code');
    missing.push('No Claude Code Conversation Log for this Project Repo.');
  }

  const pools = new Map();
  const groups = [
    { convs: copilot, start: copilotSkillStart, types: COPILOT_TYPES },
    { convs: claude, start: claudeSkillStart, types: CLAUDE_TYPES },
  ];
  for (const { convs, start, types } of groups) {
    for (const conv of convs) {
      const last = lastTimestamp(conv);
      if (last !== null && now - last < IDLE_MS) continue;
      const bySkill = new Map();
      for (const use of segmentUses(conv, start)) {
        if (!known.includes(use.skill)) continue;
        if (!bySkill.has(use.skill)) bySkill.set(use.skill, []);
        bySkill.get(use.skill).push(use);
      }
      for (const [skill, uses] of bySkill) {
        if (!includeDeep && record.deep?.[skill]?.[`${conv.harness}:${conv.id}`]) continue;
        if (!pools.has(skill)) pools.set(skill, []);
        pools.get(skill).push({ ...conv, uses });
      }
    }
  }
  return { notices, missing, pools };
}

function parsePoolArgs(args) {
  const out = { skill: null, outFile: null };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--out') out.outFile = args[++i] ?? null;
    else if (!args[i].startsWith('--') && out.skill === null) out.skill = args[i];
  }
  return out;
}

// `pool [<skill>] [--out <file>]`. Checks, in order: Home layout, readable record, known skill.
export function poolCommand(args, env, cwd) {
  const { skill, outFile: outArg } = parsePoolArgs(args);
  const home = homeFor(env);
  if (!home) return fail('home-layout-required', 'start the Harness with the Launch Script');

  let record;
  try {
    record = readReviewRecord(home);
  } catch (err) {
    if (err.category) return fail(err.category, err.detail);
    throw err;
  }

  const known = knownSkills(home);
  if (skill !== null && !known.includes(skill)) {
    return { lines: [`skill-review failed: unknown-skill: ${skill}`, `known skills: ${known.join(', ')}`], code: 1 };
  }

  const projectRoot = gitToplevel(cwd);
  const { notices, missing, pools } = buildPools({ home, projectRoot, env, now: nowOf(env), record, known });
  const lines = [...missing];
  if (skill === null) {
    const names = [...pools.keys()].sort();
    if (!names.length) lines.push('skill-review: nothing to review');
    for (const name of names) lines.push(`${name} (${pools.get(name).length} in Pool)`);
    return { lines, code: 0 };
  }
  const members = pools.get(skill) ?? [];
  if (!members.length) {
    lines.push(`skill-review: nothing to review for ${skill}`);
    return { lines, code: 0 };
  }

  const facts = members.map((conv) => conversationFacts(conv, skill, record));
  const triage = [...facts].sort(triageOrder).slice(0, LIST_SIZE);
  const byTokens = [...facts].sort(tokensOrder).slice(0, LIST_SIZE);
  const entries = {};

  lines.push('Triage');
  triage.forEach((f, i) => {
    entries[String(i + 1)] = { harness: f.harness, id: f.id };
    lines.push(`${i + 1}. ${f.text}`, `   Why: ${f.reason}`);
  });
  lines.push('Tokens');
  byTokens.forEach((f, i) => {
    const n = LIST_SIZE + 1 + i;
    entries[String(n)] = { harness: f.harness, id: f.id };
    const rank = triage.indexOf(f);
    lines.push(`${n}. ${f.text}, ${formatTokens(f.tokens)}${rank >= 0 ? ` (also ${rank + 1})` : ''}`);
  });
  lines.push(`R. Random: one Conversation from the Pool of ${facts.length}`);

  const outFile =resolve(outArg ?? join(tmpdir(), `skill-review-pool-${basename(projectRoot ?? cwd)}-${skill}.json`));
  const pool = [...facts].sort(triageOrder).map((f) => ({ harness: f.harness, id: f.id, text: f.text }));
  mkdirSync(dirname(outFile), { recursive: true });
  writeFileSync(outFile, JSON.stringify({ skill, entries, pool, notices }, null, 2) + '\n');
  lines.push(`skill-review: pool file: ${outFile}`);
  return { lines, code: 0 };
}
