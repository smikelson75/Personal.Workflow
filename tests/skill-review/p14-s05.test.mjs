import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const BLOCK = pathToFileURL(join(repoRoot, 'tests', 'skill-review', 'fixtures', 'block-network.mjs')).href;
const DOCUMENT = 'docs/research/incubate-session-review.md';
const NOW = '2026-11-29T12:00:00Z';
const SUBJECT = 'docs(skill-review): set up from hand reviews';
const RECORD_PATHS = ['skill-review/ledger.md', 'skill-review/review-record.json', 'skill-review/seen-record-types.json'];

// The two hand-reviewed Conversations and one that no hand review names.
const S1_ID = 'bc4d62d8-1111-4222-8333-000000000001';
const S5_ID = '1e67d797-5555-4666-8777-000000000005';
const OTHER_ID = 'conv-other';

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const putJson = (file, value) => put(file, `${JSON.stringify(value, null, 2)}\n`);
const getJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const jsonLines = (rows) => `${rows.map((r) => JSON.stringify(r)).join('\n')}\n`;

// Every file under `dir` with its text, leaving out git's own folder.
function snapshot(dir) {
  const out = {};
  const walk = (folder) => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      if (entry.name === '.git') continue;
      const path = join(folder, entry.name);
      if (entry.isDirectory()) walk(path);
      else out[relative(dir, path).replace(/\\/g, '/')] = readFileSync(path, 'utf8');
    }
  };
  walk(dir);
  return out;
}

// The format 1 Review Record of the flag review: O01-O12, a reviewed line, 2 reviewed and 1 pending Handoff.
function formatOneRecord(installSource) {
  const handoff = (writingSkill, usingSkill, artifact, state) => ({
    id: `${writingSkill}:${artifact}`,
    writingSkill,
    usingSkill,
    artifact,
    state,
    writtenAt: '2026-11-18T10:00:00Z',
    ...(state === 'reviewed' ? { reviewedAt: '2026-11-19T10:00:00Z' } : {}),
  });
  return {
    format: 1,
    conversations: { 'Copilot CLI:c1': { incubate: 12 } },
    handoffs: [
      handoff('incubate', 'brain-storm', '.workflow/incubations/idea.md', 'reviewed'),
      handoff('brain-storm', 'behavior-spec', '.workflow/sessions/context.md', 'reviewed'),
      handoff('behavior-spec', 'work-planner', '.workflow/specs/idea-spec.md', 'pending'),
    ],
    observations: Array.from({ length: 12 }, (_, i) => ({
      id: `O${String(i + 1).padStart(2, '0')}`,
      skill: 'incubate',
      state: 'proposed',
      description: 'An old flag review entry.',
    })),
    installs: [{ version: '1a2b3c4', source: installSource, at: '2026-11-19T09:00:00Z', contains: [] }],
    nextObservation: 13,
  };
}

// The findings of two matched reviews: one Cause the Signal Tracker fixed (C01) and one watching Cause (C02).
function findingsFor(change) {
  const finding = (review, time, behavior, impact, outcome, reason, cause) => ({
    review,
    time,
    behavior,
    kind: 'rule adherence',
    outcomes: [{ impact, outcome, reason }],
    causes: [cause],
    change: 'Check the step before you continue.',
  });
  return {
    reviews: [
      { label: 'S1', heading: 'Session 1 - First run', conversation: null, start: '2026-11-24T01:31:00Z', date: '2026-11-24' },
      { label: 'S5', heading: 'Session 5 - Model run', conversation: S5_ID.slice(0, 8), start: null, date: '2026-11-25' },
    ],
    causes: [
      {
        key: 'early-write',
        part: 'incubate',
        step: 'Step 3',
        sentence: 'The step lets writing begin before agreement.',
        outcome: 'part change',
        fixType: 'clarified rule',
        fixReason: 'One rule can close this gap.',
        change,
      },
      {
        key: 'long-recap',
        part: 'incubate',
        step: 'Step 5',
        sentence: 'The step does not limit repeated summaries.',
        outcome: 'part change',
        fixType: 'clarified rule',
        fixReason: 'One limit can stop the repeats.',
      },
    ],
    observations: [
      finding('S1', '2026-11-24T01:41:04Z', 'The assistant changed the page too soon.', 'Medium',
        'The page needed more edits.', 'Extra turns went into repair.', 'early-write'),
      finding('S5', '2026-11-25T02:26:48Z', 'The assistant saved a draft without agreement.', 'High',
        'The draft held wrong choices.', 'The Developer had to redo the draft.', 'early-write'),
      finding('S5', '2026-11-25T02:33:10Z', 'The assistant repeated the same summary.', 'Low',
        'The reply was longer than needed.', 'A style rule was broken.', 'long-recap'),
    ],
    notProposed: [],
  };
}

