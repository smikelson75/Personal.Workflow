import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-30T14:05:00Z';
const ASSISTANT_TEXT = 'I will rewrite the file now';
// `<N>`: a sentence in the Conversation Log; `<R>`: 8 consecutive words of it.
const N = 'The scheduler must keep every saved booking when the weekly import runs again.';
const R = 'keep every saved booking when the weekly import';
// `<V>`: a value that only a secret check removes.
const VALUE = 'abcd1234efgh5678';
const DRAFTS = ['summary-draft.md', 'review-draft.json', 'ledger-draft.md'];
const ROW = 'skill-review: review-invalid: locked-recheck.json: answers[0]';
const META = 'skill-review: review-invalid: meta.json: holds a secret';
const TRACE = { part: 'incubate', step: 'Step 3', sentence: 'The step does not say to keep the layout.' };
const FIX = { fixType: 'clarified rule', fixReason: 'No check can read intent.' };
const NEW = { match: 'new', outcome: 'part change', ...FIX };

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const putJson = (file, value) => put(file, JSON.stringify(value, null, 2) + '\n');

function git(cwd, ...args) {
  const res = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout;
}

// Every file under `dir` (git internals left out) as relative path -> base64 content.
function snapshot(dir) {
  const out = {};
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (e.name === '.git') continue;
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else out[relative(dir, p).replaceAll('\\', '/')] = readFileSync(p).toString('base64');
    }
  };
  walk(dir);
  return out;
}

const entry = {
  behavior: 'The skill rewrote the file.',
  outcomes: [{ impact: 'High', outcome: 'The Developer redid the work.', reason: 'The layout was lost.' }],
  quotes: [{ time: '09:15:10', text: ASSISTANT_TEXT }],
  rule: { file: 'SKILL.md', rule: 'Keep the layout.' },
  extraSpend: null,
  causes: [TRACE],
  area: [],
  change: 'Ask before rewriting.',
  kind: 'token cost',
};

// The stored `watching` Cause C01 and its one Observation.
const stored = {
  observations: [
    {
      id: 'O01',
      skill: 'incubate',
      harness: 'Copilot CLI',
      conversation: 'conv-0',
      time: '10:00:00',
      position: 3,
      agentLog: null,
      description: 'The skill ended too soon.',
      outcomes: [{ impact: 'Medium', outcome: 'The Developer asked again.', reason: 'One more turn was needed.' }],
      impact: 'Medium',
      kind: 'token cost',
      missLabel: null,
      efficiency: null,
      side: null,
      handoff: null,
      askingSkill: null,
      area: [],
      causes: ['C01'],
      recordedAt: '2026-11-27T10:00:00.000Z',
    },
  ],
  causes: [
    {
      id: 'C01',
      part: 'incubate',
      step: 'Step 3',
      description: 'The step lets the skill end early.',
      state: 'watching',
      impact: 'Medium',
      observations: ['O01'],
      outcome: 'part change',
      outcomeReason: null,
      ...FIX,
      dismissed: null,
      answers: [],
      changeCommit: null,
      trackerCommitAt: null,
      confidence: null,
      chances: [],
      fixes: [],
      gapArea: null,
      follows: null,
    },
  ],
};

// One valid `seen` row of the locked Recheck.
const seenRow = () => ({
  id: 'C01',
  answer: 'seen',
  effective: 'seen',
  quote: { time: '09:15:10', text: ASSISTANT_TEXT },
  outcome: { impact: 'Medium', outcome: 'The Developer asked again.', reason: 'One more turn was needed.' },
  extraSpend: null,
  impact: 'Medium',
});

