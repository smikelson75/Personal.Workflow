// The Review Record as a readable view (R60): Causes by state, requirements misses with no Cause, and the
// pending Handoffs. Pure: no files, no clock; `now` is passed in and the given record is never changed.
import { compareIds } from './observations.mjs';
import { installOf } from './installs.mjs';

const STATES = ['confirmed', 'changed', 'watching', 'improved', 'dismissed'];
const IMPACTS = ['Critical', 'High', 'Medium', 'Low'];
const DAY_MS = 86400000;

const rankOf = (impact) => {
  const rank = IMPACTS.indexOf(impact);
  return rank === -1 ? IMPACTS.length : rank;
};

// Impact first (Critical first), then the most Observations, then the lowest ID number.
function byImpactThenCount(a, b) {
  return rankOf(a.impact) - rankOf(b.impact)
    || (b.observations ?? []).length - (a.observations ?? []).length
    || compareIds(a.id, b.id);
}

function byImpactThenId(a, b) {
  return rankOf(a.impact) - rankOf(b.impact) || compareIds(a.id, b.id);
}

// The installation of a changed Cause: its earliest install that holds the change commit, else the tracker's
// commit time, else not yet installed.
function installation(record, cause) {
  const install = installOf(record, cause);
  if (install) return `installed ${install.version}`;
  return cause.trackerCommitAt ? 'installed at commit time' : 'not yet installed';
}

function stateText(record, cause) {
  if (cause.state === 'dismissed') {
    const { reason = '', name = null } = cause.dismissed ?? {};
    return `dismissed (${[reason, name].filter(Boolean).join(', ')})`;
  }
  if (cause.state === 'changed') return `changed, ${installation(record, cause)}`;
  return cause.state;
}

// One Cause entry: its header and field lines, then its description after a blank line when present.
function entryText(record, cause) {
  const ids = [...(cause.observations ?? [])].sort(compareIds);
  const lines = [
    `### ${cause.id} ${cause.part} ${cause.step}`,
    `State: ${stateText(record, cause)}`,
    `Impact: ${cause.impact ?? 'none'}`,
  ];
  if (cause.gapArea) lines.push(`Question gap: ${cause.gapArea}`);
  lines.push(
    `Observations: ${ids.join(', ')} (${ids.length})`,
    `Chances to recur: ${(cause.chances ?? []).length}`,
    `Outcome: ${cause.outcome}`,
  );
  if (cause.state === 'confirmed' && cause.fixType) {
    lines.push(`Fix type: ${cause.fixType}`, `Fix reason: ${cause.fixReason}`);
  }
  if (cause.state === 'changed') {
    if (cause.changeCommit) lines.push(`Change commit: ${cause.changeCommit}`);
    if (cause.confidence != null) lines.push(`Offered confidence: ${cause.confidence}%`);
  }
  if (cause.follows) lines.push(`Follows: ${cause.follows}`);
  const description = String(cause.description ?? '').trim();
  return description ? [...lines, '', description].join('\n') : lines.join('\n');
}

// A `## <heading>` block: its entries separated by blank lines, or `None.` when there are none.
function section(heading, entries) {
  return [heading, ...(entries.length ? entries : ['None.'])].join('\n\n');
}

// Requirements misses with no Cause, listed under each of their Areas, Areas sorted.
function missesSection(record) {
  const misses = (record.observations ?? []).filter(
    (o) => o.missLabel === 'requirements miss' && (o.causes ?? []).length === 0,
  );
  const byArea = new Map();
  for (const o of misses) {
    for (const area of o.area ?? []) {
      if (!byArea.has(area)) byArea.set(area, []);
      byArea.get(area).push(o);
    }
  }
  const areas = [...byArea.keys()].sort().map((area) => {
    const rows = [...byArea.get(area)].sort(byImpactThenId).map((o) => `- ${o.id} ${o.impact}: ${String(o.description ?? '').trim()}`);
    return [`### ${area}`, ...rows].join('\n');
  });
  return section('## Requirements misses', areas);
}

// Handoffs still pending, sorted by artifact, with their age in whole days.
function pendingSection(record, now) {
  const nowMs = Date.parse(now);
  const pending = (record.handoffs ?? [])
    .filter((h) => h.state === 'pending')
    .sort((a, b) => (a.artifact < b.artifact ? -1 : a.artifact > b.artifact ? 1 : 0));
  const rows = pending.map((h) => {
    const days = Math.floor((nowMs - Date.parse(h.writtenAt)) / DAY_MS);
    return `- ${h.artifact} (${h.writingSkill} -> ${h.usingSkill}), ${days} days`;
  });
  return section('## Pending Handoffs', rows);
}

// Whole-file text of the Review Record view, built from the Review Record alone.
export function renderView(record, now) {
  const causes = record.causes ?? [];
  const blocks = ['# Review Record'];
  for (const state of STATES) {
    const entries = causes
      .filter((c) => c.state === state)
      .sort(byImpactThenCount)
      .map((c) => entryText(record, c));
    blocks.push(section(`## ${state}`, entries));
  }
  blocks.push(missesSection(record), pendingSection(record, now));
  return blocks.join('\n\n') + '\n';
}
