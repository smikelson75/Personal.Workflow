import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-29T12:00:00Z';
const START = '2026-11-26T10:00:00Z';
const WHY_CORRECTION = 'The Developer corrected the assistant during this work.';

function git(cwd, ...args) {
  const res = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout;
}

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

// ISO time `minutes` after `startIso`
function at(startIso, minutes) {
  return new Date(Date.parse(startIso) + minutes * 60000).toISOString();
}

function makeFixture() {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p14s07-')));
  const home = join(root, 'home');
  const proj = join(root, 'proj');
  const copilot = join(root, 'copilot');
  const claude = join(root, 'claude');
  for (const dir of [home, proj]) {
    mkdirSync(dir, { recursive: true });
    git(dir, 'init', '-b', 'main');
    git(dir, 'config', 'core.autocrlf', 'false');
  }
  for (const skill of ['brain-storm', 'conventional-commit', 'incubate', 'pull-work']) {
    put(join(home, '.claude', 'skills', skill, 'SKILL.md'), `# ${skill}\n`);
  }
  put(join(home, '.workflow-core', 'user-interaction.md'), '# User interaction\n\nAsk one question at a time.\n');
  const record = { format: 2, deep: {}, handoffs: [], observations: [], causes: [], installs: [], nextObservation: 1, nextCause: 1 };
  put(join(home, 'skill-review', 'review-record.json'), JSON.stringify(record, null, 2) + '\n');
  put(join(proj, 'README.md'), 'proj\n');
  for (const dir of [home, proj]) {
    git(dir, 'add', '-A');
    git(dir, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-m', 'init');
  }
  mkdirSync(join(copilot, 'session-state'), { recursive: true });
  mkdirSync(join(claude, 'projects', 'p'), { recursive: true });
  const outDir = join(root, 'out', 'input');
  const poolFile = join(root, 'out', 'pool.json');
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
    copilotLog(id, start, rows) {
      const all = [[0, 'session.start', { sessionId: id, context: { cwd: proj } }], ...rows];
      const text = all
        .map(([min, type, data], i) => JSON.stringify({ type, data, id: `e${i + 1}`, timestamp: at(start, min), parentId: null }))
        .join('\n');
      put(join(copilot, 'session-state', id, 'events.jsonl'), `${text}\n`);
    },
    claudeLog(id, start, rows) {
      const text = rows
        .map(([min, rec]) => JSON.stringify({ cwd: proj, sessionId: id, timestamp: at(start, min), ...rec }))
        .join('\n');
      put(join(claude, 'projects', 'p', `${id}.jsonl`), `${text}\n`);
    },
    transcript(harness, id) {
      const res = spawnSync(process.execPath, [CLI, 'review-input', 'incubate', harness, id, '--out', outDir], { cwd: proj, encoding: 'utf8', env });
      assert.equal(res.status, 0, `${res.stdout}${res.stderr}`);
      return readFileSync(join(outDir, 'transcript.md'), 'utf8').split(/\r?\n/);
    },
    pool() {
      const res = spawnSync(process.execPath, [CLI, 'pool', 'incubate', '--out', poolFile], { cwd: proj, encoding: 'utf8', env });
      assert.equal(res.status, 0, `${res.stdout}${res.stderr}`);
      return (res.stdout ?? '').split(/\r?\n/).filter((l) => l !== '');
    },
    cleanup() {
      rmSync(root, { recursive: true, force: true });
    },
  };
}

const ID = 'f1000001-0000-4000-8000-000000000001';

// A Copilot incubate Conversation with extra rows between the skill start and the end.
function copilotConv(fx, rows, { request = 'explore an idea' } = {}) {
  fx.copilotLog(ID, START, [
    [0, 'user.message', { content: request }],
    [0, 'skill.invoked', { name: 'incubate' }],
    ...rows,
    [6, 'assistant.message', { content: 'done' }],
  ]);
}

