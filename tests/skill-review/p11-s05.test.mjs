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
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p11s05-')));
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

const ledgerBlock = (ledger, causeId) => {
  const lines = ledger.split(/\r?\n/);
  const from = lines.findIndex((l) => l.startsWith(`### ${causeId} `));
  assert.ok(from >= 0, `ledger.md has no entry for ${causeId}:\n${ledger}`);
  const rest = lines.slice(from + 1);
  const to = rest.findIndex((l) => l.startsWith('##'));
  return [lines[from], ...(to < 0 ? rest : rest.slice(0, to))];
};

test('[R78-23] setup-approve writes the record and ledger.md and commits only those two paths', (t) => {
  const fx = makeFixture(t);
  put(join(fx.home, 'notes.txt'), 'untracked Home Repo file\n');
  put(join(fx.home, 'staged.txt'), 'staged Home Repo file\n');
  fx.git(fx.home, ['add', 'staged.txt']);
  const oldLedger = readFileSync(fx.ledgerFile, 'utf8');
  const draft = fx.drafted();
  const headBefore = fx.head();

  const res = fx.ok('setup-approve', fx.dir);

  assert.equal(readFileSync(fx.recordFile, 'utf8'), `${JSON.stringify(draft.record, null, 2)}\n`, 'the shown draft record is written');
  const ledger = readFileSync(fx.ledgerFile, 'utf8');
  assert.notEqual(ledger, oldLedger, 'ledger.md is rewritten');
  assert.equal(ledger.split(/\r?\n/)[0], '# Review Record');
  assert.equal(ledgerBlock(ledger, 'C01')[0], '### C01 incubate Step 3');
  assert.equal(ledgerBlock(ledger, 'C02')[0], '### C02 incubate Step 5');
  assert.ok(!existsSync(join(fx.home, 'skill-review', 'summaries')), 'no summaries/ file');
  assert.equal(fx.git(fx.home, ['rev-list', '--count', `${headBefore}..HEAD`]).trim(), '1', 'one new Home Repo commit');
  assert.equal(fx.git(fx.home, ['log', '-1', '--format=%s']).trim(), SUBJECT);
  const committed = fx.git(fx.home, ['show', '--name-only', '--format=', 'HEAD']).split(/\r?\n/).filter(Boolean).sort();
  assert.deepEqual(committed, RECORD_PATHS);
  assert.equal(fx.git(fx.home, ['status', '--porcelain', '--', ...RECORD_PATHS]), '', 'both records are committed as written');
  const sha = fx.git(fx.home, ['rev-parse', '--short=7', 'HEAD']).trim();
  assert.equal(res.lines.at(-1), `skill-review: committed ${sha}`, res.text);
});

test('[R84-04] the written record holds no flag review state, keeps the installs, and leaves the Handoffs pending', (t) => {
  const fx = makeFixture(t);
  fx.drafted();

  fx.ok('setup-approve', fx.dir);

  const text = readFileSync(fx.recordFile, 'utf8');
  const record = JSON.parse(text);
  assert.equal(record.format, 2);
  assert.ok(!('legacy' in record), 'no legacy');
  assert.ok(!('conversations' in record), 'no reviewed line');
  assert.deepEqual(record.observations.map((o) => o.id), ['O13', 'O14', 'O15']);
  assert.doesNotMatch(text, /\bO(0[1-9]|1[0-2])\b/, 'no O01-O12');
  assert.deepEqual(
    record.handoffs.map((h) => [h.id, h.state]).sort(),
    fx.before.handoffs.map((h) => [h.id, 'pending']).sort(),
  );
  assert.deepEqual(record.handoffs.filter((h) => 'reviewedAt' in h), [], 'no reviewed state is left on a Handoff');
  assert.equal(JSON.stringify(record.installs), JSON.stringify(fx.before.installs));
});

