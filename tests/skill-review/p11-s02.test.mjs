import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-29T12:00:00Z';
const FILLER_TIME = '2026-11-20T09:00:00.000Z';
const DOC = 'docs/research/incubate-session-review.md';
const SKILLS = ['brain-storm', 'conventional-commit', 'incubate', 'pull-work'];

const H3 = '7. Session 3 — First Run After `c6fcbb3`';
const H4 = '8. Session 4 — First Run After `5bba79e` + `7bd3f28`';
const H5 = 'Session 5 (`gemini-4-neon` med) — Severe Model Regression';
const NOT_A_HEADING = 'Session 7 is not reviewed yet.';
const DOC_TEXT = [
  '# Incubate Skill Session Review & Recommended Changes',
  '',
  `## ${H3}`,
  '',
  'Notes for the third run.',
  '',
  `## ${H4}`,
  '',
  'Notes for the fourth run.',
  '',
  `### ${H5}`,
  '',
  'Notes for the fifth run.',
  '',
  NOT_A_HEADING,
  '',
].join('\n');

function git(cwd, ...args) {
  const res = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout;
}

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

function commitAll(cwd) {
  git(cwd, 'add', '-A');
  git(cwd, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-m', 'init');
}

// Every file under dir, outside .git, as {relative path: base64 bytes}.
function snapshot(dir, base = dir, out = {}) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '.git') continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) snapshot(path, base, out);
    else out[relative(base, path).replace(/\\/g, '/')] = readFileSync(path).toString('base64');
  }
  return out;
}

// Fixture: git Home Repo, a `Personal.Workflow` git repo holding the setup preconditions,
// Copilot and Claude Code homes, and one old skill-free filler Conversation per Harness.
function makeFixture({ record = null, ledger = null, claudeFiller = true } = {}) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p11s02-')));
  const f = {
    root,
    home: join(root, 'home'),
    pw: join(root, 'Personal.Workflow'),
    elsewhere: join(root, 'Elsewhere'),
    copilot: join(root, 'copilot'),
    claude: join(root, 'claude'),
    dir: join(root, 'setup'),
  };
  for (const d of [f.home, f.pw]) {
    mkdirSync(d, { recursive: true });
    git(d, 'init', '-b', 'main');
    git(d, 'config', 'core.autocrlf', 'false');
  }
  for (const d of [f.elsewhere, f.copilot, f.claude]) mkdirSync(d, { recursive: true });

  for (const s of SKILLS) put(join(f.home, '.claude', 'skills', s, 'SKILL.md'), `# ${s}\n`);
  f.recordFile = join(f.home, 'skill-review', 'review-record.json');
  if (record) put(f.recordFile, JSON.stringify(record, null, 2) + '\n');
  if (ledger) put(join(f.home, 'skill-review', 'ledger.md'), ledger);
  commitAll(f.home);

  put(join(f.pw, 'scripts', 'update-home.mjs'), '// update home\n');
  put(join(f.pw, 'language-addons', 'README.md'), 'Language Add-ons\n');
  put(join(f.pw, ...DOC.split('/')), DOC_TEXT);
  commitAll(f.pw);

  // `use` is the time of the incubate skill start, or null for a Conversation with no skill use.
  // `unknownType` adds one record of that type as line 4.
  f.copilotLog = (id, { cwd = f.pw, start, use = null, unknownType = null }) => {
    const out = [
      { type: 'session.start', data: { sessionId: id, context: { cwd } }, timestamp: start },
    ];
    if (use) out.push({ type: 'skill.invoked', data: { name: 'incubate' }, timestamp: use });
    const later = use ?? start;
    out.push({ type: 'user.message', data: { content: 'x' }, timestamp: later });
    if (unknownType) out.push({ type: unknownType, data: {}, timestamp: later });
    out.push({ type: 'assistant.message', data: { content: 'y' }, timestamp: later });
    const text = out.map((r, i) => JSON.stringify({ ...r, id: `e${i + 1}`, parentId: null })).join('\n');
    put(join(f.copilot, 'session-state', id, 'events.jsonl'), `${text}\n`);
  };

  f.claudeLog = (id, { cwd = f.pw, start, use = null }) => {
    const base = { cwd, sessionId: id };
    const out = [{ type: 'system', ...base, timestamp: start }];
    if (use) {
      out.push({ type: 'user', ...base, timestamp: use, message: { role: 'user', content: '<command-name>/incubate</command-name>' } });
    }
    const later = use ?? start;
    out.push({ type: 'user', ...base, timestamp: later, message: { role: 'user', content: 'x' } });
    out.push({ type: 'assistant', ...base, timestamp: later, message: { role: 'assistant', content: [{ type: 'text', text: 'y' }] } });
    put(join(f.claude, 'projects', 'folder', `${id}.jsonl`), out.map((r) => JSON.stringify(r)).join('\n') + '\n');
  };

  f.copilotLog('filler-copilot', { start: FILLER_TIME });
  if (claudeFiller) f.claudeLog('filler-claude', { start: FILLER_TIME });

  f.run = (args) => {
    const env = {
      ...process.env,
      WORKFLOW_HOME: f.home,
      SKILL_REVIEW_COPILOT_HOME: f.copilot,
      SKILL_REVIEW_CLAUDE_HOME: f.claude,
      SKILL_REVIEW_NOW: NOW,
      TZ: 'UTC',
    };
    const res = spawnSync(process.execPath, [CLI, ...args], { cwd: f.pw, env, encoding: 'utf8' });
    const stdout = res.stdout ?? '';
    return { status: res.status, stdout, stderr: res.stderr, lines: stdout.split(/\r?\n/).filter((l) => l !== '') };
  };

  f.draftFile = join(f.dir, 'setup-draft.json');

  // Runs setup-input, writes findings.json into the setup folder, then runs setup-draft.
  f.setupDraft = (reviews) => {
    const input = f.run(['setup-input', '--out', f.dir]);
    assert.equal(input.status, 0, `setup-input failed: ${input.stdout}${input.stderr}`);
    put(join(f.dir, 'findings.json'), JSON.stringify({ reviews, causes: [], observations: [], notProposed: [] }, null, 2) + '\n');
    return f.run(['setup-draft', f.dir]);
  };

  // A setupDraft that must succeed; returns the printed lines and the draft record.
  f.goodDraft = (reviews) => {
    const res = f.setupDraft(reviews);
    assert.equal(res.status, 0, `setup-draft failed: ${res.stdout}${res.stderr}`);
    assert.equal(res.lines.at(-1), `skill-review: setup draft: ${f.draftFile}`, res.stdout);
    return { ...res, record: JSON.parse(readFileSync(f.draftFile, 'utf8')).record };
  };

  f.cleanup = () => rmSync(root, { recursive: true, force: true });
  return f;
}

