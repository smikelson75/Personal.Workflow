import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-29T12:00:00Z';
const WRITER_START = '2026-11-10T09:00:00Z';
const V1_DATE = '2026-11-12T09:00:00Z';
const CONV_START = '2026-11-20T10:00:00Z';
const READER_ID = 'a1000001-0000-4000-8000-000000000001';
const WRITER_ID = 'b2000002-0000-4000-8000-000000000002';
const SESSION = '.workflow/sessions/context-2026-12-01-0907.md';
const PLAN = '.workflow/plans/alpha/plan.md';
const PHASE = '.workflow/plans/alpha/phase-01.md';

function git(cwd, ...args) {
  const res = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout;
}

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

// ISO time `seconds` after `startIso`
function at(startIso, seconds) {
  return new Date(Date.parse(startIso) + seconds * 1000).toISOString();
}

function allFiles(dir) {
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...allFiles(p));
    else out.push(p);
  }
  return out;
}

function makeFixture() {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p15s04-')));
  const home = join(root, 'home');
  const proj = join(root, 'proj');
  const copilot = join(root, 'copilot');
  const claude = join(root, 'claude');
  for (const dir of [home, proj]) {
    mkdirSync(dir, { recursive: true });
    git(dir, 'init', '-b', 'main');
    git(dir, 'config', 'core.autocrlf', 'false');
  }
  for (const skill of ['brain-storm', 'behavior-spec', 'work-planner', 'pull-work']) {
    put(join(home, '.claude', 'skills', skill, 'SKILL.md'), `# ${skill}\n`);
  }
  put(join(home, '.workflow-core', 'user-interaction.md'), '# User interaction\n\nAsk one question at a time.\n');
  put(join(proj, 'README.md'), 'proj\n');
  for (const dir of [home, proj]) {
    git(dir, 'add', '-A');
    git(dir, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-m', 'init');
  }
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
  return {
    root, home, proj, outDir,
    abs: (rel) => join(proj, ...rel.split('/')),
    commit(date, message) {
      git(proj, 'add', '-A');
      const res = spawnSync(
        'git',
        ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-m', message],
        { cwd: proj, encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } },
      );
      assert.equal(res.status, 0, `commit failed: ${res.stderr}${res.stdout}`);
    },
    // rows: [seconds after start, type, data]; session.start is line 1
    copilotLog(id, start, rows) {
      const all = [[0, 'session.start', { sessionId: id, context: { cwd: proj } }], ...rows];
      const text = all
        .map(([sec, type, data], i) => JSON.stringify({ type, data, id: `e${i + 1}`, timestamp: at(start, sec), parentId: null }))
        .join('\n');
      put(join(copilot, 'session-state', id, 'events.jsonl'), `${text}\n`);
    },
    // rows: [seconds after start, record fields]; cwd and sessionId are added
    claudeLog(id, start, rows) {
      const text = rows
        .map(([sec, rec]) => JSON.stringify({ cwd: proj, sessionId: id, timestamp: at(start, sec), ...rec }))
        .join('\n');
      put(join(claude, 'projects', 'p', `${id}.jsonl`), `${text}\n`);
    },
    reviewInput(skill, harness) {
      const res = spawnSync(process.execPath, [CLI, 'review-input', skill, harness, READER_ID, '--out', outDir], {
        cwd: proj, encoding: 'utf8', env,
      });
      return { status: res.status, stdout: res.stdout ?? '', stderr: res.stderr ?? '' };
    },
    // every file of the input folder as {rel, text}
    inputFiles() {
      return allFiles(outDir).map((p) => ({ rel: p.slice(outDir.length + 1).replace(/\\/g, '/'), text: readFileSync(p, 'utf8') }));
    },
    cleanup() {
      rmSync(root, { recursive: true, force: true });
    },
  };
}

const skillCmd = (name) => ({ type: 'user', message: { role: 'user', content: `<command-name>/${name}</command-name>` } });
const toolUse = (name, path, n) => ({
  type: 'assistant',
  message: { id: `msg_${n}`, role: 'assistant', content: [{ type: 'tool_use', id: `toolu_${n}`, name, input: { file_path: path } }] },
});
const COMPACT = { type: 'system', subtype: 'compact_boundary' };
const doneRec = (id) => ({ type: 'assistant', message: { id, role: 'assistant', content: [{ type: 'text', text: 'done' }] } });

// A Claude Code Conversation of `skill` that writes each of `paths`.
function claudeWriter(fx, skill, paths) {
  fx.claudeLog(WRITER_ID, WRITER_START, [
    [0, skillCmd(skill)],
    ...paths.map((p, i) => [120 + i * 60, toolUse('Write', fx.abs(p), `w${i}`)]),
    [600, doneRec('msg_wend')],
  ]);
}

