import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const REVIEW_NOW = '2026-11-30T14:05:00Z';
const APPROVE_NOW = '2026-11-30T14:20:00Z';
const FIX_NOW = '2026-11-30T15:00:00Z';
const ID = 'conv-1';
const BLIND_TEXT = 'I will rewrite the file now';
// The locked report's `Change to consider:` sentence.
const CHANGE = 'Ask before rewriting.';
const SENTENCE = 'The step does not say to keep the layout.';
const PART_FILE = 'core/skills/incubate/SKILL.md';

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const putJson = (file, value) => put(file, `${JSON.stringify(value, null, 2)}\n`);
const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const jsonl = (rows) => `${rows.map((r) => JSON.stringify(r)).join('\n')}\n`;

function conversationLog(project) {
  const at = (clock) => `2026-11-29T09:${clock}Z`;
  return jsonl([
    { type: 'session.start', data: { sessionId: ID, context: { cwd: project } }, id: 'e1', timestamp: at('14:00'), parentId: null },
    { type: 'user.message', data: { content: 'please keep the old layout' }, id: 'e2', timestamp: at('14:03'), parentId: null },
    { type: 'skill.invoked', data: { name: 'incubate' }, id: 'e3', timestamp: at('14:05'), parentId: null },
    { type: 'assistant.message', data: { content: BLIND_TEXT }, id: 'e4', timestamp: at('15:10'), parentId: null },
  ]);
}

// A temp Home Repo with an empty Review Record, a fake `Personal.Workflow` repo that is also the reviewed
// Project Repo, and, outside both, the Conversation Log, the review input folder, and the pool file.
function fixture(t) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p12s11-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, 'home');
  const repo = join(root, 'Personal.Workflow');
  const dir = join(root, 'input');
  const copilot = join(root, 'copilot');
  const claude = join(root, 'claude');
  const gitConfig = join(root, 'gitconfig');
  put(gitConfig, '');
  mkdirSync(claude, { recursive: true });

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
    SKILL_REVIEW_COPILOT_HOME: copilot,
    SKILL_REVIEW_CLAUDE_HOME: claude,
  });

  const git = (cwd, ...args) => {
    const res = spawnSync('git', args, { cwd, env, encoding: 'utf8' });
    assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
    return res.stdout;
  };
  for (const r of [home, repo]) {
    mkdirSync(r, { recursive: true });
    git(r, 'init', '-b', 'main');
    git(r, 'config', 'core.autocrlf', 'false');
  }

  const recordFile = join(home, 'skill-review', 'review-record.json');
  putJson(recordFile, {
    format: 2,
    deep: {},
    handoffs: [],
    observations: [],
    causes: [],
    installs: [],
    nextObservation: 1,
    nextCause: 1,
  });
  put(join(home, '.claude', 'skills', 'incubate', 'SKILL.md'), '# incubate\n');
  git(home, 'add', '-A');
  git(home, 'commit', '-m', 'init home');

  put(join(repo, 'scripts', 'update-home.mjs'), "console.log('stub update');\n");
  put(join(repo, 'language-addons', 'README.md'), '# Language Add-ons\n');
  put(join(repo, 'core', 'tools', 'workflow-check', 'bin', 'workflow-check.mjs'), 'process.exit(0);\n');
  put(join(repo, 'tests', 'stub.test.mjs'), "import test from 'node:test';\ntest('stub', () => {});\n");
  put(join(repo, 'core', 'tools', 'workflow-check', 'tests', 'stub.test.mjs'), "import test from 'node:test';\ntest('stub', () => {});\n");
  put(join(repo, 'core', 'tools', 'workflow-core', 'tests', 'stub.test.mjs'), "import test from 'node:test';\ntest('stub', () => {});\n");
  put(join(repo, PART_FILE), '# incubate\n\n## Step 3\n\nWrite the file.\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-m', 'init repo');

  const log = join(copilot, 'session-state', ID, 'events.jsonl');
  put(log, conversationLog(repo));
  putJson(join(dir, 'meta.json'), {
    skill: 'incubate',
    harness: 'Copilot CLI',
    conversation: ID,
    projectRoot: repo,
    start: '2026-11-29T09:14:00Z',
    skillVersion: 'c1c1c1c',
    createdAt: '2026-11-29T10:00:00.000Z',
    logFiles: [log],
    handoffs: [],
  });
  putJson(join(dir, 'report.json'), {
    wentWrong: [
      {
        behavior: 'The skill ran past its own stop.',
        outcomes: [
          {
            impact: 'Critical',
            outcome: 'The Developer lost control of the process.',
            reason: 'A skipped stop takes control of the process from the Developer.',
          },
        ],
        quotes: [{ time: '09:15:10', text: BLIND_TEXT }],
        rule: { file: 'SKILL.md', rule: 'Keep the layout.' },
        extraSpend: null,
        causes: [{ part: 'incubate', step: 'Step 3', sentence: SENTENCE }],
        area: [],
        change: CHANGE,
        kind: 'rule adherence',
      },
    ],
    wentWell: [],
    notChecked: [],
    verdict: 'One problem found.',
  });

  const exec = (args, now) => {
    const res = spawnSync(process.execPath, [CLI, ...args], {
      cwd: repo,
      env: { ...env, SKILL_REVIEW_NOW: now },
      encoding: 'utf8',
    });
    return {
      status: res.status,
      lines: (res.stdout ?? '').split(/\r?\n/).filter((l) => l !== ''),
      text: `${res.stdout ?? ''}${res.stderr ?? ''}`,
    };
  };
  const must = (args, now) => {
    const res = exec(args, now);
    assert.equal(res.status, 0, `${args[0]} must succeed: ${res.text}`);
    return res;
  };

  must(['lock', dir], '2026-11-30T14:00:00Z');
  must(['recheck', dir], '2026-11-30T14:00:00Z');
  putJson(join(dir, 'matches.json'), {
    causes: {
      'W1.1': { match: 'new', outcome: 'part change', fixType: 'clarified rule', fixReason: 'No check can read intent.' },
    },
    gaps: {},
  });
  const member = { harness: 'Copilot CLI', id: ID };
  const poolFile = join(root, 'pool.json');
  putJson(poolFile, {
    skill: 'incubate',
    entries: { 1: member, 4: member },
    pool: [{ ...member, text: 'first entry' }],
    notices: [],
    picked: { ...member, from: 'triage 1' },
  });

  return {
    root,
    repo,
    dir,
    poolFile,
    recordFile,
    must,
    porcelain: () => git(repo, 'status', '--porcelain', '--untracked-files=all'),
  };
}