function review(label, heading, { conversation = null, start = null, date = '2026-11-24' } = {}) {
  return { label, heading, conversation, start, date };
}

function markLines(lines) {
  return lines.filter((l) => l.startsWith('deep mark'));
}

function allMarks(record) {
  return Object.values(record.deep).flatMap((bySkill) => Object.keys(bySkill));
}

// The Review Record the flag review left behind (format 1).
function formatOneRecord() {
  const observations = Array.from({ length: 12 }, (_, i) => ({
    id: `O${String(i + 1).padStart(2, '0')}`,
    part: 'incubate',
    state: 'watching',
    kind: 'rule adherence',
    label: null,
    side: null,
    area: null,
    outcome: 'part change',
    cause: null,
    model: null,
    fixType: 'clarified rule',
    fixReason: 'A check cannot find this.',
    description: `Observation ${i + 1}.`,
    cases: 1,
    chances: 0,
    changeCommit: null,
    follows: null,
  }));
  const handoff = (writingSkill, usingSkill, artifact, extra) => ({
    id: `${writingSkill}:${artifact}`,
    writingSkill,
    usingSkill,
    artifact,
    writtenAt: '2026-11-24T02:00:00.000Z',
    writing: { harness: 'Copilot CLI', conversation: 'w1', file: 'events.jsonl', line: 4 },
    using: { harness: 'Copilot CLI', conversation: 'c1', file: 'events.jsonl', line: 8 },
    signals: { bytes: 900, sections: 3, revisionsAfterWrite: 0, readsInUse: 1 },
    flags: [],
    ...extra,
  });
  return {
    format: 1,
    conversations: { 'Copilot CLI:c1': { incubate: 12 } },
    handoffs: [
      handoff('incubate', 'brain-storm', '.workflow/incubations/home-repo-workflow.md', {
        state: 'reviewed',
        reviewedAt: '2026-11-25T10:00:00.000Z',
      }),
      handoff('brain-storm', 'behavior-spec', '.workflow/sessions/context-2026-11-25-1955.md', {
        state: 'reviewed',
        reviewedAt: '2026-11-26T10:00:00.000Z',
      }),
      handoff('behavior-spec', 'work-planner', '.workflow/specs/home-repo-workflow-spec.md', { state: 'pending' }),
    ],
    observations,
    installs: [{ version: '7e8d9f0', source: 'c6fcbb3', at: '2026-11-20T10:00:00Z', contains: ['c6fcbb3'] }],
    nextObservation: 13,
  };
}