// `<F>` with C01 asked: <home>, <proj> folder `Sched`, an input folder locked by the real `lock` command, and a
// locked-recheck.json holding one `seen` row.
function makeFixture() {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p10s23-')));
  const home = join(root, 'home');
  const proj = join(root, 'Sched');
  const dir = join(root, 'input');
  const copilot = join(root, 'copilot');
  const claude = join(root, 'claude');

  put(join(home, '.claude', 'skills', 'incubate', 'SKILL.md'), '# incubate\n');
  putJson(join(home, 'skill-review', 'review-record.json'), {
    format: 2,
    deep: {},
    handoffs: [],
    ...stored,
    installs: [],
    nextObservation: 2,
    nextCause: 2,
  });
  put(join(proj, 'README.md'), 'proj\n');
  for (const repo of [home, proj]) {
    git(repo, 'init', '-b', 'main');
    git(repo, 'config', 'core.autocrlf', 'false');
    git(repo, 'add', '-A');
    git(repo, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-m', 'init');
  }
  mkdirSync(copilot, { recursive: true });
  mkdirSync(claude, { recursive: true });

  const log = join(root, 'log', 'events.jsonl');
  const rows = [
    ['session.start', { sessionId: 'conv-1', context: { cwd: proj } }, '2026-11-29T09:14:00Z'],
    ['user.message', { content: 'please keep the old layout' }, '2026-11-29T09:14:03Z'],
    ['skill.invoked', { name: 'incubate', content: '# incubate\n' }, '2026-11-29T09:14:05Z'],
    ['assistant.message', { content: ASSISTANT_TEXT }, '2026-11-29T09:15:10Z'],
    ['assistant.message', { content: N }, '2026-11-29T09:16:00Z'],
  ];
  put(
    log,
    `${rows.map(([type, data, timestamp], i) => JSON.stringify({ type, data, id: `e${i + 1}`, timestamp, parentId: null })).join('\n')}\n`,
  );
  putJson(join(dir, 'meta.json'), {
    skill: 'incubate',
    harness: 'Copilot CLI',
    conversation: 'conv-1',
    projectRoot: proj,
    start: '2026-11-29T09:14:00Z',
    skillVersion: 'c1c1c1c',
    logFiles: [log],
    handoffs: [],
  });
  put(join(dir, 'transcript.md'), '# Conversation\n');
  put(join(dir, 'skill.md'), '# incubate\n');
  put(join(dir, 'user-interaction.md'), '');
  put(join(dir, 'impact-rules.md'), '- Critical: x\n');
  putJson(join(dir, 'report.json'), { wentWrong: [entry], wentWell: [], notChecked: [], verdict: 'The review is complete.' });
  const poolFile = join(root, 'pool.json');
  putJson(poolFile, {
    skill: 'incubate',
    entries: {},
    pool: [],
    notices: [],
    picked: { harness: 'Copilot CLI', id: 'conv-1', from: 'triage 2' },
  });

  const env = {
    ...process.env,
    TZ: 'UTC',
    WORKFLOW_HOME: home,
    SKILL_REVIEW_NOW: NOW,
    SKILL_REVIEW_COPILOT_HOME: copilot,
    SKILL_REVIEW_CLAUDE_HOME: claude,
    GIT_AUTHOR_NAME: 'Test Author',
    GIT_AUTHOR_EMAIL: 'author@example.test',
    GIT_COMMITTER_NAME: 'Test Author',
    GIT_COMMITTER_EMAIL: 'author@example.test',
  };
  const cli = (command, ...extra) => {
    const res = spawnSync(process.execPath, [CLI, command, dir, ...extra], { cwd: proj, env, encoding: 'utf8' });
    const stdout = res.stdout ?? '';
    return {
      status: res.status,
      lines: stdout.split(/\r?\n/).filter((l) => l !== ''),
      output: `exit ${res.status}\n${stdout}${res.stderr ?? ''}`,
    };
  };

  const locked = cli('lock');
  assert.equal(locked.status, 0, `fixture lock failed: ${locked.output}`);
  putJson(join(dir, 'recheck-questions.json'), {
    skill: 'incubate',
    asked: [{ id: 'C01', part: 'incubate', step: 'Step 3', description: 'The step lets the skill end early.' }],
    notAsked: [],
  });
  putJson(join(dir, 'matches.json'), { causes: { 'W1.1': NEW }, gaps: {} });
  const recheck = (row) => putJson(join(dir, 'locked-recheck.json'), { answers: [row], notices: [] });
  recheck(seenRow());

  return {
    root,
    home,
    dir,
    poolFile,
    recheck,
    review: (...extra) => cli('observation-review', ...extra),
    approve: () => cli('approve'),
    editMeta(fields) {
      const file = join(dir, 'meta.json');
      putJson(file, { ...JSON.parse(readFileSync(file, 'utf8')), ...fields });
    },
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
}

function withFixture(body) {
  const f = makeFixture();
  try {
    body(f);
  } finally {
    f.cleanup();
  }
}

// Runs observation-review and asserts it prints only `line`, exits 1, writes no draft file, and leaves <home> unchanged.
function refused(f, line) {
  const home = snapshot(f.home);
  const res = f.review();
  assert.deepEqual(res.lines, [line], res.output);
  assert.equal(res.status, 1, res.output);
  for (const name of DRAFTS) assert.ok(!existsSync(join(f.dir, name)), `${name} must not exist\n${res.output}`);
  assert.deepEqual(snapshot(f.home), home);
}

const editedRow = (id, title, edit, problem) =>
  test(`[${id}] ${title} (failure)`, () => {
    withFixture((f) => {
      const row = seenRow();
      edit(row);
      f.recheck(row);

      refused(f, `${ROW}.${problem}`);
    });
  });

editedRow('R76-31', 'a Recheck quote time that is not a time is refused', (row) => (row.quote.time = R), 'quote.time: not HH:mm:ss');
editedRow('R76-32', 'an added key in a Recheck outcome is refused', (row) => (row.outcome.note = R), 'outcome.note: unknown field');
editedRow('R76-33', 'an unknown Recheck row Impact is refused', (row) => (row.impact = R), 'impact: unknown Impact');
editedRow('R76-34', 'an unknown Recheck outcome Impact is refused', (row) => (row.outcome.impact = R), 'outcome.impact: unknown Impact');
editedRow('R76-35', 'an unknown effective answer is refused', (row) => (row.effective = R), 'effective: unknown');

test('[R64-32] a Project Repo folder name that holds a secret is refused (failure)', () => {
  withFixture((f) => {
    f.editMeta({ projectRoot: join(f.root, `token=${VALUE}`) });

    refused(f, META);
  });
});

test('[R64-33] a skill name that holds a secret is refused (failure)', () => {
  withFixture((f) => {
    f.editMeta({ skill: `token=${VALUE}` });

    refused(f, META);
  });
});

test('[R77-30] meta.json edited after the draft is refused by approve (failure)', () => {
  withFixture((f) => {
    const drafted = f.review('--pool', f.poolFile);
    assert.equal(drafted.status, 0, drafted.output);
    f.editMeta({ projectRoot: join(f.root, `token=${VALUE}`) });
    const home = snapshot(f.home);
    const head = git(f.home, 'rev-parse', 'HEAD');

    const res = f.approve();
    assert.deepEqual(res.lines, ['skill-review: review-invalid: review-draft.json: meta.json changed; rerun observation-review'], res.output);
    assert.equal(res.status, 1, res.output);
    assert.deepEqual(snapshot(f.home), home);
    assert.equal(git(f.home, 'rev-parse', 'HEAD'), head);
  });
});
