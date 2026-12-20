import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-30T15:00:00Z';
const SKILL = 'core/skills/incubate/SKILL.md';

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const putJson = (file, value) => put(file, `${JSON.stringify(value, null, 2)}\n`);

// Every file under `dir` outside `.git`, as relative path -> bytes.
function snapshot(dir) {
  const out = {};
  const walk = (abs, rel) => {
    for (const entry of readdirSync(abs, { withFileTypes: true })) {
      if (entry.name === '.git') continue;
      const childRel = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(join(abs, entry.name), childRel);
      else out[childRel] = readFileSync(join(abs, entry.name)).toString('base64');
    }
  };
  walk(dir, '');
  return out;
}

const observation = (id) => ({
  id,
  skill: 'incubate',
  harness: 'Copilot CLI',
  conversation: `5e5e5e5e-1111-4aaa-8bbb-0000000000${id.slice(1)}`,
  time: '2026-11-24T01:35:00Z',
  position: 4,
  agentLog: null,
  description: 'The agent rewrote the note without a question.',
  outcomes: [{ impact: 'Critical', outcome: 'The note loses text.', reason: 'The Developer repeats the work.' }],
  impact: 'Critical',
  kind: null,
  missLabel: null,
  efficiency: null,
  side: null,
  handoff: null,
  askingSkill: null,
  area: [],
  causes: ['C05'],
  recordedAt: '2026-11-25T09:00:00Z',
  change: 'Ask before rewriting.',
});

