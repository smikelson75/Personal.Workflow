import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { parseLine } from './logs.mjs';
import { classify } from './records.mjs';
import { segmentUses } from './uses.mjs';

const GRADUATED = /^[\s>*_-]*Status[\s*_]*:[\s*_]*graduated\b/im;
const FINAL = /^[\s>*_-]*Status[\s*_]*:[\s*_]*final\b/im;

function normPath(p, isFolder = false) {
  const s = resolve(p).replace(/\\/g, '/').toLowerCase();
  return isFolder && !s.endsWith('/') ? `${s}/` : s;
}

function listMdFiles(dir, suffix = '.md') {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile() && e.name.endsWith(suffix))
    .map((e) => e.name);
}

function listSubdirs(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name);
}

function collectArtifacts(projectRoot) {
  const out = [];
  for (const name of listMdFiles(join(projectRoot, '.workflow', 'incubations'))) {
    const rel = `.workflow/incubations/${name}`;
    if (GRADUATED.test(readFileSync(join(projectRoot, rel), 'utf8'))) {
      out.push({ writingSkill: 'incubate', usingSkill: 'brain-storm', artifact: rel, isFolder: false });
    }
  }
  for (const name of listMdFiles(join(projectRoot, '.workflow', 'sessions'))) {
    const rel = `.workflow/sessions/${name}`;
    if (FINAL.test(readFileSync(join(projectRoot, rel), 'utf8'))) {
      out.push({ writingSkill: 'brain-storm', usingSkill: 'behavior-spec', artifact: rel, isFolder: false });
    }
  }
  for (const name of listMdFiles(join(projectRoot, '.workflow', 'specs'), '-spec.md')) {
    out.push({
      writingSkill: 'behavior-spec',
      usingSkill: 'work-planner',
      artifact: `.workflow/specs/${name}`,
      isFolder: false,
    });
  }
  for (const slug of listSubdirs(join(projectRoot, '.workflow', 'plans'))) {
    out.push({
      writingSkill: 'work-planner',
      usingSkill: 'pull-work',
      artifact: `.workflow/plans/${slug}/`,
      isFolder: true,
    });
  }
  return out.map((a) => ({ ...a, target: normPath(join(projectRoot, a.artifact), a.isFolder) }));
}

function matchesArtifact(projectRoot, touchPath, artifact) {
  const normTouch = normPath(resolve(projectRoot, touchPath));
  return artifact.isFolder ? normTouch.startsWith(artifact.target) : normTouch === artifact.target;
}