// Reader steps: 'read' is one Read of `path`, 'compact' a compact_boundary, 'cmd:<skill>' a new use.
function claudeReader(fx, skill, steps, path = fx.abs(SESSION)) {
  const rows = [[0, skillCmd(skill)]];
  let sec = 30;
  steps.forEach((s, i) => {
    sec += 30;
    if (s === 'read') rows.push([sec, toolUse('Read', typeof path === 'function' ? path(i) : path, `r${i}`)]);
    else if (s === 'compact') rows.push([sec, COMPACT]);
    else if (s.startsWith('cmd:')) rows.push([sec, skillCmd(s.slice(4))]);
    else assert.fail(`unknown step ${s}`);
  });
  rows.push([600, doneRec('msg_rend')]);
  fx.claudeLog(READER_ID, CONV_START, rows);
}

// The Session written by an earlier brain-storm Conversation and committed with Status: final.
function sessionFixture() {
  const fx = makeFixture();
  put(fx.abs(SESSION), '# Session\n\nStatus: final\n\nVERSION-ONE text\n');
  fx.commit(V1_DATE, 'session v1');
  return fx;
}

function revise(fx, date, n) {
  put(fx.abs(SESSION), `# Session\n\nStatus: final\n\nVERSION-${n} text\n`);
  fx.commit(date, `session v${n}`);
}

const lineFor = (artifact, n, r) =>
  `Handoff re-read: ${artifact} was read ${n} times with no compaction between. Revisions after it was written: ${r}.`;

function noHint(fx) {
  const files = fx.inputFiles();
  assert.ok(files.some((f) => f.rel === 'meta.json'), 'input folder written');
  assert.equal(files.some((f) => f.rel === 'handoff-rereads.md'), false, 'no handoff-rereads.md');
  for (const f of files) {
    assert.ok(!f.text.includes('Handoff re-read:'), `${f.rel} holds a re-read line`);
    assert.ok(!f.text.includes('Revisions after it was written'), `${f.rel} holds a revisions text`);
  }
}

function hintText(fx) {
  const hit = fx.inputFiles().find((f) => f.rel === 'handoff-rereads.md');
  assert.ok(hit, `handoff-rereads.md written; files: ${fx.inputFiles().map((f) => f.rel).join(', ')}`);
  return hit.text;
}

test('[R112-09] 4 reads split 2 and 2 by a compact_boundary give no handoff-rereads.md', () => {
  const fx = sessionFixture();
  try {
    claudeWriter(fx, 'brain-storm', [SESSION]);
    claudeReader(fx, 'behavior-spec', ['read', 'read', 'compact', 'read', 'read']);
    const res = fx.reviewInput('behavior-spec', 'claude');
    assert.equal(res.status, 0, `${res.stdout}${res.stderr}`);
    noHint(fx);
  } finally {
    fx.cleanup();
  }
});

test('[R112-10] 2 reads, a compact_boundary, then 3 reads give one line with 3 times and 0 revisions', () => {
  const fx = sessionFixture();
  try {
    claudeWriter(fx, 'brain-storm', [SESSION]);
    claudeReader(fx, 'behavior-spec', ['read', 'read', 'compact', 'read', 'read', 'read']);
    const res = fx.reviewInput('behavior-spec', 'claude');
    assert.equal(res.status, 0, `${res.stdout}${res.stderr}`);
    assert.equal(hintText(fx), `${lineFor(SESSION, 3, 0)}\n`);
  } finally {
    fx.cleanup();
  }
});

test('[R112-11] 5 reads in one use with no compaction give a line with 5 times and 0 revisions', () => {
  const fx = sessionFixture();
  try {
    claudeWriter(fx, 'brain-storm', [SESSION]);
    claudeReader(fx, 'behavior-spec', ['read', 'read', 'read', 'read', 'read']);
    const res = fx.reviewInput('behavior-spec', 'claude');
    assert.equal(res.status, 0, `${res.stdout}${res.stderr}`);
    assert.equal(hintText(fx), `${lineFor(SESSION, 5, 0)}\n`);
  } finally {
    fx.cleanup();
  }
});

test('[R112-12] 2 revisions before the use ended and 1 after it give 3 times and 2 revisions', () => {
  const fx = sessionFixture();
  try {
    revise(fx, '2026-11-20T10:03:00Z', 2);
    revise(fx, '2026-11-20T10:06:00Z', 3);
    revise(fx, '2026-11-21T09:00:00Z', 4);
    claudeWriter(fx, 'brain-storm', [SESSION]);
    claudeReader(fx, 'behavior-spec', ['read', 'read', 'read']);
    const res = fx.reviewInput('behavior-spec', 'claude');
    assert.equal(res.status, 0, `${res.stdout}${res.stderr}`);
    assert.equal(hintText(fx), `${lineFor(SESSION, 3, 2)}\n`);
  } finally {
    fx.cleanup();
  }
});

