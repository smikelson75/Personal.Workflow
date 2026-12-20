import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { areasOf } from './areas.mjs';
import { findClaudeConversations, findCopilotConversations, parseLine } from './logs.mjs';
import { handoffsReadBy } from './handoffs.mjs';
import { activeMode } from './models.mjs';
import { gitToplevel, knownSkills } from './pool.mjs';
import { homeFor } from './home.mjs';
import { classify } from './records.mjs';
import { readReviewRecord } from './review-record.mjs';
import { renderTranscript } from './transcript.mjs';
import { skillAtVersion, sourceRoot } from './skill-version.mjs';
import { claudeSkillStart, copilotSkillStart, segmentUses } from './uses.mjs';

const USAGE = 'skill-review review-input <skill> <copilot|claude> <Conversation ID> [--out <dir>]';
const HARNESS = { copilot: 'Copilot CLI', claude: 'Claude Code' };
const IMPACT_RULES = fileURLToPath(new URL('../reviewer/impact-rules.md', import.meta.url));
const AUTOPILOT_RULE = 'In `autopilot` mode, not stopping to ask the Developer is not a rule break by itself.';
const BASE_DIR = 'Base directory for this skill:';
const NO_SKILL_TEXT = 'Skill text not found in the Conversation Log.';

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

function firstTimestamp(lines) {
  for (const line of lines) {
    const rec = parseLine(line);
    if (typeof rec?.timestamp === 'string' && !Number.isNaN(Date.parse(rec.timestamp))) return rec.timestamp;
  }
  return null;
}

// Claude Code subagent logs: <log folder>/<Conversation ID>/subagents/*.jsonl, sorted.
function subagentFiles(conv) {
  const dir = join(dirname(conv.file), conv.id, 'subagents');
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile() && e.name.endsWith('.jsonl'))
    .map((e) => join(dir, e.name))
    .sort();
}

// The skill text the Conversation Log holds and the time of the record that holds it, or null.
export function loggedSkill(conv, skill) {
  if (conv.harness === 'Copilot CLI') {
    for (const line of conv.lines) {
      const rec = parseLine(line);
      if (rec?.type === 'skill.invoked' && rec.data?.name === skill && typeof rec.data.content === 'string') {
        return { text: rec.data.content, at: rec.timestamp };
      }
    }
    return null;
  }
  const use = segmentUses(conv, claudeSkillStart).find((u) => u.skill === skill);
  if (!use) return null;
  for (let n = use.start; n <= conv.lines.length; n++) {
    const rec = parseLine(conv.lines[n - 1]);
    if (rec?.type !== 'user') continue;
    const { text } = classify(rec, 'Claude Code');
    const at = text.indexOf(BASE_DIR);
    if (at < 0) continue;
    const rest = text.slice(at);
    const nl = rest.search(/\r?\n/);
    return { text: nl < 0 ? '' : rest.slice(nl).trim(), at: rec.timestamp };
  }
  return null;
}

// Per Handoff, the brain-storm Area values at the version its writing Conversation ran with; Handoffs with none are left out.
function handoffAreas({ root, record, home, handoffs }) {
  const homeFile = join(home, '.claude', 'skills', 'brain-storm', 'SKILL.md');
  const sections = [];
  for (const h of handoffs) {
    const logged = h.writtenBy ? loggedSkill(h.writtenBy, 'brain-storm') : null;
    const at = skillAtVersion({ root, record, skill: 'brain-storm', home, start: h.writtenStart, logged });
    let text = null;
    if (at) text = at.skillText;
    else if (existsSync(homeFile)) text = readFileSync(homeFile, 'utf8');
    const values = text === null ? [] : areasOf(text);
    if (values.length) sections.push({ artifact: h.artifact, values });
  }
  return sections;
}

// True when <dir> holds a meta.json that parses to an object whose conversation and skill are strings.
function isEarlierReviewInput(dir) {
  const file = join(dir, 'meta.json');
  if (!existsSync(file)) return false;
  let meta;
  try {
    meta = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return false;
  }
  return meta !== null && typeof meta === 'object' && typeof meta.conversation === 'string' && typeof meta.skill === 'string';
}

// True when a Copilot CLI Conversation ran in autopilot: some record's active mode is autopilot.
// The mode changes only at session.mode_changed records, so one sample per mode segment covers every record.
function ranInAutopilot(conv) {
  if (conv.harness !== 'Copilot CLI') return false;
  const changes = conv.lines
    .map((text, i) => ({ n: i + 1, rec: parseLine(text) }))
    .filter((x) => x.rec?.type === 'session.mode_changed');
  if (!changes.length) return false;
  const samples = [1, ...changes.map((c) => c.n + 1)];
  return samples.some((line) => activeMode(conv.file, line) === 'autopilot');
}

