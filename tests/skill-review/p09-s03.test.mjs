import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-29T12:00:00Z';
const C1_DATE = '2026-11-08T09:00:00Z';
const C1_INSTALL = '2026-11-09T09:00:00Z';
const WRITER_START = '2026-11-10T09:00:00Z';
const SESSION_DATE = '2026-11-12T09:00:00Z';
const C2_DATE = '2026-11-15T09:00:00Z';
const CONV_START = '2026-11-20T10:00:00Z';
const READER_ID = 'a1000001-0000-4000-8000-000000000001';
const WRITER_ID = 'b2000002-0000-4000-8000-000000000002';
const SESSION = '.workflow/sessions/context-1.md';

const LIST_A = ['1. Problem, user.', '5. Inputs, outputs.'];
const LIST_A_VALUES = ['- 1: problem', '- 1: user', '- 5: inputs', '- 5: outputs'];
const LIST_C2 = ['1. Budget, deadline.', '5. Colours, fonts.'];
const LIST_C2_VALUES = ['- 1: budget', '- 1: deadline', '- 5: colours', '- 5: fonts'];
const LIST_HOME_OTHER = ['3. Trigger, workflow.'];

// A brain-storm SKILL.md holding one root branch list, with other numbered lists before and after it.
function brainStormText(list) {
  return [
    '# brain-storm',
    '',
    '1. Read the idea.',
    '',
    'Root branches (always cover 1-4):',
    '',
    ...list,
    '',
    'Every answer may open child branches.',
    '',
    '1. Ask one question.',
    '',
  ].join('\n');
}

function git(cwd, ...args) {
  const res = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout;
}

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

function at(startIso, minutes) {
  return new Date(Date.parse(startIso) + minutes * 60000).toISOString();
}

const install = (source, when) => ({ version: source.slice(0, 7), source, at: when, contains: [] });

function makeFixture({ homeBrainStorm = '# brain-storm\n' } = {}) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p09s03-')));
  const home = join(root, 'home');
  const proj = join(root, 'proj');
  const copilot = join(root, 'copilot');
  const claude = join(root, 'claude');
  for (const dir of [home, proj]) {
    mkdirSync(dir, { recursive: true });
    git(dir, 'init', '-b', 'main');
    git(dir, 'config', 'core.autocrlf', 'false');
  }
  for (const skill of ['incubate', 'behavior-spec', 'work-planner', 'pull-work']) {
    put(join(home, '.claude', 'skills', skill, 'SKILL.md'), `# ${skill}\n`);
  }
  put(join(home, '.claude', 'skills', 'brain-storm', 'SKILL.md'), homeBrainStorm);
  put(join(proj, 'README.md'), 'proj\n');
  mkdirSync(join(copilot, 'session-state'), { recursive: true });
  mkdirSync(join(claude, 'projects', 'p'), { recursive: true });
  const outDir = join(root, 'out', 'input');
  const env = {
    ...process.env,
    WORKFLOW_HOME: home,
    SKILL_REVIEW_NOW: NOW,
    SKILL_REVIEW_COPILOT_HOME: copilot,
    SKILL_REVIEW_CLAUDE_HOME: claude,
    TZ: 'UTC',
  };
  delete env.SKILL_REVIEW_SOURCE;

  const fx = {
    proj, outDir,
    abs: (rel) => join(proj, ...rel.split('/')),
    put: (rel, text) => put(fx.abs(rel), text),
    commit(date, message) {
      git(proj, 'add', '-A');
      const res = spawnSync(
        'git',
        ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-m', message],
        { cwd: proj, encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } },
      );
      assert.equal(res.status, 0, `commit failed: ${res.stderr}${res.stdout}`);
      return git(proj, 'rev-parse', 'HEAD').trim();
    },
    // Writes the Home Repo Review Record with `installs` and commits the Home Repo.
    sealHome(installs = []) {
      const record = { format: 2, deep: {}, handoffs: [], observations: [], causes: [], installs, nextObservation: 1, nextCause: 1 };
      put(join(home, 'skill-review', 'review-record.json'), `${JSON.stringify(record, null, 2)}\n`);
      git(home, 'add', '-A');
      git(home, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-m', 'init');
    },
    // rows: [minutes after start, type, data]; session.start is line 1
    copilotLog(id, start, rows) {
      const all = [[0, 'session.start', { sessionId: id, context: { cwd: proj } }], ...rows];
      const text = all
        .map(([min, type, data], i) => JSON.stringify({ type, data, id: `e${i + 1}`, timestamp: at(start, min), parentId: null }))
        .join('\n');
      put(join(copilot, 'session-state', id, 'events.jsonl'), `${text}\n`);
    },
    reviewInput(skill) {
      const res = spawnSync(process.execPath, [CLI, 'review-input', skill, 'copilot', READER_ID, '--out', outDir], {
        cwd: proj, encoding: 'utf8', env,
      });
      return { status: res.status, stdout: res.stdout ?? '' };
    },
    meta() {
      const file = join(outDir, 'meta.json');
      assert.ok(existsSync(file), 'meta.json written');
      return JSON.parse(readFileSync(file, 'utf8'));
    },
    areas() {
      const file = join(outDir, 'areas.md');
      assert.ok(existsSync(file), 'areas.md written');
      return readFileSync(file, 'utf8');
    },
    cleanup() {
      rmSync(root, { recursive: true, force: true });
    },
  };
  return fx;
}