// `<pw>` (with uncommitted work), `<home>` holding the format 1 record, and three idle `incubate` Conversations.
function makeFixture(t, extraEnv = () => ({})) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p14s05-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, 'home');
  const pw = join(root, 'Personal.Workflow');
  const copilot = join(root, 'copilot');
  const claude = join(root, 'claude');
  const dir = join(root, 'setup');
  const gitConfig = join(root, 'gitconfig');
  put(gitConfig, '');

  const env = {
    ...process.env,
    TZ: 'UTC',
    WORKFLOW_HOME: home,
    SKILL_REVIEW_COPILOT_HOME: copilot,
    SKILL_REVIEW_CLAUDE_HOME: claude,
    SKILL_REVIEW_NOW: NOW,
    GIT_CONFIG_GLOBAL: gitConfig,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 't',
    GIT_AUTHOR_EMAIL: 't@t',
    GIT_COMMITTER_NAME: 't',
    GIT_COMMITTER_EMAIL: 't@t',
    ...extraEnv(root),
  };
  delete env.SKILL_REVIEW_RANDOM;
  delete env.SKILL_REVIEW_SOURCE;

  const git = (cwd, args, date) => {
    const dated = date ? { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } : {};
    const res = spawnSync('git', args, { cwd, encoding: 'utf8', env: { ...env, ...dated } });
    assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
    return res.stdout;
  };
  const init = (cwd) => {
    git(cwd, ['init', '-b', 'main']);
    git(cwd, ['config', 'core.autocrlf', 'false']);
    git(cwd, ['config', 'user.name', 't']);
    git(cwd, ['config', 'user.email', 't@t']);
  };
  const commitAll = (cwd, message, date) => {
    git(cwd, ['add', '-A']);
    git(cwd, ['commit', '-m', message], date);
    return git(cwd, ['rev-parse', 'HEAD']).trim();
  };

  // `<pw>`: the first commit is the installed source, the second the Signal Tracker fix, the third the document.
  put(join(pw, 'scripts', 'update-home.mjs'), '// update script\n');
  put(join(pw, 'language-addons', 'README.md'), 'Language Add-ons\n');
  put(join(pw, 'README.md'), 'Personal.Workflow\n');
  init(pw);
  const installSource = commitAll(pw, 'init', '2026-11-18T10:00:00Z');
  put(join(pw, '.github', 'skills', 'incubate', 'SKILL.md'), '# incubate\n\nAgree before writing.\n');
  const change = commitAll(pw, 'fix(incubate): agree before writing', '2026-11-20T10:00:00Z').slice(0, 7);
  put(join(pw, ...DOCUMENT.split('/')), [
    '# Hand reviews',
    '',
    '## Session 1 - First run',
    '',
    'The page was changed too soon.',
    '',
    '## Session 5 - Model run',
    '',
    'A draft was saved without agreement, and one summary came twice.',
    '',
    '## Signal Tracker',
    '',
    `The early writing fix is in commit \`${change}\`.`,
    '',
  ].join('\n'));
  commitAll(pw, 'docs: add hand reviews', '2026-11-21T10:00:00Z');
  put(join(pw, 'README.md'), 'Personal.Workflow, edited and not committed\n');
  put(join(pw, 'scratch.txt'), 'untracked\n');

  const recordFile = join(home, 'skill-review', 'review-record.json');
  const ledgerFile = join(home, 'skill-review', 'ledger.md');
  const before = formatOneRecord(installSource);
  put(join(home, '.claude', 'skills', 'incubate', 'SKILL.md'), '# incubate\n');
  putJson(recordFile, before);
  put(ledgerFile, '# Ledger\n\nOld flag review view.\n');
  init(home);
  commitAll(home, 'init', '2026-11-21T11:00:00Z');

  const copilotLog = (id, rows) => {
    const records = rows.map(([timestamp, type, data], i) => ({ type, data, id: `e${i + 1}`, timestamp, parentId: null }));
    put(join(copilot, 'session-state', id, 'events.jsonl'), jsonLines(records));
  };
  copilotLog(S1_ID, [
    ['2026-11-24T01:25:44Z', 'session.start', { sessionId: S1_ID, context: { cwd: pw } }],
    ['2026-11-24T01:31:30Z', 'user.message', { content: 'help me shape a garden idea' }],
    ['2026-11-24T01:31:33Z', 'skill.invoked', { name: 'incubate' }],
    ['2026-11-24T01:41:04Z', 'assistant.message', { content: 'updating your notes right now' }],
  ]);
  copilotLog(OTHER_ID, [
    ['2026-11-26T11:00:00Z', 'session.start', { sessionId: OTHER_ID, context: { cwd: pw } }],
    ['2026-11-26T11:00:03Z', 'user.message', { content: 'please sort the task list by date' }],
    ['2026-11-26T11:00:04Z', 'skill.invoked', { name: 'incubate' }],
    ['2026-11-26T11:02:00Z', 'assistant.message', { content: 'sorting by date now' }],
  ]);
  const claudeRow = (type, timestamp, content) => ({
    type,
    cwd: pw,
    sessionId: S5_ID,
    timestamp,
    message: type === 'assistant'
      ? { id: `m-${timestamp}`, role: 'assistant', content: [{ type: 'text', text: content }] }
      : { role: 'user', content },
  });
  put(join(claude, 'projects', 'pw', `${S5_ID}.jsonl`), jsonLines([
    claudeRow('user', '2026-11-25T02:00:00Z', '<command-name>/incubate</command-name><command-args>a recipe box</command-args>'),
    claudeRow('assistant', '2026-11-25T02:26:48Z', 'saved the recipe draft'),
    claudeRow('assistant', '2026-11-25T02:33:10Z', 'here is the recap once more'),
  ]));

  const cli = (...args) => {
    const res = spawnSync(process.execPath, [CLI, ...args], { cwd: pw, encoding: 'utf8', env });
    const lines = res.stdout.split(/\r?\n/).filter((l) => l !== '');
    return { status: res.status, lines, text: `skill-review ${args.join(' ')}\n${res.stdout}${res.stderr}` };
  };
  const ok = (...args) => {
    const res = cli(...args);
    assert.equal(res.status, 0, res.text);
    return res;
  };

  const findingsFile = join(dir, 'findings.json');
  const draftFile = join(dir, 'setup-draft.json');
  // `setup-input`, the model's `findings.json`, and a good `setup-draft`; returns the draft.
  const drafted = () => {
    ok('setup-input', '--out', dir);
    putJson(findingsFile, findingsFor(change));
    ok('setup-draft', dir);
    const draft = getJson(draftFile);
    assert.deepEqual(
      Object.keys(draft.record.deep.incubate ?? {}).sort(),
      [`Claude Code:${S5_ID}`, `Copilot CLI:${S1_ID}`],
      'fixture: both hand reviews match their Conversations',
    );
    return draft;
  };

  const head = () => git(home, ['rev-parse', 'HEAD']).trim();
  const homeState = () => ({ head: head(), status: git(home, ['status', '--porcelain']), files: snapshot(home) });
  // The IDs the `pool incubate` command lists, in its pool file.
  const poolIds = (name) => {
    const poolFile = join(root, name);
    ok('pool', 'incubate', '--out', poolFile);
    const { entries, pool } = getJson(poolFile);
    return {
      members: pool.map((m) => m.id).sort(),
      listed: [...new Set(Object.values(entries).map((e) => e.id))].sort(),
    };
  };

  return {
    root, home, pw, dir, env, before, recordFile, ledgerFile, findingsFile, draftFile,
    git, cli, ok, drafted, head, homeState, poolIds,
  };
}
const SEEN = (home) => join(home, 'skill-review', 'seen-record-types.json');
const BRIDGE_ROW = '| Claude Code | `bridge-session` | 1 | 1 | yes |';

