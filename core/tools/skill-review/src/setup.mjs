import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { commitPaths, fileHash, replaceFile } from './approve.mjs';
import { localTime } from './entries.mjs';
import { findClaudeConversations, findCopilotConversations } from './logs.mjs';
import { mapStrings, privacyProblems } from './privacy.mjs';
import { gitToplevel, nowOf, unrecordedInstall } from './pool.mjs';
import { homeFor, recordPath } from './home.mjs';
import { readReviewRecord } from './review-record.mjs';
import { scanLogs, tableLines } from './record-types.mjs';
import { maskLines, maskSecrets } from './secrets.mjs';
import { seenTypesPath, pairKey, readSeenTypes, writeSeenTypes } from './seen-types.mjs';
import { findingsProblem, notProposedPrivacyProblems, notProposedSteProblems, proposeFindings } from './setup-record.mjs';
import { matchReviews, reviewProblem } from './setup-match.mjs';
import { steProblems } from './ste.mjs';
import { renderView } from './view.mjs';

export const HAND_REVIEWS = 'docs/research/incubate-session-review.md';
const USAGE = 'skill-review setup-input [--out <dir>]';
const DRAFT_USAGE = 'skill-review setup-draft <setup folder>';
const APPROVE_USAGE = 'skill-review setup-approve <setup folder>';
const FOLDER = 'skill-review';
const SETUP_SUBJECT = 'docs(skill-review): set up from hand reviews';
const LISTS = ['reviews', 'causes', 'observations', 'notProposed'];

function fail(category, detail) {
  return { lines: [`skill-review failed: ${category}: ${detail}`], code: 1 };
}

// The preconditions every setup command shares. Returns {home, record, projectRoot}, or
// {result} holding the lines and exit code that end the command.
function setupChecks(env, cwd) {
  const home = homeFor(env);
  if (!home) return { result: fail('home-layout-required', 'start the Harness with the Launch Script') };

  const projectRoot = gitToplevel(cwd);
  if (!projectRoot || !existsSync(join(projectRoot, 'scripts', 'update-home.mjs')) || !existsSync(join(projectRoot, 'language-addons'))) {
    return { result: fail('not-personal-workflow', 'run setup in Personal.Workflow') };
  }

  let record;
  try {
    record = readReviewRecord(home);
  } catch (err) {
    if (err.category) return { result: fail(err.category, err.detail) };
    throw err;
  }
  if (record.setup) return { result: { lines: ['skill-review: setup already done'], code: 0 } };
  if (!existsSync(join(projectRoot, HAND_REVIEWS))) return { result: fail('hand-reviews-missing', HAND_REVIEWS) };
  return { home, record, projectRoot };
}

function invalid(where, problem) {
  return { lines: [`skill-review: review-invalid: ${where}: ${problem}`], code: 1 };
}

// True when <dir> holds the meta.json an earlier setup-input wrote.
function isEarlierSetup(dir) {
  try {
    return JSON.parse(readFileSync(join(dir, 'meta.json'), 'utf8'))?.kind === 'setup';
  } catch {
    return false;
  }
}

function parseOut(args) {
  if (!args.length) return { outDir: null };
  if (args.length === 2 && args[0] === '--out') return { outDir: args[1] };
  return null;
}