const formRow = (content, extra = {}) => [2, 'human_response.recorded', { toolCallId: 'call_1', response: { content }, ...extra }];

// A Claude Code incubate Conversation with extra records.
function claudeConv(fx, recs) {
  fx.claudeLog(ID, START, [
    [0, { type: 'user', message: { role: 'user', content: '<command-name>/incubate</command-name>\n<command-args>explore an idea</command-args>' } }],
    [1, { type: 'assistant', message: { id: 'msg_a', role: 'assistant', content: [{ type: 'text', text: 'asking' }], usage: { input_tokens: 1, output_tokens: 1 } } }],
    ...recs,
    [6, { type: 'assistant', message: { id: 'msg_z', role: 'assistant', content: [{ type: 'text', text: 'done' }], usage: { input_tokens: 1, output_tokens: 1 } } }],
  ]);
}

function askRecord(minutes, questions, answers, annotations, resultText = 'User has answered your questions.') {
  const toolUseResult = { questions, answers };
  if (annotations) toolUseResult.annotations = annotations;
  return [minutes, {
    type: 'user',
    message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_ask', content: resultText }] },
    toolUseResult,
  }];
}

const formLines = (lines) => lines.filter((l) => l.includes('Developer form answer'));
const toolResultLines = (lines) => lines.filter((l) => /^\[\d+\] \S+ tool-result:/.test(l));
const whyLines = (lines) => lines.filter((l) => /^\s+Why: /.test(l));

test('[R110-01] a Copilot CLI form answer is a Developer form answer line and sets the correction Why', () => {
  const fx = makeFixture();
  try {
    copilotConv(fx, [formRow('No, keep the old plan')]);
    const lines = fx.transcript('copilot', ID);
    const hit = formLines(lines);
    assert.equal(hit.length, 1, lines.join('\n'));
    assert.match(hit[0], /^\[\d+\] \d{2}:\d{2}:\d{2} Developer form answer: No, keep the old plan$/, hit[0]);
    const pool = fx.pool();
    assert.deepEqual(whyLines(pool).map((l) => l.trim()), [`Why: ${WHY_CORRECTION}`], pool.join('\n'));
  } finally {
    fx.cleanup();
  }
});

test('[R110-02] a Claude Code AskUserQuestion answer shows its header once, no tool-result line, and sets the correction Why', () => {
  const fx = makeFixture();
  try {
    const q = 'Which plan should we follow?';
    claudeConv(fx, [
      askRecord(2, [{ question: q, header: 'Plan', options: [] }], { [q]: 'No, keep the old plan' }, null,
        `User has answered your questions: "${q}"="No, keep the old plan".`),
    ]);
    const lines = fx.transcript('claude', ID);
    const hit = formLines(lines);
    assert.equal(hit.length, 1, lines.join('\n'));
    assert.match(hit[0], /^\[\d+\] \d{2}:\d{2}:\d{2} Developer form answer \(Plan\): No, keep the old plan$/, hit[0]);
    assert.deepEqual(toolResultLines(lines), [], lines.join('\n'));
    const pool = fx.pool();
    assert.deepEqual(whyLines(pool).map((l) => l.trim()), [`Why: ${WHY_CORRECTION}`], pool.join('\n'));
  } finally {
    fx.cleanup();
  }
});

test('[R110-03] one AskUserQuestion with 2 questions gives 2 form-answer lines in question order with the same time', () => {
  const fx = makeFixture();
  try {
    const q1 = 'Which model?';
    const q2 = 'Proceed?';
    claudeConv(fx, [
      askRecord(2, [{ question: q1, header: 'Model', options: [] }, { question: q2, header: 'Go', options: [] }], { [q1]: 'Opus', [q2]: 'Yes' }),
    ]);
    const lines = fx.transcript('claude', ID);
    const hit = formLines(lines);
    assert.equal(hit.length, 2, lines.join('\n'));
    assert.match(hit[0], /^\[\d+\] (\d{2}:\d{2}:\d{2}) Developer form answer \(Model\): Opus$/, hit[0]);
    assert.match(hit[1], /^\[\d+\] (\d{2}:\d{2}:\d{2}) Developer form answer \(Go\): Yes$/, hit[1]);
    assert.equal(hit[0].split(' ')[1], hit[1].split(' ')[1]);
    assert.ok(lines.indexOf(hit[0]) < lines.indexOf(hit[1]));
  } finally {
    fx.cleanup();
  }
});