// Adds an unknown `bridge-session` record to the Project Repo's Claude Code log, and a `continued-in`
// record to a log whose working folder is another folder.
function addUnknownRecords(fx) {
  const claude = join(fx.root, 'claude');
  const log = join(claude, 'projects', 'pw', `${S5_ID}.jsonl`);
  const bridge = { type: 'bridge-session', cwd: fx.pw, sessionId: S5_ID, timestamp: '2026-11-25T02:40:00Z' };
  put(log, `${readFileSync(log, 'utf8')}${JSON.stringify(bridge)}\n`);
  const elsewhere = join(fx.root, 'Elsewhere');
  const base = { cwd: elsewhere, sessionId: 'else-1' };
  put(join(claude, 'projects', 'elsewhere', 'else-1.jsonl'), jsonLines([
    { type: 'user', ...base, timestamp: '2026-11-25T03:00:00Z', message: { role: 'user', content: 'hello' } },
    { type: 'continued-in', ...base, timestamp: '2026-11-25T03:01:00Z' },
    { type: 'assistant', ...base, timestamp: '2026-11-25T03:02:00Z', message: { id: 'm1', role: 'assistant', content: [{ type: 'text', text: 'hi' }] } },
  ]));
}

// Makes the Home manifest version a version that no install record holds.
function addUnrecordedInstall(fx) {
  put(join(fx.home, '.git', 'personal-workflow', 'manifest.json'), JSON.stringify({ version: '7e8d9f0' }));
}

