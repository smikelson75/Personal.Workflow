import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../core/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, 'core', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-12-31T15:00:00Z';

const SKILL_DIR = 'core/skills/incubate';
const SKILL = `${SKILL_DIR}/SKILL.md`;
const LOW = `${SKILL_DIR}/Low.mjs`;
const LOW_RENAMED = `${SKILL_DIR}/low.mjs`;
const LOW_AT_HEAD = 'export const low = 1;\n';

const CHECK_FAILED = 'check-failed: C05: test suite failed\n';

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const reviewRecord = () => ({
  format: 2,
  deep: {},
  handoffs: [],
  observations: [
    {
      id: 'O01',
      skill: 'incubate',
      harness: 'Copilot CLI',
      conversation: '5e5e5e5e-1111-4aaa-8bbb-000000000001',
      time: '2026-12-24T01:35:00Z',
      position: 4,
      agentLog: null,
      description: 'The agent rewrote the note without a question.',
      outcomes: [{ impact: 'High', outcome: 'The note loses text.', reason: 'The Developer repeats the work.' }],
      impact: 'High',
      kind: null,
      missLabel: null,
      efficiency: null,
      side: null,
      handoff: null,
      askingSkill: null,
      area: [],
      causes: ['C05'],
      recordedAt: '2026-12-25T09:00:00Z',
      change: 'Ask before rewriting.',
    },
  ],
  causes: [
    {
      id: 'C05',
      part: 'incubate',
      step: 'Shape the idea',
      description: 'The step does not tell the agent to ask first.',
      state: 'confirmed',
      impact: 'High',
      observations: ['O01'],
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
  nextObservation: 2,
  nextCause: 6,
});

const pick = (files) => ({
  cause: 'C05',
  files,
  change: 'Tell the agent to ask first.',
  confidence: 70,
  other: 'A model habit can also explain it.',
  canGoWrong: [
    { behavior: 'The agent asks too often.', impact: 'Low', outcome: 'The Developer answers more questions.' },
  ],
  canGoRight: 'The note keeps its text.',
  type: 'fix',
  subject: 'ask before rewriting a note',
});

const PASSING_STUB = "import test from 'node:test';\ntest('stub', () => {});\n";

// Fails when the C05 skill file holds `BREAKS-SUITE`.
const guardStub = (skillFile) => `import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

test('stub guard suite', () => {
  assert.equal(readFileSync(${JSON.stringify(skillFile)}, 'utf8').includes('BREAKS-SUITE'), false);
});
`;

// <home> is a git Home Repo holding the Review Record, <pw> a git fake Personal.Workflow. The plan file lies
// outside both repos.
function fixture(t) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p18s02-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, 'home');
  const pw = join(root, 'Personal.Workflow');
  const plan = join(root, 'plan.json');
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
  const commitAll = (cwd, message) => {
    git(cwd, ['init', '-b', 'main']);
    git(cwd, ['config', 'core.autocrlf', 'false']);
    git(cwd, ['add', '-A']);
    git(cwd, ['commit', '-m', message]);
  };
  const abs = (file) => join(pw, ...file.split('/'));
  const recordFile = join(home, 'skill-review', 'review-record.json');

  put(recordFile, `${JSON.stringify(reviewRecord(), null, 2)}\n`);
  put(join(home, 'skill-review', 'ledger.md'), '# Review Record\n');
  commitAll(home, 'init home');

  put(abs('scripts/update-home.mjs'), '// stub Update Script\n');
  put(abs('language-addons/README.md'), '# Language Add-ons\n');
  put(abs('core/tools/workflow-check/bin/workflow-check.mjs'), '');
  put(abs('core/tools/workflow-check/tests/stub.test.mjs'), PASSING_STUB);
  put(abs('core/tools/workflow-core/tests/stub.test.mjs'), PASSING_STUB);
  put(abs('tests/guard.test.mjs'), guardStub(abs(SKILL)));
  put(abs(SKILL), '# incubate\n\nShape the work.\n');
  put(abs(LOW), LOW_AT_HEAD);
  commitAll(pw, 'chore: init workflow');

  return {
    abs,
    text: (file) => readFileSync(abs(file), 'utf8'),
    git: (...args) => git(pw, args),
    homeStatus: () => `${git(home, ['rev-parse', 'HEAD'])}\n${git(home, ['status', '--porcelain'])}`,
    record: () => JSON.parse(readFileSync(recordFile, 'utf8')),
    // Runs `fix-commit` for C05 on a plan file whose pick names `files`.
    fixCommit(files) {
      put(plan, `${JSON.stringify({ picks: [pick(files)] }, null, 2)}\n`);
      const res = spawnSync(process.execPath, [CLI, 'fix-commit', plan, 'C05'], {
        cwd: pw,
        env,
        encoding: 'utf8',
        timeout: 90000,
      });
      return {
        status: res.status,
        stdout: (res.stdout ?? '').replace(/\r\n/g, '\n'),
        text: `${res.stdout ?? ''}${res.stderr ?? ''}`,
      };
    },
  };
}