const skillRow = (name) => [0, 'skill.invoked', { name }];
const touchRow = (min, toolName, path) => [min, 'tool.execution_start', { toolName, arguments: { path } }];

// A Copilot Conversation of `skill` that writes `rel`.
function writerConv(fx, skill, rel) {
  fx.copilotLog(WRITER_ID, WRITER_START, [
    skillRow(skill),
    touchRow(5, 'create', fx.abs(rel)),
    [10, 'assistant.message', { content: 'done' }],
  ]);
}

// A Copilot Conversation of `skill` that reads `rel`.
function readerConv(fx, skill, rel) {
  fx.copilotLog(READER_ID, CONV_START, [
    [0, 'user.message', { content: 'go' }],
    skillRow(skill),
    touchRow(2, 'view', fx.abs(rel)),
    [10, 'assistant.message', { content: 'done' }],
  ]);
}

// A behavior-spec Conversation reading a final Session that a brain-storm Conversation wrote.
function sessionHandoff(fx) {
  fx.put(SESSION, '# Session\n\nStatus: final\n');
  fx.commit(SESSION_DATE, 'session');
  writerConv(fx, 'brain-storm', SESSION);
  readerConv(fx, 'behavior-spec', SESSION);
}

// Makes <proj> a Personal.Workflow source holding the skill text at one commit.
function sourceCommit(fx, list, date, message) {
  fx.put('scripts/update-home.mjs', '// source marker\n');
  fx.put('language-addons/README.md', 'addons\n');
  fx.put('.github/skills/brain-storm/SKILL.md', brainStormText(list));
  fx.put('.github/skills/behavior-spec/SKILL.md', '# behavior-spec\n');
  fx.put('.github/user-interaction.md', 'ui\n');
  return fx.commit(date, message);
}

const valueLines = (text) => text.split(/\r?\n/).filter((l) => l.startsWith('- '));
const headingLines = (text) => text.split(/\r?\n/).filter((l) => l.startsWith('## '));

