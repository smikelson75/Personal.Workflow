// The Executive Summary of one run (R60): its header lines, then the locked report word for word.
import { readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { localTime, openingRequest, quote } from './entries.mjs';
import { splitLines } from './logs.mjs';
import { claudeSkillStart, copilotSkillStart, segmentUses } from './uses.mjs';

const timeText = (value) => {
  const ms = Date.parse(value ?? '');
  return Number.isNaN(ms) ? 'unknown' : localTime(ms);
};

// The reviewed Conversation read from its main log, or null when the log cannot be read.
export function readConversation(meta) {
  try {
    const lines = splitLines(readFileSync(meta.logFiles[0], 'utf8'));
    return { harness: meta.harness, id: meta.conversation, lines };
  } catch {
    return null;
  }
}

// The quoted opening request of the first use of `skill`; empty when the log holds no such use.
export function openingOf(conversation, skill) {
  const isStart = conversation.harness === 'Claude Code' ? claudeSkillStart : copilotSkillStart;
  const use = segmentUses(conversation, isStart).find((u) => u.skill === skill);
  return use ? quote(openingRequest(conversation, use)) : '';
}

// The Home Repo's current workflow version and the source commit its newest install record names.
export function workflowVersion(home, record) {
  let version = null;
  try {
    version = JSON.parse(readFileSync(join(home, '.git', 'personal-workflow', 'manifest.json'), 'utf8'))?.version;
  } catch {
    version = null;
  }
  if (typeof version !== 'string' || version === 'none') return { version: 'unknown', source: 'unknown' };
  const install = (record.installs ?? []).findLast((i) => i.version === version);
  return { version, source: install?.source ?? 'unknown' };
}

const PROPOSED = ['seen', 'partial'];
const SECRET_REMOVED = /^notice: secret-removed: (\d+) quotes$/;

// One `## <name>` section: its heading, a blank line, and the body (`None.` when empty).
export const summarySection = (name, body) => [`## ${name}`, '', ...(body.length ? body : ['None.'])];

// What the Developer did to one asked Recheck row: rejected, or moved to the Cause IDs its proposal traces to.
// `changes` is the Developer's changes.json or null; `result` is reviewRecord's result.
export function recheckMove(row, result, changes) {
  if (changes?.observations?.[row.label]?.reject === true) return { rejected: true, movedTo: [] };
  const proposal = result.proposals.find((p) => p.label === row.label);
  const ids = [...new Set((proposal?.traces ?? []).map((t) => t.cause?.id).filter(Boolean))];
  const moved = proposal !== undefined && ids.length > 0 && !ids.includes(row.id);
  return { rejected: false, movedTo: moved ? ids : [] };
}

// The suffix a Recheck line shows for a move or a rejection; empty when the Developer changed nothing.
export function moveText(move) {
  if (move.rejected) return ', rejected';
  return move.movedTo.length ? `, moved to ${move.movedTo.join(', ')}` : '';
}

// `- <id> <part> <step>: <effective>[, moved to <ids>|, rejected][. Quote <time>: "<text>"]`
// A `seen` or `partial` row is followed by a `  - Ran on: ...` line when `ranOnOf` is given.
function recheckLines(row, result, changes, ranOnOf) {
  const cause = result.record.causes.find((c) => c.id === row.id);
  const quoted = PROPOSED.includes(row.effective) && row.quote ? `. Quote ${row.quote.time}: "${row.quote.text}"` : '';
  const move = moveText(recheckMove(row, result, changes));
  const lines = [`- ${row.id} ${cause.part} ${cause.step}: ${row.effective}${move}${quoted}`];
  if (ranOnOf && PROPOSED.includes(row.effective)) lines.push(`  - ${ranOnOf(row.quote ? [row.quote] : [])}`);
  return lines;
}

// The Review Record changes of one review: its Observations, every touched Cause, the Developer's changes,
// the Handoffs reviewed, and the Deep mark.
function recordChangeLines(result) {
  const { record } = result;
  const lines = [];
  for (const proposal of result.proposals) {
    const o = record.observations.find((x) => x.id === proposal.id);
    const where = o.causes.length ? o.causes.join(', ') : `Area: ${o.area.join(', ')}`;
    lines.push(`- Observation ${o.id} ${o.impact}: ${where}`);
  }
  for (const state of result.causes) {
    const cause = record.causes.find((c) => c.id === state.id);
    const last = cause.fixes.at(-1);
    const offered = state.steps.some((s) => s === 'improved' || s === 'unchanged') && typeof last?.confidence === 'number';
    const impact = cause.impact ?? 'no Impact';
    const count = `${cause.observations.length} Observations, ${cause.chances.length} chances`;
    const note = offered ? ` (offered at ${last.confidence}%)` : '';
    lines.push(`- Cause ${cause.id} ${state.before} -> ${state.steps.join(' -> ')}, ${impact}, ${count}${note}`);
  }
  lines.push(...result.changes.map((c) => `- Developer: ${c}`));
  lines.push(...result.handoffs.map((id) => `- Handoff reviewed: ${id}`));
  lines.push(`- Deep mark: ${result.deep.key} deep for ${result.deep.skill}`);
  return lines;
}

// The notices in order (pool, locked, Recheck): exact duplicates dropped, every secret-removed line merged into
// one that sums their counts, placed where the first one was.
function noticeLines(lists) {
  const out = [];
  const seen = new Set();
  let secret = null;
  for (const line of lists.flat()) {
    const found = SECRET_REMOVED.exec(line);
    if (found) {
      if (!secret) {
        secret = { count: 0 };
        out.push(secret);
      }
      secret.count += Number(found[1]);
      continue;
    }
    if (seen.has(line)) continue;
    seen.add(line);
    out.push(line);
  }
  return out.map((x) => (typeof x === 'string' ? x : `notice: secret-removed: ${x.count} quotes`));
}

// The sections after the locked report: Recheck, Review Record changes, and Notices (omitted when empty).
// `notices` is {pool, locked, recheck, spend, ste}, each a list of notice lines.
// `unknownTypes` is the body of the last section, `## Unknown Record Types`; none leaves the section out.
export function reviewSections({ result, changes, notices, ranOnOf = null, unknownTypes = null }) {
  const sections = [
    summarySection('Recheck', result.recheck.flatMap((row) => recheckLines(row, result, changes, ranOnOf))),
    summarySection('Review Record changes', recordChangeLines(result)),
  ];
  const lines = noticeLines([notices.pool, notices.locked, notices.recheck, notices.spend ?? [], notices.ste ?? []]);
  if (lines.length) sections.push(summarySection('Notices', lines));
  if (unknownTypes) sections.push(summarySection('Unknown Record Types', unknownTypes));
  return sections;
}

export const MISSING_LOG_NOTICE = 'notice: reviewer-log-missing';

// `spend` is {tokens, minutes} of this run's reviewer, or null when no reviewer log was found.
const spendLine = (spend) => `Spend: ${spend ? `${spend.tokens} tokens, ${spend.minutes} minutes` : 'unknown'}`;

const NOTICES = '\n## Notices\n\n';
const UNKNOWN_TYPES = '\n## Unknown Record Types\n';

// A rendered summary with its Spend line and its missing-reviewer-log notice brought up to date with `spend`.
// A Notices section left empty is dropped.
export function withSpend(summary, spend) {
  const whole = summary.replace(/^Spend: .*$/m, () => spendLine(spend));
  // The Unknown Record Types section ends the summary and stays as it is.
  const tailAt = whole.lastIndexOf(UNKNOWN_TYPES);
  const tail = tailAt < 0 ? '' : whole.slice(tailAt);
  const text = tailAt < 0 ? whole : whole.slice(0, tailAt);
  return `${withNotices(text, spend)}${tail}`;
}

function withNotices(text, spend) {
  const at = text.lastIndexOf(NOTICES);
  const body = at < 0 ? text : text.slice(0, at);
  const notices = at < 0 ? [] : text.slice(at + NOTICES.length).split('\n').filter((l) => l !== '');
  if (spend === null && notices.includes(MISSING_LOG_NOTICE)) return text;
  const kept = notices.filter((l) => l !== MISSING_LOG_NOTICE);
  if (spend === null) kept.push(MISSING_LOG_NOTICE);
  return kept.length ? `${body}${NOTICES}${kept.join('\n')}\n` : body;
}

// `locked` is the whole text of locked-report.md; it is appended unchanged, then each of `sections`.
// `models` is the Models line (models.mjs modelsLine) of the reviewed Conversation.
export function renderSummary({ meta, now, pickedFrom, opening, workflow, locked, models, spend = null, sections = [] }) {
  const header = [
    `# Skill Review - ${meta.skill} - ${basename(meta.projectRoot ?? '')} - ${timeText(now)}`,
    '',
    `Conversation: ${meta.harness} ${meta.conversation}, started ${timeText(meta.start)}, opening request "${opening}"`,
    models,
    `Picked from: ${pickedFrom}`,
    `Skill version: ${meta.skillVersion ?? 'unknown'}`,
    `Workflow version: ${workflow.version} (source ${workflow.source})`,
    spendLine(spend),
    '',
  ];
  const tail = sections.map((lines) => `\n${lines.join('\n')}\n`).join('');
  return `${header.join('\n')}\n${locked}${tail}`;
}