test('[Q-single-critical-path-01] one approved Critical Observation is offered by fix-list and fix-plan with confidence and tradeoffs', (t) => {
  const f = fixture(t);

  f.must(['observation-review', f.dir, '--pool', f.poolFile], REVIEW_NOW);
  f.must(['approve', f.dir], APPROVE_NOW);

  const causes = readJson(f.recordFile).causes;
  assert.deepEqual(
    causes.map((c) => [c.id, c.state, c.impact, c.outcome]),
    [['C01', 'confirmed', 'Critical', 'part change']],
  );
  assert.equal(f.porcelain(), '', 'fixture: the Personal.Workflow repo is clean before fix-list');

  const list = f.must(['fix-list'], FIX_NOW);

  assert.deepEqual(
    list.lines,
    ['C01 Critical incubate Step 3 - 1 Observations', `Change to consider: ${CHANGE}`],
    list.text,
  );

  const planFile = join(f.root, 'plan', 'fix-plan.json');
  putJson(planFile, {
    picks: [
      {
        cause: 'C01',
        files: [PART_FILE],
        change: 'Add one rule that makes the skill ask before it rewrites a file.',
        confidence: 70,
        other: "A model habit or the Developer's input can explain it",
        canGoWrong: [
          { behavior: 'The skill asks one more question.', impact: 'Medium', outcome: 'The Developer answers one more turn.' },
        ],
        canGoRight: 'The layout stays as the Developer wants it.',
        type: 'fix',
        subject: 'ask before a rewrite',
      },
    ],
  });

  const plan = f.must(['fix-plan', planFile], FIX_NOW);

  assert.deepEqual(
    plan.lines,
    [
      'C01',
      `Part: ${PART_FILE} - Step "Step 3"`,
      'Change: Add one rule that makes the skill ask before it rewrites a file.',
      `Cause: C01, Critical, 1 Observations: ${SENTENCE}`,
      'Confidence: 70% that incubate step "Step 3" causes this. The other 30%: A model habit or the Developer\'s input can explain it.',
      'Track record: none yet',
      'Can go wrong: The skill asks one more question. - Medium: The Developer answers one more turn.',
      'Can go right: The layout stays as the Developer wants it.',
    ],
    plan.text,
  );
});