test('[R78-06] a review start within 5 minutes of an incubate use marks that Conversation deep', () => {
  const f = makeFixture();
  try {
    const id = '1e67d797-0b1c-4d2e-8f3a-4b5c6d7e8f90';
    f.copilotLog(id, { start: '2026-11-24T01:25:44Z', use: '2026-11-24T01:31:33Z' });
    const res = f.goodDraft([review('S5', H5, { start: '2026-11-24T01:31:00Z' })]);
    const path = `${DOC}#${H5}`;
    assert.deepEqual(markLines(res.lines), [`deep mark: S5 Copilot CLI ${id} 2026-11-24 ${path}`]);
    assert.ok(!res.lines.some((l) => l.startsWith('unmatched:')), res.stdout);
    assert.deepEqual(res.record.deep.incubate[`Copilot CLI:${id}`], { date: '2026-11-24', path });
  } finally {
    f.cleanup();
  }
});

test('[R78-07] an incubate use 5 minutes 1 second after the stated start leaves the review unmatched', () => {
  const f = makeFixture();
  try {
    f.copilotLog('late-use', { start: '2026-11-24T01:31:00Z', use: '2026-11-24T01:36:01Z' });
    const res = f.goodDraft([review('S3', H3, { start: '2026-11-24T01:31:00Z' })]);
    assert.ok(res.lines.includes(`unmatched: ${H3}: S3 no Conversation matches`), res.stdout);
    assert.deepEqual(markLines(res.lines), []);
    assert.deepEqual(allMarks(res.record), []);
  } finally {
    f.cleanup();
  }
});

test('[R78-08] two Conversations with incubate uses within 5 minutes leave the review unmatched', () => {
  const f = makeFixture();
  try {
    f.copilotLog('near-before', { start: '2026-11-24T01:28:00Z', use: '2026-11-24T01:29:00Z' });
    f.claudeLog('near-after', { start: '2026-11-24T01:33:00Z', use: '2026-11-24T01:34:00Z' });
    const res = f.goodDraft([review('S4', H4, { start: '2026-11-24T01:31:00Z' })]);
    assert.ok(res.lines.includes(`unmatched: ${H4}: S4 2 Conversations match`), res.stdout);
    assert.deepEqual(markLines(res.lines), []);
    assert.deepEqual(allMarks(res.record), []);
  } finally {
    f.cleanup();
  }
});

test('[R78-09] a named 8-character ID marks a Claude Code Conversation from outside the Project Repo', () => {
  const f = makeFixture();
  try {
    const id = '8dcf5bf8-2a3b-4c5d-9e6f-7a8b9c0d1e2f';
    f.claudeLog(id, { cwd: f.elsewhere, start: '2026-11-24T01:25:44Z', use: '2026-11-24T01:31:33Z' });
    const res = f.goodDraft([review('S5', H5, { conversation: '8dcf5bf8' })]);
    const path = `${DOC}#${H5}`;
    assert.deepEqual(markLines(res.lines), [`deep mark: S5 Claude Code ${id} 2026-11-24 ${path}`]);
    assert.ok(!res.lines.some((l) => l.startsWith('unmatched:')), res.stdout);
    assert.deepEqual(res.record.deep.incubate[`Claude Code:${id}`], { date: '2026-11-24', path });
  } finally {
    f.cleanup();
  }
});

test('[R78-10] a review heading that is no heading of the hand reviews is review-invalid and writes no draft', () => {
  const f = makeFixture();
  try {
    f.copilotLog('s5', { start: '2026-11-24T01:25:44Z', use: '2026-11-24T01:31:33Z' });
    const home = snapshot(f.home);
    const res = f.setupDraft([review('S5', NOT_A_HEADING, { start: '2026-11-24T01:31:00Z' })]);
    assert.deepEqual(res.lines, [
      'skill-review: review-invalid: findings.json reviews.1.heading: not a heading of the hand reviews',
    ]);
    assert.equal(res.status, 1);
    assert.ok(!existsSync(f.draftFile));
    assert.deepEqual(snapshot(f.home), home);
    assert.equal(git(f.home, 'status', '--porcelain'), '');
  } finally {
    f.cleanup();
  }
});

test('[R84-01] setup-draft lists every flag-review removal and each Handoff that becomes pending again', () => {
  const f = makeFixture({ record: formatOneRecord() });
  try {
    const res = f.goodDraft([]);
    const removals = res.lines.filter((l) => l.startsWith('remove:'));
    const expected = Array.from({ length: 12 }, (_, i) => `remove: O${String(i + 1).padStart(2, '0')}`);
    expected.push('remove: reviewed state Copilot CLI:c1 incubate');
    assert.deepEqual([...removals].sort(), expected.sort());
    const again = res.lines.filter((l) => l.startsWith('pending again:'));
    assert.deepEqual([...again].sort(), [
      'pending again: brain-storm:.workflow/sessions/context-2026-11-25-1955.md',
      'pending again: incubate:.workflow/incubations/home-repo-workflow.md',
    ]);
    const lastRemove = res.lines.findLastIndex((l) => l.startsWith('remove:'));
    const firstAgain = res.lines.findIndex((l) => l.startsWith('pending again:'));
    assert.ok(lastRemove < firstAgain, res.stdout);
  } finally {
    f.cleanup();
  }
});