// The lines of stdout after a `## <name>` heading, up to the next heading or the final `setup draft` line.
function section(lines, name) {
  const from = lines.indexOf(`## ${name}`);
  assert.ok(from >= 0, `no "## ${name}" heading in:\n${lines.join('\n')}`);
  const rest = lines.slice(from + 1);
  const to = rest.findIndex((l) => l.startsWith('## ') || l.startsWith('skill-review: setup draft:'));
  return to < 0 ? rest : rest.slice(0, to);
}

const changeOf = (fx) => fx.git(fx.pw, ['rev-parse', '--short=7', 'HEAD~1']).trim();

test('[R78-50] setup-draft with no Claude Code log and an unrecorded install prints no notice before ## Notices, which lists both', (t) => {
  const fx = makeFixture(t);
  rmSync(join(fx.root, 'claude'), { recursive: true, force: true });
  addUnrecordedInstall(fx);
  fx.ok('setup-input', '--out', fx.dir);
  putJson(fx.findingsFile, { reviews: [], causes: [], observations: [], notProposed: [] });

  const res = fx.ok('setup-draft', fx.dir);

  const heading = res.lines.indexOf('## Notices');
  assert.ok(heading >= 0, res.text);
  assert.deepEqual(res.lines.slice(0, heading).filter((l) => l.startsWith('notice:')), [], 'no notice before the heading');
  const block = section(res.lines, 'Notices');
  assert.ok(block.includes('notice: no-conversation-log: Claude Code'), res.text);
  assert.ok(block.includes('notice: unrecorded-install: 7e8d9f0'), res.text);
  assert.equal(res.lines.at(-1), `skill-review: setup draft: ${fx.draftFile}`);
});