test('[R70-24] a failed check restores a staged rename that changed only letter case and has rewritten content (failure)', (t) => {
  const f = fixture(t);
  f.git('config', 'core.ignorecase', 'true');
  const base = f.git('rev-parse', 'HEAD');
  const homeBefore = f.homeStatus();
  const record = f.record();
  const skillAtHead = f.text(SKILL);

  f.git('mv', '--', LOW, LOW_RENAMED);
  put(f.abs(LOW_RENAMED), Array.from({ length: 12 }, (_, i) => `export const rewritten${i} = ${i};\n`).join(''));
  f.git('add', '--', LOW_RENAMED);
  writeFileSync(f.abs(SKILL), `${skillAtHead}BREAKS-SUITE\n`);
  assert.equal(
    f.git('status', '--porcelain'),
    `D  ${LOW}\n M ${SKILL}\nA  ${LOW_RENAMED}`,
    'fixture: Git lists the rename as two paths',
  );

  const res = f.fixCommit([SKILL, LOW_RENAMED]);

  assert.equal(res.stdout, CHECK_FAILED, res.text);
  assert.equal(res.status, 1, res.text);
  assert.deepEqual(readdirSync(f.abs(SKILL_DIR)).sort(), ['Low.mjs', 'SKILL.md'], 'the file has its old name again');
  assert.equal(f.text(LOW), LOW_AT_HEAD, 'the renamed file has its content of HEAD');
  assert.equal(f.text(SKILL), skillAtHead, 'the other planned path is restored');
  assert.equal(f.git('status', '--porcelain', '--untracked-files=all'), '', 'nothing stays staged or changed');
  assert.equal(f.git('rev-parse', 'HEAD'), base, 'no commit in the fake repo');
  assert.equal(f.homeStatus(), homeBefore, 'the Home Repo is unchanged');
  assert.deepEqual(f.record(), record, 'C05 stays confirmed');
});

test('[R70-25] a failed check restores every other planned path when a folder stands at a staged new file (failure)', (t) => {
  const f = fixture(t);
  const base = f.git('rev-parse', 'HEAD');
  const homeBefore = f.homeStatus();
  const record = f.record();
  const skillAtHead = f.text(SKILL);
  // In the order that Git lists the planned paths, the folder comes before both other paths.
  const replaced = `${SKILL_DIR}/A-new.mjs`;
  const added = `${SKILL_DIR}/z-new.mjs`;
  const inFolder = `${replaced}/kept.txt`;

  put(f.abs(replaced), 'export const replaced = 1;\n');
  put(f.abs(added), 'export const added = 1;\n');
  f.git('add', '--', replaced, added);
  rmSync(f.abs(replaced));
  put(f.abs(inFolder), 'kept\n');
  writeFileSync(f.abs(SKILL), `${skillAtHead}BREAKS-SUITE\n`);

  const res = f.fixCommit([replaced, SKILL, added]);

  assert.equal(res.stdout, CHECK_FAILED, res.text);
  assert.equal(res.status, 1, res.text);
  assert.equal(f.text(SKILL), skillAtHead, 'the edited planned path is restored');
  assert.equal(existsSync(f.abs(added)), false, 'the other new planned file is removed');
  assert.equal(f.text(inFolder), 'kept\n', 'the file in the folder, which the plan does not name, is kept');
  assert.equal(
    f.git('status', '--porcelain', '--untracked-files=all'),
    `?? ${inFolder}`,
    'no planned path stays staged',
  );
  assert.equal(f.git('rev-parse', 'HEAD'), base, 'no commit in the fake repo');
  assert.equal(f.homeStatus(), homeBefore, 'the Home Repo is unchanged');
  assert.deepEqual(f.record(), record, 'C05 stays confirmed');
});