test('[R78-24] after setup-approve, pool incubate lists no marked Conversation', (t) => {
  const fx = makeFixture(t);
  assert.deepEqual(fx.poolIds('pool-before.json').members, [S1_ID, S5_ID, OTHER_ID].sort(), 'fixture: all three start in the Pool');
  fx.drafted();
  fx.ok('setup-approve', fx.dir);

  const after = fx.poolIds('pool-after.json');

  assert.deepEqual(after.members, [OTHER_ID]);
  assert.deepEqual(after.listed, [OTHER_ID]);
});

test('[R78-25] ledger.md shows the changed Cause as changed, installed at commit time', (t) => {
  const fx = makeFixture(t);
  fx.drafted();

  fx.ok('setup-approve', fx.dir);

  const block = ledgerBlock(readFileSync(fx.ledgerFile, 'utf8'), 'C01');
  assert.ok(block.includes('State: changed, installed at commit time'), block.join('\n'));
});

test('[R78-26] the next incubate Recheck after setup asks about the changed Cause', (t) => {
  const fx = makeFixture(t);
  fx.drafted();
  fx.ok('setup-approve', fx.dir);
  const input = join(fx.root, 'review');

  fx.ok('review-input', 'incubate', 'copilot', OTHER_ID, '--out', input);
  putJson(join(input, 'report.json'), {
    wentWrong: [],
    wentWell: [{ text: 'The sort request was handled at once.', quote: { time: '11:02:00', text: 'sorting by date now' } }],
    notChecked: [],
    verdict: 'No problem appeared.',
  });
  fx.ok('lock', input);
  const res = fx.ok('recheck', input);

  const asked = getJson(join(input, 'recheck-questions.json')).asked.map((c) => c.id);
  assert.ok(asked.includes('C01'), `asked: ${asked.join(', ')}`);
  const line = res.lines.find((l) => l.startsWith('asked: '));
  assert.ok(line?.slice('asked: '.length).split(', ').includes('C01'), res.text);
  assert.match(readFileSync(join(input, 'recheck-questions.md'), 'utf8'), /^## C01$/m);
});

test('[R78-27] setup-approve refuses when findings.json changed after the draft', (t) => {
  const fx = makeFixture(t);
  fx.drafted();
  const findings = getJson(fx.findingsFile);
  findings.causes[1].sentence = 'The step does not limit a second summary.';
  putJson(fx.findingsFile, findings);
  const home = fx.homeState();
  const folder = snapshot(fx.dir);

  const res = fx.cli('setup-approve', fx.dir);

  assert.deepEqual(res.lines, ['skill-review: review-invalid: setup-draft.json: findings.json changed; rerun setup-draft'], res.text);
  assert.equal(res.status, 1, res.text);
  assert.deepEqual(fx.homeState(), home, 'no Home Repo file or commit changes');
  assert.deepEqual(snapshot(fx.dir), folder, 'no setup folder file changes');
});

test('[R78-28] setup-approve refuses when the Review Record changed after the draft', (t) => {
  const fx = makeFixture(t);
  fx.drafted();
  const record = getJson(fx.recordFile);
  record.installs.push({ version: '5d6e7f8', source: record.installs[0].source, at: '2026-11-29T11:00:00Z', contains: [] });
  putJson(fx.recordFile, record);
  fx.git(fx.home, ['commit', '-m', 'record another install', '--', 'skill-review/review-record.json']);
  const home = fx.homeState();
  const folder = snapshot(fx.dir);

  const res = fx.cli('setup-approve', fx.dir);

  assert.deepEqual(res.lines, ['skill-review: review-invalid: setup-draft.json: the Review Record changed; rerun setup-draft'], res.text);
  assert.equal(res.status, 1, res.text);
  assert.deepEqual(fx.homeState(), home, 'nothing is written');
  assert.deepEqual(snapshot(fx.dir), folder, 'no setup folder file changes');
});

test('[R78-29] a draft with no setup-approve leaves the Home Repo unchanged and setup can run again', (t) => {
  const fx = makeFixture(t);
  const home = fx.homeState();
  fx.drafted();
  assert.deepEqual(fx.homeState(), home, 'the draft writes nothing to the Home Repo');

  const res = fx.cli('setup-input', '--out', fx.dir);

  assert.equal(res.status, 0, res.text);
  assert.ok(res.lines.includes(`skill-review: setup folder: ${fx.dir}`), res.text);
  assert.ok(res.lines.includes(`skill-review: read: ${DOCUMENT}`), res.text);
  assert.deepEqual(fx.homeState(), home);
});

test('[R78-30] a second setup-approve prints setup already done and makes no commit', (t) => {
  const fx = makeFixture(t);
  fx.drafted();
  fx.ok('setup-approve', fx.dir);
  assert.equal(fx.git(fx.home, ['log', '-1', '--format=%s']).trim(), SUBJECT, 'fixture: the setup is committed');
  const home = fx.homeState();

  const res = fx.cli('setup-approve', fx.dir);

  assert.deepEqual(res.lines, ['skill-review: setup already done'], res.text);
  assert.equal(res.status, 0, res.text);
  assert.deepEqual(fx.homeState(), home, 'no new commit and no file change');
});

test('[R63-13] setup leaves the Project Repo status unchanged', (t) => {
  const fx = makeFixture(t);
  const status = fx.git(fx.pw, ['status', '--porcelain']);
  const head = fx.git(fx.pw, ['rev-parse', 'HEAD']);
  assert.notEqual(status, '', 'fixture: the Project Repo starts with uncommitted work');

  fx.drafted();
  fx.ok('setup-approve', fx.dir);

  assert.equal(fx.git(fx.pw, ['status', '--porcelain']), status);
  assert.equal(fx.git(fx.pw, ['rev-parse', 'HEAD']), head);
});

test('[Q-offline-02] the three setup commands work with every child process network-blocked', (t) => {
  const fx = makeFixture(t, (root) => ({
    NODE_OPTIONS: `--import ${BLOCK}`,
    SKILL_REVIEW_BLOCK_MARKER: join(root, 'network-marker.txt'),
  }));

  // control: the preload really blocks and marks a network call in a child process
  const probeMarker = join(fx.root, 'probe-marker.txt');
  const probe = spawnSync(process.execPath, ['-e', "try { fetch('http://127.0.0.1:9'); } catch {}"], {
    encoding: 'utf8', env: { ...fx.env, SKILL_REVIEW_BLOCK_MARKER: probeMarker },
  });
  assert.equal(probe.status, 0, probe.stderr);
  assert.ok(existsSync(probeMarker), 'the preload marks a network call');

  // `drafted` asserts exit 0 of setup-input and setup-draft
  fx.drafted();
  fx.ok('setup-approve', fx.dir);

  const marker = fx.env.SKILL_REVIEW_BLOCK_MARKER;
  assert.ok(!existsSync(marker), existsSync(marker) ? `network used: ${readFileSync(marker, 'utf8')}` : '');
});

test('[R78-31] a failing pre-commit hook prints commit-failed and both record paths', (t) => {
  const fx = makeFixture(t);
  fx.drafted();
  const hook = join(fx.home, '.git', 'hooks', 'pre-commit');
  put(hook, '#!/bin/sh\necho "pre-commit refused the records" >&2\nexit 1\n');
  chmodSync(hook, 0o755);
  const head = fx.head();

  const res = fx.cli('setup-approve', fx.dir);

  assert.equal(res.lines[0], 'skill-review failed: commit-failed: pre-commit refused the records', res.text);
  assert.equal(res.status, 1, res.text);
  assert.equal(res.lines.length, 4, res.text);
  const named = res.lines.slice(1).map((line) => {
    assert.ok(line.startsWith('record: '), `expected a record line, got "${line}"`);
    return resolve(fx.home, line.slice('record: '.length));
  });
  assert.deepEqual(
    named.sort(),
    [resolve(fx.ledgerFile), resolve(fx.recordFile), resolve(fx.home, 'skill-review', 'seen-record-types.json')].sort(),
  );
  assert.equal(fx.head(), head, 'no new commit');
});