test('[R83-05] areas.md lists the brain-storm Area values at the version the writing Conversation ran with', () => {
  const fx = makeFixture({ homeBrainStorm: brainStormText(LIST_HOME_OTHER) });
  try {
    const c1 = sourceCommit(fx, LIST_A, C1_DATE, 'c1');
    fx.put(SESSION, '# Session\n\nStatus: final\n');
    const sessionCommit = fx.commit(SESSION_DATE, 'session');
    const c2 = sourceCommit(fx, LIST_C2, C2_DATE, 'c2');
    // c2 is installed after the writing Conversation started and before its write, so only the start picks c1.
    fx.sealHome([install(c1, C1_INSTALL), install(c2, at(WRITER_START, 2))]);
    writerConv(fx, 'brain-storm', SESSION);
    readerConv(fx, 'behavior-spec', SESSION);

    const res = fx.reviewInput('behavior-spec');
    assert.equal(res.status, 0, res.stdout);
    assert.deepEqual(fx.meta().handoffs, [{ writingSkill: 'brain-storm', artifact: SESSION, commit: sessionCommit }]);
    const areas = fx.areas();
    assert.equal(areas.replace(/\r\n/g, '\n').trimEnd(), [`## ${SESSION}`, '', ...LIST_A_VALUES].join('\n'));
    for (const line of LIST_C2_VALUES) assert.ok(!valueLines(areas).includes(line), `c2 item ${line} listed`);
  } finally {
    fx.cleanup();
  }
});

test('[R83-06] each list line is split on commas and "and", lowercased, without the final period', () => {
  const list = ['2. User context and constraints.', '4. Minimum v1, must-haves, non-goals, product-changing choices.'];
  const fx = makeFixture({ homeBrainStorm: brainStormText(list) });
  try {
    fx.sealHome();
    sessionHandoff(fx);

    const res = fx.reviewInput('behavior-spec');
    assert.equal(res.status, 0, res.stdout);
    const areas = fx.areas();
    assert.deepEqual(headingLines(areas), [`## ${SESSION}`]);
    assert.deepEqual(valueLines(areas).sort(), [
      '- 4: minimum v1',
      '- 4: must-haves',
      '- 4: non-goals',
      '- 4: product-changing choices',
      '- 2: user context',
      '- 2: constraints',
    ].sort());
  } finally {
    fx.cleanup();
  }
});

test('[R83-07] with no install record at the writing start, areas.md uses the Home Repo brain-storm skill', () => {
  const fx = makeFixture({ homeBrainStorm: brainStormText(LIST_A) });
  try {
    fx.put(SESSION, '# Session\n\nStatus: final\n');
    fx.commit(SESSION_DATE, 'session');
    const c2 = sourceCommit(fx, LIST_C2, C2_DATE, 'c2');
    // The only install is later than the writing start and earlier than the using start.
    fx.sealHome([install(c2, at(C2_DATE, 60))]);
    writerConv(fx, 'brain-storm', SESSION);
    readerConv(fx, 'behavior-spec', SESSION);

    const res = fx.reviewInput('behavior-spec');
    assert.equal(res.status, 0, res.stdout);
    const areas = fx.areas();
    assert.deepEqual(headingLines(areas), [`## ${SESSION}`]);
    // LIST_A_VALUES holds `- 5: inputs` and no c2 item.
    assert.deepEqual(valueLines(areas), LIST_A_VALUES);
  } finally {
    fx.cleanup();
  }
});

test('[R83-08] an incubate Conversation has no Handoffs and its input folder has no areas.md', () => {
  const fx = makeFixture({ homeBrainStorm: brainStormText(LIST_A) });
  try {
    const rel = '.workflow/incubations/idea.md';
    fx.put(rel, '# Idea\n\nStatus: graduated\n');
    fx.commit(SESSION_DATE, 'idea');
    fx.sealHome();
    writerConv(fx, 'incubate', rel);
    readerConv(fx, 'incubate', rel);

    const res = fx.reviewInput('incubate');
    assert.equal(res.status, 0, res.stdout);
    assert.deepEqual(fx.meta().handoffs, []);
    assert.equal(existsSync(join(fx.outDir, 'areas.md')), false);
  } finally {
    fx.cleanup();
  }
});