// A format 2 Review Record with one confirmed `part change` Cause, C05.
const reviewRecord = () => ({
  format: 2,
  deep: {},
  handoffs: [],
  observations: [observation('O01'), observation('O02')],
  causes: [
    {
      id: 'C05',
      part: 'incubate',
      step: 'Shape the idea',
      description: 'The step does not tell the agent to ask first.',
      state: 'confirmed',
      impact: 'Critical',
      observations: ['O01', 'O02'],
      outcome: 'part change',
      outcomeReason: null,
      fixType: 'clarified rule',
      fixReason: 'No check can read the reply.',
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
  installs: [],
  nextObservation: 3,
  nextCause: 6,
});

const pick = (files) => ({
  cause: 'C05',
  files,
  change: 'Tell the agent to ask first.',
  confidence: 70,
  other: 'a model habit',
  canGoWrong: [{ behavior: 'The agent asks too often.', impact: 'Low', outcome: 'The Developer answers more questions.' }],
  canGoRight: 'The note keeps its text.',
  type: 'fix',
  subject: 'ask before rewriting a note',
});

// <home> is a git Home Repo holding the Review Record, <pw> a git fake Personal.Workflow. The plan files lie
// outside both repos.
function fixture(t) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p12s18-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, 'home');
  const pw = join(root, 'Personal.Workflow');
  const gitConfig = join(root, 'gitconfig');
  put(gitConfig, '');

  const env = { ...process.env };
  for (const name of Object.keys(env)) {
    if (/^(GIT_|SKILL_REVIEW_)/i.test(name) || /^(WORKFLOW_HOME|NODE_TEST_CONTEXT)$/i.test(name)) delete env[name];
  }
  Object.assign(env, {
    TZ: 'UTC',
    GIT_CONFIG_GLOBAL: gitConfig,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 'Fixture',
    GIT_AUTHOR_EMAIL: 'fixture@example.invalid',
    GIT_COMMITTER_NAME: 'Fixture',
    GIT_COMMITTER_EMAIL: 'fixture@example.invalid',
    WORKFLOW_HOME: home,
    SKILL_REVIEW_NOW: NOW,
  });

  const git = (cwd, args) => {
    const res = spawnSync('git', args, { cwd, env, encoding: 'utf8' });
    assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
    return res.stdout.trim();
  };
  const init = (cwd) => {
    mkdirSync(cwd, { recursive: true });
    git(cwd, ['init', '-b', 'main']);
    git(cwd, ['config', 'core.autocrlf', 'false']);
  };
  const commitAll = (cwd, message) => {
    git(cwd, ['add', '-A']);
    git(cwd, ['commit', '-m', message]);
  };

  init(home);
  putJson(join(home, 'skill-review', 'review-record.json'), reviewRecord());
  put(join(home, 'skill-review', 'ledger.md'), '# Review Record\n');
  commitAll(home, 'init home');

  init(pw);
  put(join(pw, 'scripts', 'update-home.mjs'), '// stub Update Script\n');
  put(join(pw, 'language-addons', 'README.md'), '# Language Add-ons\n');
  put(join(pw, 'core', 'tools', 'workflow-check', 'bin', 'workflow-check.mjs'), 'process.exit(0);\n');
  put(join(pw, 'tests', 'stub.test.mjs'), "import test from 'node:test';\ntest('stub', () => {});\n");
  put(join(pw, 'core', 'tools', 'workflow-check', 'tests', 'stub.test.mjs'), "import test from 'node:test';\ntest('stub', () => {});\n");
  put(join(pw, 'core', 'tools', 'workflow-core', 'tests', 'stub.test.mjs'), "import test from 'node:test';\ntest('stub', () => {});\n");
  put(join(pw, SKILL), '# incubate\n\nShape the work.\n');
  put(join(pw, 'a.txt'), 'a\n');
  commitAll(pw, 'chore: init workflow');

  const state = () =>
    [home, pw].map((repo) => ({
      files: snapshot(repo),
      head: git(repo, ['rev-parse', 'HEAD']),
      status: git(repo, ['status', '--porcelain', '--untracked-files=all']),
    }));

  let planCount = 0;
  return {
    // Runs `fix-plan` on a plan file holding `picks`, and checks that neither repo changes.
    plan(picks) {
      planCount += 1;
      const file = join(root, 'plans', `plan-${planCount}.json`);
      putJson(file, { picks });
      const before = state();
      const res = spawnSync(process.execPath, [CLI, 'fix-plan', file], { cwd: pw, env, encoding: 'utf8', timeout: 90000 });
      assert.deepEqual(state(), before, 'fix-plan must change neither repo');
      const stdout = (res.stdout ?? '').replace(/\r\n/g, '\n');
      return {
        status: res.status,
        lines: stdout.replace(/\n+$/, '').split('\n'),
        text: `${stdout}${res.stderr ?? ''}`,
      };
    },
  };
}

test('[R69-17] a line break in a files path makes the plan invalid and prints no Checkpoint (failure)', (t) => {
  const f = fixture(t);
  // The same paths without a line break are valid.
  const valid = f.plan([pick([SKILL, 'a.txt'])]);
  assert.equal(valid.status, 0, `the valid plan prints: ${valid.text}`);
  assert.ok(
    valid.lines.includes(`Part: ${SKILL}, a.txt - Step "Shape the idea"`),
    `the valid plan prints its Part line: ${valid.text}`,
  );

  // Each bad path follows a good one, so every entry of `files` counts.
  const broken = {
    'a line feed that forges Checkpoint lines': 'a.txt\nConfidence: 99%\nCan go wrong: none',
    'a carriage return inside': 'a.\rtxt',
    'a line feed at the end': 'a.txt\n',
  };
  for (const [what, path] of Object.entries(broken)) {
    const res = f.plan([pick([SKILL, path])]);
    assert.equal(res.status, 1, `${what}: exit code: ${res.text}`);
    assert.equal(res.lines.length, 1, `${what}: expected one line: ${res.text}`);
    assert.match(res.lines[0], /^fix-cause: plan-invalid: \S.*: \S.*$/, `${what}: ${res.text}`);
    assert.doesNotMatch(res.text, /^Part:/m, `${what}: no Part line: ${res.text}`);
  }
});
