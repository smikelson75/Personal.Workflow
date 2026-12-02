// `approve <input folder>`: writes what the Observation Review showed to the Home Repo - the Executive Summary,
// the Review Record, and its view - and commits only those three files (R61, R63, R77). It is the only review
// command that writes the Home Repo, and it refuses a draft that no longer matches what it was made from.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { localTime } from './entries.mjs';
import { findHandoffs } from './handoffs.mjs';
import { findClaudeConversations, findCopilotConversations } from './logs.mjs';
import { MISSING_LOG_NOTICE, withSpend } from './executive-summary.mjs';
import { mapStrings } from './privacy.mjs';
import { recordPath } from './home.mjs';
import { readReviewRecord } from './review-record.mjs';
import { reviewerSpend } from './reviewer-spend.mjs';
import { maskLines, maskSecrets } from './secrets.mjs';
import { pairKey, readSeenTypes, writeSeenTypes } from './seen-types.mjs';
import { renderView } from './view.mjs';
import { claudeSkillStart, copilotSkillStart } from './uses.mjs';

const USAGE = 'skill-review approve <input folder>';
const FOLDER = 'skill-review';
// The input folder files a draft is made from, and the draft summary itself.
const HASHED = ['meta.json', 'matches.json', 'changes.json', 'rewrites.json', 'locked-report.json', 'unknown-types.json', 'summary-draft.md'];

function fail(category, detail) {
  return { lines: [`skill-review failed: ${category}: ${detail}`], code: 1 };
}

function invalid(where, problem) {
  return { lines: [`skill-review: review-invalid: ${where}: ${problem}`], code: 1 };
}

// The SHA-256 of a file's bytes, or null when there is no such file.
export function fileHash(file) {
  return existsSync(file) ? createHash('sha256').update(readFileSync(file)).digest('hex') : null;
}

// The SHA-256 of the draft's record and deep mark, as `observation-review` stores them.
export function draftRecordHash(draft) {
  return createHash('sha256').update(JSON.stringify([draft.record, draft.deep])).digest('hex');
}

// The Spend of the reviewer plus the search spend of a search pick: null when either is null. `search` is
// undefined when the Conversation was not picked from a search, and then the reviewer Spend stands alone.
export function addSpend(reviewer, search) {
  if (search === undefined) return reviewer;
  if (!reviewer || !search) return null;
  return { tokens: reviewer.tokens + search.tokens, minutes: reviewer.minutes + search.minutes };
}

// What `observation-review` stores in the draft so that `approve` can tell whether anything changed since:
// when it ran, which list the Conversation was picked from, the Review Record hash taken before it was read
// (`record`), the hash of the draft's record and deep mark (`draft`), the input folder files, and for a search
// pick the search spend (`search`).
export function draftHashes({ dir, now, pickedFrom, record, draft, search }) {
  return {
    at: now,
    picked: pickedFrom,
    record,
    draft,
    ...(search !== undefined ? { search } : {}),
    files: Object.fromEntries(HASHED.map((name) => [name, fileHash(join(dir, name))])),
  };
}

// The three files approve needs, or {failure}.
function readDraft(dir) {
  const out = {};
  for (const name of ['meta.json', 'review-draft.json', 'summary-draft.md']) {
    const file = join(dir, name);
    try {
      const text = readFileSync(file, 'utf8');
      out[name] = name.endsWith('.json') ? JSON.parse(text) : text;
    } catch {
      return { failure: fail('input-missing', file) };
    }
  }
  return { files: out };
}

// The first reason the draft must not be written, or null.
function refusal({ dir, home, record, meta, draft }) {
  const hashes = draft.hashes;
  if (!hashes?.picked || hashes.picked === 'unknown') {
    return invalid('pool', 'no pick recorded; rerun observation-review with --pool');
  }
  if (record.deep?.[meta.skill]?.[`${meta.harness}:${meta.conversation}`]) {
    return invalid('meta.json', 'already marked deep');
  }
  if (fileHash(recordPath(home)) !== hashes.record) {
    return invalid('review-draft.json', 'the Review Record changed; rerun observation-review');
  }
  if (hashes.draft !== draftRecordHash(draft)) {
    return invalid('review-draft.json', 'the draft record changed; rerun observation-review');
  }
  for (const name of HASHED) {
    if (fileHash(join(dir, name)) !== (hashes.files?.[name] ?? null)) {
      return invalid('review-draft.json', `${name} changed; rerun observation-review`);
    }
  }
  return null;
}