test('[R112-13] 2 revisions and only 2 reads give neither a re-read line nor a revisions text', () => {
  const fx = sessionFixture();
  try {
    revise(fx, '2026-11-14T09:00:00Z', 2);
    revise(fx, '2026-11-16T09:00:00Z', 3);
    claudeWriter(fx, 'brain-storm', [SESSION]);
    claudeReader(fx, 'behavior-spec', ['read', 'read']);
    const res = fx.reviewInput('behavior-spec', 'claude');
    assert.equal(res.status, 0, `${res.stdout}${res.stderr}`);
    noHint(fx);
  } finally {
    fx.cleanup();
  }
});

test('[R112-14] 2 reads in each of two behavior-spec uses of one Conversation give no handoff-rereads.md', () => {
  const fx = sessionFixture();
  try {
    claudeWriter(fx, 'brain-storm', [SESSION]);
    claudeReader(fx, 'behavior-spec', ['read', 'read', 'cmd:behavior-spec', 'read', 'read']);
    const res = fx.reviewInput('behavior-spec', 'claude');
    assert.equal(res.status, 0, `${res.stdout}${res.stderr}`);
    noHint(fx);
  } finally {
    fx.cleanup();
  }
});

function copilotWriter(fx) {
  fx.copilotLog(WRITER_ID, WRITER_START, [
    [1, 'skill.invoked', { name: 'brain-storm' }],
    [120, 'tool.execution_start', { toolName: 'create', arguments: { path: fx.abs(SESSION) } }],
    [600, 'assistant.message', { content: 'done' }],
  ]);
}

function copilotReader(fx, steps) {
  const rows = [
    [0, 'user.message', { content: 'go' }],
    [1, 'skill.invoked', { name: 'behavior-spec' }],
  ];
  let sec = 30;
  for (const s of steps) {
    sec += 30;
    if (s === 'read') rows.push([sec, 'tool.execution_start', { toolName: 'view', arguments: { path: fx.abs(SESSION) } }]);
    else rows.push([sec, s, {}]);
  }
  rows.push([600, 'assistant.message', { content: 'done' }]);
  fx.copilotLog(READER_ID, CONV_START, rows);
}

test('[R112-15] a Copilot CLI compaction_start with no complete leaves 3 reads counted as 3 times', () => {
  const fx = sessionFixture();
  try {
    copilotWriter(fx);
    copilotReader(fx, ['session.compaction_start', 'read', 'read', 'read']);
    const res = fx.reviewInput('behavior-spec', 'copilot');
    assert.equal(res.status, 0, `${res.stdout}${res.stderr}`);
    const text = hintText(fx);
    assert.equal(text, `${lineFor(SESSION, 3, 0)}\n`);
    assert.match(text, /3 times/);
  } finally {
    fx.cleanup();
  }
});

test('[R112-16] a Copilot CLI compaction_complete between 2 reads and 2 reads gives no handoff-rereads.md', () => {
  const fx = sessionFixture();
  try {
    copilotWriter(fx);
    copilotReader(fx, ['read', 'read', 'session.compaction_complete', 'read', 'read']);
    const res = fx.reviewInput('behavior-spec', 'copilot');
    assert.equal(res.status, 0, `${res.stdout}${res.stderr}`);
    noHint(fx);
  } finally {
    fx.cleanup();
  }
});

test('[R112-17] a plan folder Handoff read 3 times in one use is named by its folder with 3 times', () => {
  const fx = makeFixture();
  try {
    put(fx.abs(PLAN), '# Plan Alpha\n\nPLAN-BODY\n');
    put(fx.abs(PHASE), '# Phase 1\n\nPHASE-BODY\n');
    fx.commit(V1_DATE, 'plan');
    claudeWriter(fx, 'work-planner', [PLAN, PHASE]);
    const paths = [fx.abs(PLAN), fx.abs(PHASE), fx.abs(PLAN)];
    claudeReader(fx, 'pull-work', ['read', 'read', 'read'], (i) => paths[i]);
    const res = fx.reviewInput('pull-work', 'claude');
    assert.equal(res.status, 0, `${res.stdout}${res.stderr}`);
    const text = hintText(fx);
    assert.equal(text, `${lineFor('.workflow/plans/alpha/', 3, 0)}\n`);
    assert.match(text, /\.workflow\/plans\/alpha\/ was read 3 times/);
  } finally {
    fx.cleanup();
  }
});

test('[R112-18] the reviewer agent names handoff-rereads.md and restated or re-verified', () => {
  const text = readFileSync(join(repoRoot, '.github', 'agents', 'skill-reviewer.agent.md'), 'utf8');
  assert.ok(text.includes('handoff-rereads.md'), 'names handoff-rereads.md');
  assert.ok(text.includes('restated or re-verified'), 'names restated or re-verified');
});