// `setup-input [--out <dir>]`: checks that setup can run and makes the setup folder.
export function setupInputCommand(args, env, cwd) {
  const parsed = parseOut(args);
  if (!parsed) return fail('usage', USAGE);
  const checked = setupChecks(env, cwd);
  if (checked.result) return checked.result;
  const { projectRoot } = checked;

  const outDir = resolve(parsed.outDir ?? join(tmpdir(), `skill-review-setup-${basename(projectRoot)}`));
  // Replace only a folder this command made earlier; never delete anything else.
  if (existsSync(outDir)) {
    if (!statSync(outDir).isDirectory()) return fail('out-not-empty', outDir);
    if (readdirSync(outDir).length && !isEarlierSetup(outDir)) return fail('out-not-empty', outDir);
    rmSync(outDir, { recursive: true, force: true });
  }
  mkdirSync(outDir, { recursive: true });
  const meta = { kind: 'setup', projectRoot, file: HAND_REVIEWS, createdAt: new Date(nowOf(env)).toISOString() };
  writeFileSync(join(outDir, 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`);

  return { lines: [`skill-review: setup folder: ${outDir}`, `skill-review: read: ${HAND_REVIEWS}`], code: 0 };
}

const sha256 = (text) => createHash('sha256').update(text).digest('hex');

// The checked findings.json, or {failure}.
function readFindings(file, document) {
  if (!existsSync(file)) return { failure: fail('input-missing', file) };
  let findings;
  try {
    findings = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return { failure: invalid('findings.json', 'not JSON') };
  }
  for (const list of LISTS) {
    if (!Array.isArray(findings?.[list])) return { failure: invalid(`findings.json ${list}`, 'needs a list') };
  }
  const bad = reviewProblem(findings.reviews, document);
  if (bad) return { failure: invalid(`findings.json ${bad.where}`, bad.problem) };
  return { findings };
}

// Every local Conversation Log of both Harnesses, whatever folder it ran in.
function allConversations(env) {
  const copilot = findCopilotConversations(env.SKILL_REVIEW_COPILOT_HOME || join(homedir(), '.copilot'), null);
  const claude = findClaudeConversations(env.SKILL_REVIEW_CLAUDE_HOME || join(homedir(), '.claude'), null);
  return { copilot, claude };
}

// Notices name an unrecorded install and a Harness with no log. Unknown records are in the table instead.
function noticeLines({ home, record, logs }) {
  const lines = [];
  const version = unrecordedInstall(home, record);
  if (version) lines.push(`notice: unrecorded-install: ${version}`);
  if (!logs.copilot.length) lines.push('notice: no-conversation-log: Copilot CLI');
  if (!logs.claude.length) lines.push('notice: no-conversation-log: Claude Code');
  return lines;
}

const maskText = (text) => maskSecrets(text).text;

// The log files of one matched Conversation: its own file, and a Claude Code Conversation's subagent files.
function logFilesOf(conv) {
  const dir = join(dirname(conv.file), conv.id, 'subagents');
  if (conv.harness !== 'Claude Code' || !existsSync(dir)) return [conv.file];
  const subagents = readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile() && e.name.endsWith('.jsonl'))
    .map((e) => join(dir, e.name));
  return [conv.file, ...subagents];
}

// Adds the `deep` mark of every matched review to the draft record; an existing mark stays as it is.
function markDeep(draft, matched, today) {
  const lines = [];
  for (const { review, conv, key } of matched) {
    const marks = ((draft.deep ??= {}).incubate ??= {});
    if (marks[key]) {
      lines.push(`deep mark kept: ${review.label} ${conv.harness} ${conv.id}`);
      continue;
    }
    const mark = { date: review.date ?? today, path: `${HAND_REVIEWS}#${review.heading}` };
    marks[key] = mark;
    lines.push(`deep mark: ${review.label} ${conv.harness} ${conv.id} ${mark.date} ${mark.path}`);
  }
  return lines;
}

// Drops the flag-review state from the draft record: its Observations and reviewed lines go, and every
// Handoff it reviewed (one with no `conversation` field) is pending again.
function removeFlagReview(draft) {
  const lines = [];
  for (const o of draft.legacy?.observations ?? []) lines.push(`remove: ${o.id}`);
  for (const [key, skills] of Object.entries(draft.legacy?.conversations ?? {})) {
    for (const skill of Object.keys(skills)) lines.push(`remove: reviewed state ${key} ${skill}`);
  }
  delete draft.legacy;
  for (const handoff of draft.handoffs ?? []) {
    if (handoff.state !== 'reviewed' || handoff.conversation) continue;
    handoff.state = 'pending';
    delete handoff.reviewedAt;
    lines.push(`pending again: ${handoff.id}`);
  }
  return lines;
}

// `setup-draft <setup folder>`: matches the hand reviews to Conversations and writes only
// `setup-draft.json`: the record setup would write, and the hashes of what it was made from.
export function setupDraftCommand(args, env, cwd) {
  if (args.length !== 1) return fail('usage', DRAFT_USAGE);
  const checked = setupChecks(env, cwd);
  if (checked.result) return checked.result;
  const { home, record, projectRoot } = checked;
  const dir = resolve(args[0]);
  if (!isEarlierSetup(dir)) return fail('input-missing', join(dir, 'meta.json'));
  // An earlier draft must never outlive a run that refuses.
  const draftFile = join(dir, 'setup-draft.json');
  rmSync(draftFile, { force: true });

  // Hashed before reading, so that a change during this run makes setup-approve refuse the draft.
  const documentFile = join(projectRoot, HAND_REVIEWS);
  const findingsFile = join(dir, 'findings.json');
  const hashes = { record: fileHash(recordPath(home)), findings: fileHash(findingsFile), document: fileHash(documentFile) };
  const document = readFileSync(documentFile, 'utf8');
  const { findings, failure } = readFindings(findingsFile, document);
  if (failure) return failure;
  const badRecord = findingsProblem(findings, { document, projectRoot, record });
  if (badRecord) return invalid(`findings.json ${badRecord.where}`, badRecord.problem);

  const logs = allConversations(env);
  const matches = matchReviews(findings.reviews, [...logs.copilot, ...logs.claude]);
  const matched = matches.filter((m) => m.conv);
  const now = nowOf(env);
  const draft = structuredClone(record);

  // Secrets are masked before anything is built, shown, or checked, so the screen and the draft never hold one.
  const shown = { ...findings, ...mapStrings({ observations: findings.observations, causes: findings.causes, notProposed: findings.notProposed }, maskText) };
  const lines = [];
  lines.push(...markDeep(draft, matched, localTime(now).slice(0, 10)));
  for (const m of matches.filter((x) => !x.conv)) lines.push(`unmatched: ${m.review.heading}: ${m.reason}`);
  const proposed = proposeFindings({ draft, findings: shown, matched, projectRoot, now });
  if (proposed.problem) return invalid(`findings.json ${proposed.problem.where}`, proposed.problem.problem);

  // The STE check comes first and refuses before any write; the privacy check follows it.
  const tooLong = [...steProblems({ locked: {}, record: draft, stored: record, changes: null }), ...notProposedSteProblems(shown.notProposed)];
  if (tooLong.length) {
    return { lines: tooLong.map((p) => `skill-review: review-invalid: ste ${p.where}: ${p.count} ${p.kind}, limit ${p.limit}`), code: 1 };
  }
  const meta = { logFiles: matched.flatMap(({ conv }) => logFilesOf(conv)), conversation: '' };
  const leaks = [...privacyProblems(draft, record, meta), ...notProposedPrivacyProblems(shown.notProposed, meta)];
  if (leaks.length) {
    return { lines: leaks.map((p) => `skill-review: review-invalid: privacy ${p.id} ${p.field}: ${p.problem}`), code: 1 };
  }
  lines.push(...proposed.lines);
  lines.push(...removeFlagReview(draft));
  draft.setup = { at: new Date(now).toISOString(), file: HAND_REVIEWS };
  draft.source = projectRoot;

  // The unknown Record Types of the Project Repo's logs, each marked new when the seen-types file lacks it.
  const seen = readSeenTypes(home);
  const unknownTypes = scanLogs({ projectRoot, env }).map((row) => ({ ...row, new: !seen.pairs.has(pairKey(row.harness, row.type)) }));
  const notices = noticeLines({ home, record, logs });
  if (notices.length) lines.push('## Notices', ...notices);
  lines.push('## Unknown Record Types', ...tableLines(unknownTypes));

  hashes.draft = sha256(JSON.stringify(draft));
  writeFileSync(draftFile, `${JSON.stringify({ record: draft, hashes, unknownTypes }, null, 2)}\n`);
  lines.push(`skill-review: setup draft: ${draftFile}`);
  return { lines, code: 0 };
}

// `setup-approve <setup folder>`: writes exactly the shown setup-draft.json record to the Review Record and
// ledger.md, merges the draft's Record Types into the seen-types file, then commits only those three files. It refuses a draft that no longer matches what it was made from.
export function setupApproveCommand(args, env, cwd) {
  if (args.length !== 1) return fail('usage', APPROVE_USAGE);
  const checked = setupChecks(env, cwd);
  if (checked.result) return checked.result;
  const { home, projectRoot } = checked;
  const dir = resolve(args[0]);
  if (!isEarlierSetup(dir)) return fail('input-missing', join(dir, 'meta.json'));
  const draftFile = join(dir, 'setup-draft.json');
  if (!existsSync(draftFile)) return fail('input-missing', draftFile);
  const findingsFile = join(dir, 'findings.json');
  if (!existsSync(findingsFile)) return fail('input-missing', findingsFile);

  let drafted;
  try {
    drafted = JSON.parse(readFileSync(draftFile, 'utf8'));
  } catch {
    return invalid('setup-draft.json', 'not JSON');
  }
  const hashes = drafted.hashes ?? {};
  const documentFile = join(projectRoot, HAND_REVIEWS);
  if (fileHash(recordPath(home)) !== hashes.record) return invalid('setup-draft.json', 'the Review Record changed; rerun setup-draft');
  if (fileHash(findingsFile) !== hashes.findings) return invalid('setup-draft.json', 'findings.json changed; rerun setup-draft');
  if (fileHash(documentFile) !== hashes.document) return invalid('setup-draft.json', 'the hand reviews changed; rerun setup-draft');
  if (sha256(JSON.stringify(drafted.record)) !== hashes.draft) return invalid('setup-draft.json', 'the draft record changed; rerun setup-draft');

  const draft = drafted.record;
  const ledgerFile = join(home, FOLDER, 'ledger.md');
  const recordFile = recordPath(home);
  const seenFile = seenTypesPath(home);
  // This run's pairs join the seen-types file; when that file is unreadable, only this run's pairs are kept.
  const seen = readSeenTypes(home);
  const thisRun = new Set((drafted.unknownTypes ?? []).map((r) => pairKey(r.harness, r.type)));
  const pairs = seen.unreadable ? thisRun : new Set([...seen.pairs, ...thisRun]);
  const ledger = maskLines(renderView(draft, new Date(nowOf(env)).toISOString())).text;
  replaceFile(ledgerFile, ledger);
  writeSeenTypes(home, pairs);
  // The Review Record goes last: until it is replaced, the setup is not done.
  replaceFile(recordFile, `${JSON.stringify(draft, null, 2)}\n`);

  const committed = commitPaths(home, env, [`${FOLDER}/ledger.md`, `${FOLDER}/review-record.json`, `${FOLDER}/seen-record-types.json`], SETUP_SUBJECT);
  if (committed.problem) {
    return {
      lines: [`skill-review failed: commit-failed: ${committed.problem}`, `record: ${ledgerFile}`, `record: ${seenFile}`, `record: ${recordFile}`],
      code: 1,
    };
  }
  return { lines: [`skill-review: committed ${committed.sha}`], code: 0 };
}