function compareText(a, b) {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

function compareEnd(a, b) {
  const ta = Date.parse(a.timestamp);
  const tb = Date.parse(b.timestamp);
  if (!Number.isNaN(ta) && !Number.isNaN(tb) && ta !== tb) return ta - tb;
  if (a.timestamp !== b.timestamp) return compareText(a.timestamp, b.timestamp);
  if (a.harness !== b.harness) return compareText(a.harness, b.harness);
  return compareText(a.conversation, b.conversation);
}

const COMMIT_COMMAND = /\bgit\b[^\n;&|]*\bcommit\b/;
const COMMIT_BEFORE_MS = 2000;
const COMMIT_AFTER_MS = 120000;
const SHELL_TOOLS_COPILOT = new Set(['powershell', 'bash', 'shell']);
const SHELL_TOOLS_CLAUDE = new Set(['Bash', 'PowerShell']);

// The shell command strings a record launched, in either harness's shape.
function shellCommands(rec) {
  const out = [];
  if (
    rec.type === 'tool.execution_start' &&
    SHELL_TOOLS_COPILOT.has(rec.data?.toolName) &&
    typeof rec.data?.arguments?.command === 'string'
  ) {
    out.push(rec.data.arguments.command);
  }
  if (rec.type === 'assistant' && Array.isArray(rec.message?.content)) {
    for (const block of rec.message.content) {
      if (
        block?.type === 'tool_use' &&
        SHELL_TOOLS_CLAUDE.has(block.name) &&
        typeof block.input?.command === 'string'
      ) {
        out.push(block.input.command);
      }
    }
  }
  return out;
}

// Committer times (ms) of commits touching the artifact; empty when git fails.
function commitTimesOf(projectRoot, artifact) {
  const listing = gitOut(projectRoot, [
    'log',
    '--no-show-signature',
    '--no-follow',
    '--all',
    '--format=%cI',
    '--',
    artifact,
  ]);
  if (listing === null) return [];
  return listing
    .split('\n')
    .map((l) => Date.parse(l.trim()))
    .filter((ms) => !Number.isNaN(ms));
}

// The record on a 1-based line of a Conversation when it has a timestamp, else null.
function timedRecord(conv, line) {
  const rec = parseLine(conv.lines[line - 1]);
  return rec && typeof rec.timestamp === 'string' && rec.timestamp ? rec : null;
}

function readsArtifact({ projectRoot, rec, harness, art }) {
  const { touches } = classify(rec, harness);
  return touches.some((t) => !t.write && matchesArtifact(projectRoot, t.path, art));
}

// True for a shell record that holds a commit call at a time `committedNear` accepts.
function isCommitNear(rec, committedNear) {
  const ms = Date.parse(rec.timestamp);
  const commitCall = shellCommands(rec).some((cmd) => COMMIT_COMMAND.test(cmd));
  return commitCall && !Number.isNaN(ms) && committedNear(ms);
}

// Touches of `art` inside uses of `skill`: write true for writes, false for reads.
// A write also includes a shell record holding a commit call near a commit of the artifact.
function touchesIn({ projectRoot, uses, skill, art, write }) {
  const found = [];
  let commits = null;
  const committedNear = (ms) => {
    if (commits === null) commits = commitTimesOf(projectRoot, art.artifact);
    return commits.some((c) => c >= ms - COMMIT_BEFORE_MS && c <= ms + COMMIT_AFTER_MS);
  };
  for (const { conv, use } of uses) {
    if (use.skill !== skill) continue;
    for (let line = use.start; line <= use.end; line++) {
      const rec = timedRecord(conv, line);
      if (!rec) continue;
      const { touches } = classify(rec, conv.harness);
      let hit = touches.some((t) => Boolean(t.write) === write && matchesArtifact(projectRoot, t.path, art));
      if (!hit && write) hit = isCommitNear(rec, committedNear);
      if (hit) {
        found.push({
          timestamp: rec.timestamp,
          harness: conv.harness,
          conversation: conv.id,
          file: conv.file,
          line,
        });
      }
    }
  }
  return found;
}

// Files whose bytes and sections make up the artifact: the file itself, or the .md files directly inside a folder.
function artifactFiles(projectRoot, art) {
  const abs = join(projectRoot, art.artifact);
  if (!art.isFolder) return [abs];
  return listMdFiles(abs).map((name) => join(abs, name));
}

function artifactSize(projectRoot, art) {
  let bytes = 0;
  let sections = 0;
  for (const file of artifactFiles(projectRoot, art)) {
    bytes += statSync(file).size;
    sections += (readFileSync(file, 'utf8').match(/^## /gm) ?? []).length;
  }
  return { bytes, sections };
}

// Commits touching the artifact whose committer date is after writtenAt; 0 when git fails.
function revisionsAfter(projectRoot, artifact, writtenAt) {
  const res = spawnSync('git', ['log', '--no-show-signature', '--no-follow', '--format=%cI', '--', artifact], {
    cwd: projectRoot,
    encoding: 'utf8',
  });
  if (res.status !== 0) return 0;
  const written = Date.parse(writtenAt);
  return res.stdout
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && Date.parse(l) > written).length;
}

// Read touches of the artifact inside the using use (the use holding using.line); 0 when there is no using.
function readsInUse({ projectRoot, uses, art, using }) {
  if (!using) return 0;
  const hit = uses.find(
    ({ conv, use }) =>
      conv.harness === using.harness &&
      conv.id === using.conversation &&
      use.start <= using.line &&
      using.line <= use.end,
  );
  if (!hit) return 0;
  let n = 0;
  for (let line = hit.use.start; line <= hit.use.end; line++) {
    const rec = timedRecord(hit.conv, line);
    if (rec && readsArtifact({ projectRoot, rec, harness: hit.conv.harness, art })) n++;
  }
  return n;
}

// Every skill use of the groups' Conversations, without the skill-review uses.
function skillUses(groups) {
  const uses = [];
  for (const { convs, start } of groups) {
    for (const conv of convs) {
      for (const use of segmentUses(conv, start)) {
        if (use.skill !== 'skill-review') uses.push({ conv, use });
      }
    }
  }
  return uses;
}

// The pending Handoff entry of an artifact, or null when no use of its writing skill wrote it.
function handoffEntry({ projectRoot, uses, art, id }) {
  const writes = touchesIn({ projectRoot, uses, skill: art.writingSkill, art, write: true });
  if (!writes.length) return null;
  writes.sort(compareEnd);
  const w = writes[0];

  const writtenMs = Date.parse(w.timestamp);
  const reads = touchesIn({ projectRoot, uses, skill: art.usingSkill, art, write: false }).filter(
    (r) => Date.parse(r.timestamp) > writtenMs,
  );
  reads.sort(compareEnd);
  const r = reads[0];

  const using = r ? { harness: r.harness, conversation: r.conversation, file: r.file, line: r.line } : null;
  const { bytes, sections } = artifactSize(projectRoot, art);
  const revisionsAfterWrite = revisionsAfter(projectRoot, art.artifact, w.timestamp);
  const inUse = readsInUse({ projectRoot, uses, art, using });
  const flags = [];
  if (revisionsAfterWrite >= 1) flags.push({ kind: 'artifact-revised' });
  if (inUse >= 3) flags.push({ kind: 'artifact-reread' });

  return {
    id,
    writingSkill: art.writingSkill,
    usingSkill: art.usingSkill,
    artifact: art.artifact,
    state: 'pending',
    writtenAt: w.timestamp,
    writing: { harness: w.harness, conversation: w.conversation, file: w.file, line: w.line },
    using,
    signals: { bytes, sections, revisionsAfterWrite, readsInUse: inUse },
    flags,
  };
}

export function findHandoffs({ projectRoot, groups, skill = null, handoffs = [] }) {
  if (!projectRoot) return [];
  const artifacts = collectArtifacts(projectRoot);
  if (!artifacts.length) return [];

  const reviewed = new Set((handoffs ?? []).filter((h) => h?.state === 'reviewed').map((h) => h.id));
  const uses = skillUses(groups);

  const entries = [];
  for (const art of artifacts) {
    const id = `${art.writingSkill}:${art.artifact}`;
    if (reviewed.has(id)) continue;
    if (skill !== null && art.writingSkill !== skill && art.usingSkill !== skill) continue;

    const entry = handoffEntry({ projectRoot, uses, art, id });
    if (entry) entries.push(entry);
  }

  entries.sort((a, b) => compareText(a.id, b.id));
  return entries;
}

function gitOut(projectRoot, args) {
  const res = spawnSync('git', ['-C', projectRoot, ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return res.status === 0 ? res.stdout : null;
}

function firstStart(conv) {
  for (const line of conv.lines) {
    const rec = parseLine(line);
    if (typeof rec?.timestamp === 'string' && !Number.isNaN(Date.parse(rec.timestamp))) return rec.timestamp;
  }
  return null;
}

// The latest start, at or before the using start, of a Conversation that wrote the artifact; the using start when none.
// Returns {start, key}: key is the `harness\nconversation` of the picked writer, or null when start falls back.
function writtenStartOf(writes, usingStart, startOf) {
  const usingMs = Date.parse(usingStart);
  let best = null;
  let bestKey = null;
  let bestMs = -Infinity;
  for (const w of writes) {
    const key = `${w.harness}\n${w.conversation}`;
    const s = startOf.get(key);
    const ms = s ? Date.parse(s) : NaN;
    if (Number.isNaN(ms) || ms > usingMs) continue;
    if (ms > bestMs) {
      best = s;
      bestKey = key;
      bestMs = ms;
    }
  }
  return best === null ? { start: usingStart, key: null } : { start: best, key: bestKey };
}

const REREAD_MIN = 3;

function isCompaction(rec, harness) {
  return harness === 'Copilot CLI'
    ? rec.type === 'session.compaction_complete'
    : rec.type === 'system' && rec.subtype === 'compact_boundary';
}

const wholeSeconds = (ms) => Math.floor(ms / 1000);

// The highest read count of the artifact in one context of one use.
function usePeak({ projectRoot, conv, use, art }) {
  let count = 0;
  let peak = 0;
  for (let line = use.start; line <= use.end; line++) {
    const rec = parseLine(conv.lines[line - 1]);
    if (!rec) continue;
    if (isCompaction(rec, conv.harness)) {
      count = 0;
      continue;
    }
    if (typeof rec.timestamp !== 'string' || !rec.timestamp) continue;
    if (readsArtifact({ projectRoot, rec, harness: conv.harness, art })) {
      count++;
      if (count > peak) peak = count;
    }
  }
  return peak;
}

// The highest read count of the artifact in one context of one use, with the first use that reaches it.
function rereadPeak({ projectRoot, ownUses, art }) {
  let best = null;
  for (const { conv, use } of ownUses) {
    const peak = usePeak({ projectRoot, conv, use, art });
    if (peak > (best?.n ?? 0)) best = { n: peak, conv, use };
  }
  return best;
}

// First and last record times (ms) of a use.
function useSpan(conv, use) {
  let first = NaN;
  let last = NaN;
  for (let line = use.start; line <= use.end; line++) {
    const rec = parseLine(conv.lines[line - 1]);
    if (typeof rec?.timestamp !== 'string') continue;
    const ms = Date.parse(rec.timestamp);
    if (Number.isNaN(ms)) continue;
    if (Number.isNaN(first)) first = ms;
    last = ms;
  }
  return { first, last };
}

// {n, r} when the artifact was read 3 or more times in one context of one use; else null.
function rereadOf({ projectRoot, uses, ownUses, skill, art }) {
  const peak = rereadPeak({ projectRoot, ownUses: ownUses.filter(({ use }) => use.skill === skill), art });
  if (!peak || peak.n < REREAD_MIN) return { reread: null };
  const { first, last } = useSpan(peak.conv, peak.use);
  const writeMs = touchesIn({ projectRoot, uses, skill: art.writingSkill, art, write: true })
    .map((w) => Date.parse(w.timestamp))
    .filter((ms) => !Number.isNaN(ms) && (Number.isNaN(first) || ms <= first))
    .sort((a, b) => b - a)[0];
  let r = 0;
  if (writeMs !== undefined && !Number.isNaN(last)) {
    const rel = art.artifact.replace(/\/$/, '');
    const listing =
      gitOut(projectRoot, ['log', '--no-show-signature', '--no-follow', '--reverse', '--format=%H %cI', '--', rel]) ??
      '';
    const times = listing
      .split('\n')
      .map((l) => Date.parse(l.trim().split(' ')[1] ?? ''))
      .filter((ms) => !Number.isNaN(ms));
    const at = times.findIndex((ms) => wholeSeconds(ms) >= wholeSeconds(writeMs));
    if (at >= 0) r = times.slice(at + 1).filter((ms) => wholeSeconds(ms) <= wholeSeconds(last)).length;
  }
  return { reread: { n: peak.n, r } };
}

// The first record time and the Conversation of each `harness\nconversation` key of the groups.
function conversationIndex(groups) {
  const startOf = new Map();
  const convOf = new Map();
  for (const group of groups) {
    for (const c of group.convs) {
      startOf.set(`${c.harness}\n${c.id}`, firstStart(c));
      convOf.set(`${c.harness}\n${c.id}`, c);
    }
  }
  return { startOf, convOf };
}

// The .md files of the artifact as of `commit`, as {name, text}; a file git cannot show is left out.
function committedFiles({ projectRoot, art, commit, rel, name }) {
  if (!art.isFolder) {
    const text = gitOut(projectRoot, ['show', `${commit}:${rel}`]);
    return text === null ? [] : [{ name, text }];
  }
  const files = [];
  const listing = gitOut(projectRoot, ['ls-tree', '--name-only', commit, `${rel}/`]) ?? '';
  for (const path of listing
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.endsWith('.md'))) {
    const text = gitOut(projectRoot, ['show', `${commit}:${path}`]);
    if (text !== null) files.push({ name: basename(path), text });
  }
  return files;
}

// The record of one artifact the Conversation read, or null when it did not, or nothing was committed before it.
function artifactRead({ projectRoot, uses, ownUses, index, start, skill, art }) {
  if (!touchesIn({ projectRoot, uses: ownUses, skill, art, write: false }).length) return null;
  const writes = touchesIn({ projectRoot, uses, skill: art.writingSkill, art, write: true });
  if (!writes.length) return null;
  const picked = writtenStartOf(writes, start, index.startOf);
  const writtenStart = picked.start;
  const writtenBy = picked.key === null ? null : index.convOf.get(picked.key);

  const rel = art.artifact.replace(/\/$/, '');
  const commit = (
    gitOut(projectRoot, [
      'log',
      '--no-show-signature',
      '--no-follow',
      '-1',
      '--format=%H',
      `--before=${start}`,
      '--',
      rel,
    ]) ?? ''
  ).trim();
  if (!commit) return null;

  const name = `${art.writingSkill}--${rel.replace(/\//g, '__')}`;
  const files = committedFiles({ projectRoot, art, commit, rel, name });
  if (!files.length) return null;
  const { reread } = rereadOf({ projectRoot, uses, ownUses, skill, art });
  return {
    writingSkill: art.writingSkill,
    artifact: art.artifact,
    commit,
    name,
    isFolder: art.isFolder,
    files,
    writtenStart,
    writtenBy,
    reread,
  };
}

// Handoff artifacts the Conversation read in a use of `skill`, as committed before the Conversation started.
export function handoffsReadBy({ projectRoot, groups, conv, skill }) {
  if (!projectRoot || !conv) return [];
  const start = firstStart(conv);
  if (!start) return [];
  const artifacts = collectArtifacts(projectRoot).filter((a) => a.usingSkill === skill);
  if (!artifacts.length) return [];

  const uses = skillUses(groups);
  const ownUses = uses.filter(({ conv: c }) => c.harness === conv.harness && c.id === conv.id);
  const index = conversationIndex(groups);

  const out = [];
  for (const art of artifacts) {
    const read = artifactRead({ projectRoot, uses, ownUses, index, start, skill, art });
    if (read) out.push(read);
  }
  out.sort((a, b) => compareText(a.artifact, b.artifact));
  return out;
}