test('[R110-04] a Copilot CLI structured answer shows as compact JSON and sets no correction signal', () => {
  const fx = makeFixture();
  try {
    copilotConv(fx, [formRow({ decision: 'approve' })]);
    const lines = fx.transcript('copilot', ID);
    const hit = formLines(lines);
    assert.equal(hit.length, 1, lines.join('\n'));
    assert.match(hit[0], /^\[\d+\] \d{2}:\d{2}:\d{2} Developer form answer: \{"decision":"approve"\}$/, hit[0]);
    const pool = fx.pool();
    assert.deepEqual(whyLines(pool).filter((l) => l.includes(WHY_CORRECTION)), [], pool.join('\n'));
  } finally {
    fx.cleanup();
  }
});

test('[R110-05] a form answer before the first typed message is not the opening request', () => {
  const fx = makeFixture();
  try {
    fx.copilotLog(ID, START, [
      [0, 'skill.invoked', { name: 'incubate' }],
      formRow('Yes, go on'),
      [3, 'user.message', { content: 'Add the timer' }],
      [6, 'assistant.message', { content: 'done' }],
    ]);
    const pool = fx.pool();
    const entry = pool.find((l) => /^1\. /.test(l));
    assert.ok(entry, pool.join('\n'));
    assert.ok(entry.includes('"Add the timer"'), entry);
    assert.ok(!entry.includes('Yes, go on'), entry);
  } finally {
    fx.cleanup();
  }
});

test('[R110-06] a declined Copilot CLI form gives no form-answer line and its ask_user tool result shows', () => {
  const fx = makeFixture();
  try {
    copilotConv(fx, [
      [2, 'human_response.recorded', { toolCallId: 'call_1', response: { action: 'decline' } }],
      [2, 'tool.execution_complete', { toolCallId: 'call_1', success: true, result: { content: 'The Developer declined to answer' } }],
    ]);
    const lines = fx.transcript('copilot', ID);
    assert.deepEqual(formLines(lines), [], lines.join('\n'));
    const results = toolResultLines(lines);
    assert.equal(results.length, 1, lines.join('\n'));
    assert.ok(results[0].endsWith('tool-result: The Developer declined to answer'), results[0]);
  } finally {
    fx.cleanup();
  }
});

test('[R110-07] a Claude Code answer with a note ends with the note and sets the correction signal', () => {
  const fx = makeFixture();
  try {
    const q = 'Which file?';
    claudeConv(fx, [
      askRecord(2, [{ question: q, header: 'File', options: [] }], { [q]: 'B' }, { [q]: { notes: 'No, wrong file' } }),
    ]);
    const lines = fx.transcript('claude', ID);
    const hit = formLines(lines);
    assert.equal(hit.length, 1, lines.join('\n'));
    assert.ok(hit[0].endsWith('Developer form answer (File): B (note: No, wrong file)'), hit[0]);
    const pool = fx.pool();
    assert.deepEqual(whyLines(pool).map((l) => l.trim()), [`Why: ${WHY_CORRECTION}`], pool.join('\n'));
  } finally {
    fx.cleanup();
  }
});

test('[R110-08] a structured answer whose key reads as a correction sets no correction signal', () => {
  const fx = makeFixture();
  try {
    copilotConv(fx, [formRow({ no: 'approve' })]);
    const lines = fx.transcript('copilot', ID);
    const hit = formLines(lines);
    assert.equal(hit.length, 1, lines.join('\n'));
    assert.ok(hit[0].endsWith('Developer form answer: {"no":"approve"}'), hit[0]);
    const pool = fx.pool();
    assert.deepEqual(whyLines(pool).filter((l) => l.includes(WHY_CORRECTION)), [], pool.join('\n'));
  } finally {
    fx.cleanup();
  }
});