const safeName = (text) => String(text).replace(/[\\/:*?"<>|]/g, '-');

// The first free summary file name: <YYYY-MM-DD-HHmm>-<folder>-<skill>.md, then -2, -3, ...
function summaryName(folder, { at, project, skill }) {
  const stamp = localTime(Date.parse(at)).replace(' ', '-').replace(':', '');
  const base = `${stamp}-${safeName(project)}-${safeName(skill)}`;
  let name = `${base}.md`;
  for (let n = 2; existsSync(join(folder, name)); n++) name = `${base}-${n}.md`;
  return name;
}

// Replaces one file: temp file, then rename.
export function replaceFile(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, text);
  renameSync(temp, file);
}

function git(cwd, env, args) {
  return spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8', env });
}

const firstLine = (res) =>
  `${res.stderr ?? ''}\n${res.stdout ?? ''}`.split(/\r?\n/).find((l) => l.trim() !== '') ?? res.error?.message ?? 'git failed';

// Stages and commits exactly `paths` of the Home Repo; returns {sha} or {problem}.
export function commitPaths(home, env, paths, message) {
  for (const args of [['add', '--', ...paths], ['commit', '-m', message, '--', ...paths]]) {
    const res = git(home, env, args);
    if (res.status !== 0) return { problem: firstLine(res) };
  }
  return { sha: git(home, env, ['rev-parse', '--short=7', 'HEAD']).stdout.trim() };
}

export function approveCommand(args, env) {
  const [dirArg] = args;
  if (!dirArg) return fail('usage', USAGE);
  const dir = resolve(dirArg);
  const home = env.WORKFLOW_HOME ? resolve(env.WORKFLOW_HOME) : null;
  if (!home || !existsSync(home) || !statSync(home).isDirectory()) {
    return fail('home-layout-required', 'start the Harness with the Launch Script');
  }
  let record;
  try {
    record = readReviewRecord(home);
  } catch (err) {
    if (err.category) return fail(err.category, err.detail);
    throw err;
  }
  const { files, failure } = readDraft(dir);
  if (failure) return failure;
  const meta = files['meta.json'];
  const draft = files['review-draft.json'];
  const refused = refusal({ dir, home, record, meta, draft });
  if (refused) return refused;

  const now = env.SKILL_REVIEW_NOW || new Date().toISOString();
  const project = basename(meta.projectRoot ?? '');
  const summaries = join(home, FOLDER, 'summaries');
  const name = summaryName(summaries, { at: draft.hashes.at, project, skill: meta.skill });
  // The Spend is counted again: follow-up answers during the Observation Review add to it, and a search pick adds its search spend.
  const spend = addSpend(reviewerSpend(dir, meta, env), draft.hashes.search);
  const summary = maskLines(withSpend(files['summary-draft.md'], spend)).text;

  const copied = structuredClone(draft.record);
  // Each unreviewed Handoff of the Project Repo is recorded as pending; existing entries are never changed.
  copied.handoffs ??= [];
  const groups = [
    {
      convs: findCopilotConversations(env.SKILL_REVIEW_COPILOT_HOME || join(homedir(), '.copilot'), meta.projectRoot),
      start: copilotSkillStart,
    },
    {
      convs: findClaudeConversations(env.SKILL_REVIEW_CLAUDE_HOME || join(homedir(), '.claude'), meta.projectRoot),
      start: claudeSkillStart,
    },
  ];
  const known = new Set(copied.handoffs.map((h) => h.id));
  for (const h of findHandoffs({ projectRoot: meta.projectRoot, groups, handoffs: record.handoffs })) {
    if (known.has(h.id)) continue;
    known.add(h.id);
    copied.handoffs.push({
      id: h.id,
      writingSkill: h.writingSkill,
      usingSkill: h.usingSkill,
      artifact: h.artifact,
      state: 'pending',
      writtenAt: h.writtenAt,
    });
  }

  // The last check: every string of the record is masked; the summary path is set after that, so it is never masked.
  const written = mapStrings(copied, (text) => maskSecrets(text).text);
  written.deep[draft.deep.skill][draft.deep.key].path = `${FOLDER}/summaries/${name}`;

  const paths = [`${FOLDER}/summaries/${name}`, `${FOLDER}/ledger.md`, `${FOLDER}/review-record.json`, `${FOLDER}/seen-record-types.json`];
  const [summaryFile, viewFile, recordFile, seenFile] = paths.map((p) => join(home, p));
  // The pairs of this run's table are added to the seen-types file; an unreadable file is replaced by them alone.
  let shown = [];
  try {
    shown = JSON.parse(readFileSync(join(dir, 'unknown-types.json'), 'utf8')).rows ?? [];
  } catch {
    shown = [];
  }
  const seenBefore = readSeenTypes(home);
  const seenPairs = new Set(seenBefore.unreadable ? [] : seenBefore.pairs);
  for (const r of shown) seenPairs.add(pairKey(r.harness, r.type));
  // Another run may have changed the Review Record while the spend and Handoffs were computed; nothing is written then.
  if (fileHash(recordPath(home)) !== draft.hashes.record) {
    return invalid('review-draft.json', 'the Review Record changed; rerun observation-review');
  }
  replaceFile(summaryFile, summary);
  replaceFile(viewFile, maskLines(renderView(written, now)).text);
  writeSeenTypes(home, seenPairs);
  // The Review Record goes last: until it is replaced, no mark or count of this run exists.
  replaceFile(recordFile, `${JSON.stringify(written, null, 2)}\n`);

  const notices = spend === null ? [MISSING_LOG_NOTICE] : [];
  const committed = commitPaths(home, env, paths, `docs(${FOLDER}): review ${meta.skill} in ${project}`);
  if (committed.problem) {
    return {
      lines: [`skill-review failed: commit-failed: ${committed.problem}`, ...[recordFile, viewFile, summaryFile, seenFile].map((f) => `record: ${f}`)],
      code: 1,
    };
  }
  return {
    lines: [...notices, `skill-review: Executive Summary: ${summaryFile}`, `skill-review: committed ${committed.sha}`],
    code: 0,
  };
}