// `review-input <skill> <copilot|claude> <Conversation ID> [--out <dir>]`: writes the Deep Review input folder.
export function reviewInputCommand(args, env, cwd) {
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

  const [skill, harnessKey, id] = positional;
  if (!skill || !harnessKey || !id) return fail('usage', USAGE);
  const known = knownSkills(home);
  if (!known.includes(skill)) {
    return { lines: [`skill-review failed: unknown-skill: ${skill}`, `known skills: ${known.join(', ')}`], code: 1 };
  }
  const harness = HARNESS[harnessKey];
  if (!harness) return fail('usage', USAGE);

  const projectRoot = gitToplevel(cwd);
  let copilotConvs = [];
  let claudeConvs = [];
  if (projectRoot) {
    copilotConvs = findCopilotConversations(env.SKILL_REVIEW_COPILOT_HOME || join(homedir(), '.copilot'), projectRoot);
    claudeConvs = findClaudeConversations(env.SKILL_REVIEW_CLAUDE_HOME || join(homedir(), '.claude'), projectRoot);
  }
  const convs = harness === 'Copilot CLI' ? copilotConvs : claudeConvs;
  const conv = convs.find((c) => c.id === id);
  if (!conv) return fail('log-missing', `${harness} ${id}`);
  const groups = [
    { convs: copilotConvs, start: copilotSkillStart },
    { convs: claudeConvs, start: claudeSkillStart },
  ];

  const logFiles = [conv.file, ...(harness === 'Claude Code' ? subagentFiles(conv) : [])];
  const { text, records } = renderTranscript(logFiles, harness);
  const start = firstTimestamp(conv.lines);
  const root = sourceRoot({ env, record, projectRoot });
  const logged = loggedSkill(conv, skill);
  const versioned = skillAtVersion({
    root,
    record,
    skill,
    home,
    start,
    logged,
  });
  let skillText = logged ? logged.text : NO_SKILL_TEXT;
  const uiFile = join(home, '.workflow-core', 'user-interaction.md');
  let uiText = existsSync(uiFile) ? readFileSync(uiFile, 'utf8') : '';
  if (versioned) {
    skillText = versioned.skillText;
    uiText = versioned.uiText ?? '';
  }
  const handoffs = handoffsReadBy({ projectRoot, groups, conv, skill });
  const areaSections = handoffAreas({ root, record, home, handoffs });
  const meta = {
    skill,
    harness,
    conversation: id,
    projectRoot,
    start,
    skillVersion: versioned ? versioned.version : null,
    versionFrom: versioned ? versioned.from : null,
    questionRules: versioned ? (versioned.uiText === null ? 'none' : 'version') : 'installed',
    skillText: versioned ? 'version' : logged ? 'log' : 'none',
    logFiles,
    handoffs: handoffs.map(({ writingSkill, artifact, commit }) => ({ writingSkill, artifact, commit })),
    createdAt: new Date(env.SKILL_REVIEW_NOW || Date.now()).toISOString(),
  };

  const outDir = resolve(outArg ?? join(tmpdir(), `skill-review-input-${basename(projectRoot)}-${skill}`));
  // Replace only a folder this command made earlier; never delete anything else.
  if (existsSync(outDir)) {
    if (!statSync(outDir).isDirectory()) return fail('out-not-empty', outDir);
    const empty = readdirSync(outDir).length === 0;
    if (!empty && !isEarlierReviewInput(outDir)) return fail('out-not-empty', outDir);
    rmSync(outDir, { recursive: true, force: true });
  }
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`);
  if (handoffs.length) {
    const handoffDir = join(outDir, 'handoffs');
    mkdirSync(handoffDir);
    for (const h of handoffs) {
      const base = h.isFolder ? join(handoffDir, h.name) : handoffDir;
      if (h.isFolder) mkdirSync(base);
      for (const f of h.files) writeFileSync(join(base, f.name), f.text);
    }
  }
  writeFileSync(join(outDir, 'transcript.md'), `# Conversation ${harness} ${id}\n\n${text}`);
  writeFileSync(join(outDir, 'skill.md'), skillText);
  writeFileSync(join(outDir, 'user-interaction.md'), uiText);
  if (areaSections.length) {
    const body = areaSections.map(({ artifact, values }) => [`## ${artifact}`, '', ...values.map((v) => `- ${v}`)].join('\n'));
    writeFileSync(join(outDir, 'areas.md'), `${body.join('\n\n')}\n`);
  }
  const rereads = handoffs.filter((h) => h.reread);
  if (rereads.length) {
    const lines = rereads.map(
      (h) => `Handoff re-read: ${h.artifact} was read ${h.reread.n} times with no compaction between. Revisions after it was written: ${h.reread.r}.`,
    );
    writeFileSync(join(outDir, 'handoff-rereads.md'), `${lines.join('\n')}\n`);
  }
  copyFileSync(IMPACT_RULES, join(outDir, 'impact-rules.md'));
  if (ranInAutopilot(conv)) writeFileSync(join(outDir, 'mode-rules.md'), `${AUTOPILOT_RULE}
`);

  return {
    lines: [
      `skill-review: review input: ${outDir}`,
      `transcript: ${records} records in ${logFiles.length} files`,
      `skill version: ${versioned ? versioned.version : 'unknown'}`,
    ],
    code: 0,
  };
}