test('[R110-09] a Copilot CLI ask_user tool result repeating an answered form gives no tool-result line', () => {
  const fx = makeFixture();
  try {
    copilotConv(fx, [
      formRow('Use the small layout'),
      [2, 'tool.execution_complete', { toolCallId: 'call_1', success: true, result: { content: 'User responded: Use the small layout' } }],
    ]);
    const lines = fx.transcript('copilot', ID);
    assert.equal(formLines(lines).length, 1, lines.join('\n'));
    assert.deepEqual(toolResultLines(lines), [], lines.join('\n'));
  } finally {
    fx.cleanup();
  }
});

test('[R110-10] a quote of a form answer at its time is found by lock', () => {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p14s07-lock-')));
  try {
    const dir = join(root, 'input');
    const log = join(root, 'log', 'events.jsonl');
    const rows = [
      { type: 'session.start', data: { sessionId: 'conv-1' }, id: 'e1', timestamp: '2026-11-29T09:14:00Z', parentId: null },
      { type: 'assistant.message', data: { content: 'Which plan do you want' }, id: 'e2', timestamp: '2026-11-29T09:14:01Z', parentId: null },
      { type: 'human_response.recorded', data: { toolCallId: 'call_1', response: { content: 'No, keep the old plan' } }, id: 'e3', timestamp: '2026-11-29T09:14:03Z', parentId: null },
      { type: 'assistant.message', data: { content: 'I will rewrite the file now' }, id: 'e4', timestamp: '2026-11-29T09:20:00Z', parentId: null },
    ];
    put(log, rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
    const meta = {
      skill: 'incubate',
      harness: 'Copilot CLI',
      conversation: 'conv-1',
      projectRoot: join(root, 'Sched'),
      start: '2026-11-29T09:14:00Z',
      skillVersion: 'c1c1c1c',
      logFiles: [log],
      handoffs: [],
    };
    put(join(dir, 'meta.json'), JSON.stringify(meta, null, 2) + '\n');
    put(join(dir, 'transcript.md'), '# Conversation\n');
    put(join(dir, 'skill.md'), '# incubate\n');
    put(join(dir, 'user-interaction.md'), '');
    put(join(dir, 'impact-rules.md'), '- Critical: x\n');
    const report = {
      wentWrong: [{
        behavior: 'The skill rewrote the file.',
        outcomes: [{ impact: 'High', outcome: 'The Developer redid the work.', reason: 'The plan was lost.' }],
        quotes: [{ time: '09:14:03', text: 'keep the old plan' }],
        rule: { file: 'SKILL.md', rule: 'Keep the plan.' },
        extraSpend: null,
        causes: [{ part: 'Skill', step: 'Step 3', sentence: 'The step does not say to keep the plan.' }],
        area: [],
        kind: 'token cost',
        change: 'Ask before rewriting.',
      }],
      wentWell: [],
      notChecked: [],
      verdict: 'One problem found.',
    };
    put(join(dir, 'report.json'), JSON.stringify(report, null, 2) + '\n');
    const env = { ...process.env, TZ: 'UTC' };
    delete env.WORKFLOW_HOME;
    const res = spawnSync(process.execPath, [CLI, 'lock', dir], { cwd: root, env, encoding: 'utf8' });
    const out = res.stdout ?? '';
    assert.ok(out.split(/\r?\n/).some((l) => l.startsWith('skill-review: report locked:')), `${out}${res.stderr}`);
    const locked = JSON.parse(readFileSync(join(dir, 'locked-report.json'), 'utf8'));
    assert.deepEqual(locked.notices.filter((n) => n.includes('quote-not-found')), [], JSON.stringify(locked.notices));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