test('[R78-51] ## Unknown Record Types follows ## Notices and holds only the bridge-session row of the Project Repo', (t) => {
  const fx = makeFixture(t);
  addUnrecordedInstall(fx);
  addUnknownRecords(fx);
  fx.ok('setup-input', '--out', fx.dir);
  putJson(fx.findingsFile, findingsFor(changeOf(fx)));

  const res = fx.ok('setup-draft', fx.dir);

  const notices = res.lines.indexOf('## Notices');
  const table = res.lines.indexOf('## Unknown Record Types');
  assert.ok(notices >= 0, res.text);
  assert.ok(table > notices, `the table follows the notices:\n${res.text}`);
  assert.deepEqual(section(res.lines, 'Unknown Record Types'), [
    '| Harness | Record Type | Records | Logs | New |',
    '|---|---|---|---|---|',
    BRIDGE_ROW,
  ]);
  assert.ok(!res.text.includes('continued-in'), 'the other folder log is not scanned');
  assert.equal(res.lines.at(-1), `skill-review: setup draft: ${fx.draftFile}`);
  assert.equal(res.lines.length - 1, table + 4, 'the table is the last block before the final line');
});

test('[R78-52] with no notice and no unknown record setup-draft prints no ## Notices and the table holds None.', (t) => {
  const fx = makeFixture(t);
  fx.ok('setup-input', '--out', fx.dir);
  putJson(fx.findingsFile, findingsFor(changeOf(fx)));

  const res = fx.ok('setup-draft', fx.dir);

  assert.ok(!res.lines.includes('## Notices'), res.text);
  assert.deepEqual(res.lines.filter((l) => l.startsWith('notice:')), []);
  const table = res.lines.indexOf('## Unknown Record Types');
  assert.ok(table >= 0, res.text);
  assert.deepEqual(res.lines.slice(table), [
    '## Unknown Record Types',
    'None.',
    `skill-review: setup draft: ${fx.draftFile}`,
  ]);
});

test('[R109-10] setup-approve writes the seen-types file with this run\'s pairs and commits it with the records', (t) => {
  const fx = makeFixture(t);
  addUnknownRecords(fx);
  fx.ok('setup-input', '--out', fx.dir);
  putJson(fx.findingsFile, findingsFor(changeOf(fx)));
  fx.ok('setup-draft', fx.dir);
  const headBefore = fx.head();

  fx.ok('setup-approve', fx.dir);

  assert.equal(
    readFileSync(SEEN(fx.home), 'utf8'),
    `${JSON.stringify({ format: 1, types: [{ harness: 'Claude Code', type: 'bridge-session' }] }, null, 2)}\n`,
  );
  assert.equal(fx.git(fx.home, ['rev-list', '--count', `${headBefore}..HEAD`]).trim(), '1');
  const committed = fx.git(fx.home, ['show', '--name-only', '--format=', 'HEAD']).split(/\r?\n/).filter(Boolean).sort();
  assert.deepEqual(committed, RECORD_PATHS);
  assert.equal(fx.git(fx.home, ['status', '--porcelain', '--', ...RECORD_PATHS]), '');
});

test('[R109-11] a setup-draft with no setup-approve leaves no seen-types file (failure)', (t) => {
  const fx = makeFixture(t);
  addUnknownRecords(fx);
  fx.ok('setup-input', '--out', fx.dir);
  putJson(fx.findingsFile, findingsFor(changeOf(fx)));

  const res = fx.ok('setup-draft', fx.dir);

  assert.ok(res.lines.includes(BRIDGE_ROW), res.text);
  assert.ok(!existsSync(SEEN(fx.home)), 'no seen-record-types.json');
  assert.equal(fx.git(fx.home, ['status', '--porcelain']), '');
});