test('[R84-02] the draft record drops flag-review state, keeps installs, and leaves the Home Repo unchanged', () => {
  const original = formatOneRecord();
  const f = makeFixture({ record: original, ledger: '# Review Record\n\nO01 watching.\n' });
  try {
    const home = snapshot(f.home);
    const head = git(f.home, 'rev-parse', 'HEAD');
    const res = f.goodDraft([]);
    assert.ok(!('legacy' in res.record), 'draft record must have no legacy');
    assert.equal(res.record.format, 2);
    assert.deepEqual(res.record.observations, []);
    assert.deepEqual(allMarks(res.record), []);
    assert.equal(res.record.handoffs.length, 3);
    assert.deepEqual(
      res.record.handoffs,
      original.handoffs.map(({ reviewedAt, ...h }) => ({ ...h, state: 'pending' })),
    );
    assert.deepEqual(res.record.installs, original.installs);
    assert.deepEqual(snapshot(f.home), home);
    assert.equal(git(f.home, 'status', '--porcelain'), '');
    assert.equal(git(f.home, 'rev-parse', 'HEAD'), head);
  } finally {
    f.cleanup();
  }
});

test('[R65-12] setup-draft prints the unknown-record and missing Claude Code log notices', () => {
  const f = makeFixture({ claudeFiller: false });
  try {
    const id = 'bc4d62d8-3c4d-4e5f-8a6b-1c2d3e4f5a6b';
    f.copilotLog(id, { start: '2026-11-24T01:25:44Z', use: '2026-11-24T01:31:33Z', unknownType: 'telemetry_v9' });
    const res = f.goodDraft([review('S5', H5, { start: '2026-11-24T01:31:00Z' })]);
    const missing = 'notice: no-conversation-log: Claude Code';
    assert.ok(!res.stdout.includes('unknown-record'), res.stdout);
    assert.ok(!res.stdout.includes('line 4'), res.stdout);
    const heading = res.lines.indexOf('## Notices');
    assert.ok(heading >= 0, res.stdout);
    assert.ok(!res.lines.slice(0, heading).some((l) => l.startsWith('notice:')), res.stdout);
    const at = res.lines.indexOf(missing);
    assert.ok(at > heading, res.stdout);
    const mark = res.lines.indexOf(`deep mark: S5 Copilot CLI ${id} 2026-11-24 ${DOC}#${H5}`);
    assert.ok(mark >= 0 && mark < heading, res.stdout);
    assert.ok(at < res.lines.indexOf('## Unknown Record Types'), res.stdout);
  } finally {
    f.cleanup();
  }
});

test('[R59-27] setup-draft notices a Home manifest version that no install records', () => {
  const f = makeFixture();
  try {
    put(join(f.home, '.git', 'personal-workflow', 'manifest.json'), JSON.stringify({ version: '7e8d9f0' }));
    const res = f.goodDraft([]);
    const heading = res.lines.indexOf('## Notices');
    assert.ok(heading >= 0, res.stdout);
    assert.ok(!res.lines.slice(0, heading).some((l) => l.startsWith('notice:')), res.stdout);
    const at = res.lines.indexOf('notice: unrecorded-install: 7e8d9f0');
    assert.ok(at > heading && at < res.lines.indexOf('## Unknown Record Types'), res.stdout);
  } finally {
    f.cleanup();
  }
});

test('[R54-17] a matched Conversation already marked deep for incubate keeps its mark', () => {
  const id = '303d1328-4d5e-4f6a-9b7c-2d3e4f5a6b7c';
  const key = `Copilot CLI:${id}`;
  const mark = { date: '2026-11-10', path: 'skill-review/summaries/2026-11-10-0900-Personal.Workflow-incubate.md' };
  const f = makeFixture({
    record: {
      format: 2,
      deep: { incubate: { [key]: mark } },
      handoffs: [],
      observations: [],
      causes: [],
      installs: [],
      nextObservation: 1,
      nextCause: 1,
    },
  });
  try {
    f.copilotLog(id, { start: '2026-11-24T01:25:44Z', use: '2026-11-24T01:31:33Z' });
    const before = readFileSync(f.recordFile);
    const res = f.goodDraft([review('S5', H5, { start: '2026-11-24T01:31:00Z' })]);
    assert.deepEqual(markLines(res.lines), [`deep mark kept: S5 Copilot CLI ${id}`]);
    assert.deepEqual(res.record.deep.incubate[key], mark);
    assert.ok(readFileSync(f.recordFile).equals(before));
  } finally {
    f.cleanup();
  }
});
