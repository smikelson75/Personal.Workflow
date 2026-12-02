import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-29T12:00:00Z';
const START = '2026-11-26T10:00:00Z';

function git(cwd, ...args) {
  const res = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
}

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const at = (startIso, minutes) => new Date(Date.parse(startIso) + minutes * 60000).toISOString();

function makeFixture() {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p13s03-')));
  const home = join(root, 'home');
  const proj = join(root, 'proj');
  const copilot = join(root, 'copilot');
  const claude = join(root, 'claude');
  for (const dir of [home, proj]) {
    mkdirSync(dir, { recursive: true });
    git(dir, 'init', '-b', 'main');
    git(dir, 'config', 'core.autocrlf', 'false');
  }
  put(join(home, '.claude', 'skills', 'incubate', 'SKILL.md'), '# incubate\n');
  put(join(home, '.workflow-core', 'user-interaction.md'), '# User interaction\n\nAsk one question at a time.\n');
  put(join(home, 'skill-review', 'review-record.json'), JSON.stringify({ format: 2, deep: {}, handoffs: [], observations: [], causes: [], installs: [], nextObservation: 1, nextCause: 1 }, null, 2) + '\n');
  put(join(proj, 'README.md'), 'proj\n');
  for (const dir of [home, proj]) {
    git(dir, 'add', '-A');
    git(dir, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-m', 'init');
  }
  mkdirSync(join(copilot, 'session-state'), { recursive: true });
  mkdirSync(join(claude, 'projects', 'p'), { recursive: true });
  const outDir = join(root, 'out', 'input');
  const env = { ...process.env, WORKFLOW_HOME: home, SKILL_REVIEW_NOW: NOW, SKILL_REVIEW_COPILOT_HOME: copilot, SKILL_REVIEW_CLAUDE_HOME: claude, TZ: 'UTC' };
  return {
    root, home, proj, outDir, env,
    copilotLog(id, rows) {
      const all = [[0, 'session.start', { sessionId: id, context: { cwd: proj } }], ...rows];
      const text = all
        .map(([min, type, data, extra = {}], i) => JSON.stringify({ type, data, id: `e${i + 1}`, timestamp: at(START, min), parentId: null, ...extra }))
        .join('\n');
      put(join(copilot, 'session-state', id, 'events.jsonl'), `${text}\n`);
    },
    claudeLog(id, rows) {
      const text = rows.map(([min, rec]) => JSON.stringify({ cwd: proj, sessionId: id, timestamp: at(START, min), ...rec })).join('\n');
      put(join(claude, 'projects', 'p', `${id}.jsonl`), `${text}\n`);
    },
    reviewInput(harness, id) {
      const res = spawnSync(process.execPath, [CLI, 'review-input', 'incubate', harness, id, '--out', outDir], { cwd: proj, encoding: 'utf8', env });
      assert.equal(res.status, 0, `${res.stdout}\n${res.stderr}`);
      return res;
    },
    transcript: () => readFileSync(join(outDir, 'transcript.md'), 'utf8'),
    allFiles() {
      const out = [];
      const walk = (d) => {
        for (const n of readdirSync(d)) {
          const p = join(d, n);
          if (statSync(p).isDirectory()) walk(p);
          else out.push([p.slice(outDir.length + 1).replaceAll('\\', '/'), readFileSync(p, 'utf8')]);
        }
      };
      walk(outDir);
      return out;
    },
    cleanup() {
      rmSync(root, { recursive: true, force: true });
    },
  };
}

const userRec = (content) => ({ type: 'user', message: { role: 'user', content } });
const CMD = '<command-name>/incubate</command-name>\n<command-args>explore an idea</command-args>';
const asst = (id, model, effort, text) => ({
  type: 'assistant',
  effort,
  message: {
    id, role: 'assistant', model, content: [{ type: 'text', text }],
    usage: { input_tokens: 10, cache_read_input_tokens: 20, cache_creation_input_tokens: 5, output_tokens: 7 },
  },
});

test('[R105-01] Claude Code replies on two models leave no model or effort in the reviewer input', () => {
  const fx = makeFixture();
  try {
    const id = '10500000-0000-4000-8000-000000000001';
    fx.claudeLog(id, [
      [0, userRec(CMD)],
      [1, asst('msg_a', 'claude-sonnet-5-5', 'medium', 'first reply')],
      [2, asst('msg_b', 'claude-opus-5-5', 'high', 'second reply')],
    ]);
    fx.reviewInput('claude', id);
    const t = fx.transcript();
    assert.ok(t.includes('first reply') && t.includes('second reply'), t);
    for (const bad of ['sonnet-5', 'opus-5', 'effort']) assert.ok(!t.includes(bad), `transcript holds ${bad}: ${t}`);
    for (const [name, text] of fx.allFiles()) {
      assert.ok(!text.includes('sonnet-5'), `${name} holds sonnet-5`);
      assert.ok(!text.includes('opus-5'), `${name} holds opus-5`);
    }
    const usage = t.split(/\r?\n/).filter((l) => l.includes('usage:'));
    assert.equal(usage.length, 2, t);
    for (const l of usage) assert.match(l, /^\[\d+\] \d{2}:\d{2}:\d{2} usage: input 10, cache read 20, cache write 5, output 7$/, l);
  } finally {
    fx.cleanup();
  }
});

test('[R105-02] a Copilot CLI model change and its model leave no trace in transcript.md', () => {
  const fx = makeFixture();
  try {
    const id = '10500000-0000-4000-8000-000000000002';
    fx.copilotLog(id, [
      [0, 'user.message', { content: 'explore an idea' }],
      [0, 'skill.invoked', { name: 'incubate', content: '# incubate\n\nSkill body.' }],
      [1, 'session.model_change', { newModel: 'claude-opus-5.5', reasoningEffort: 'high', source: 'model_command' }],
      [2, 'assistant.message', { content: 'a reply', model: 'claude-opus-5.5' }],
      [2, 'session.usage_record', { usage: { model: 'claude-opus-5.5', inputTokens: 10, cacheReadTokens: 20, cacheWriteTokens: 5, outputTokens: 7, copilotUsage: { totalNanoAiu: 1500000000 } } }],
    ]);
    fx.reviewInput('copilot', id);
    const t = fx.transcript();
    assert.ok(t.includes('a reply'), t);
    assert.ok(!t.includes('model_change'), `a line for the model change: ${t}`);
    assert.ok(!t.includes('opus-5.5'), t);
    const usage = t.split(/\r?\n/).filter((l) => l.includes('usage:'));
    assert.equal(usage.length, 1, t);
    assert.match(usage[0], /^\[\d+\] \d{2}:\d{2}:\d{2} usage: 1\.50 AIU, input 10, cache read 20, cache write 5, output 7$/, usage[0]);
  } finally {
    fx.cleanup();
  }
});

test('[R105-03] a Developer message that names a model is kept word for word', () => {
  const fx = makeFixture();
  try {
    const id = '10500000-0000-4000-8000-000000000003';
    fx.copilotLog(id, [
      [0, 'user.message', { content: 'explore an idea' }],
      [0, 'skill.invoked', { name: 'incubate', content: '# incubate\n\nSkill body.' }],
      [1, 'user.message', { content: 'use opus for the next part' }],
      [2, 'assistant.message', { content: 'ok' }],
    ]);
    fx.reviewInput('copilot', id);
    assert.ok(fx.transcript().split(/\r?\n/).some((l) => /^\[\d+\] \d{2}:\d{2}:\d{2} user: use opus for the next part$/.test(l)), fx.transcript());
  } finally {
    fx.cleanup();
  }
});

test('[R105-04] a Claude Code /model command and its Set model to output are both dropped', () => {
  const fx = makeFixture();
  try {
    const id = '10500000-0000-4000-8000-000000000004';
    fx.claudeLog(id, [
      [0, userRec(CMD)],
      [1, userRec('<command-name>/model</command-name>\n<command-message>model</command-message>\n<command-args></command-args>')],
      [1, userRec('<local-command-stdout>Set model to `Opus 5.5` and saved as your default for new sessions</local-command-stdout>')],
      [2, { type: 'assistant', message: { id: 'msg_a', role: 'assistant', model: 'claude-opus-5-5', content: [{ type: 'text', text: 'a reply' }] } }],
    ]);
    fx.reviewInput('claude', id);
    const t = fx.transcript();
    assert.ok(!t.split(/\r?\n/).some((l) => l.includes('/model')), `no /model command line: ${t}`);
    assert.ok(t.split(/\r?\n/).some((l) => l.includes('/incubate')), `the /incubate skill command line stays: ${t}`);
    assert.ok(!t.includes('Set model to'), t);
    assert.ok(t.includes('a reply'), t);
  } finally {
    fx.cleanup();
  }
});

test('[R105-05] a Copilot CLI subagent configuration leaves its model out of every input file', () => {
  const fx = makeFixture();
  try {
    const id = '10500000-0000-4000-8000-000000000005';
    fx.copilotLog(id, [
      [0, 'user.message', { content: 'explore an idea' }],
      [0, 'skill.invoked', { name: 'incubate', content: '# incubate\n\nSkill body.' }],
      [1, 'subagent.started', { agentName: 'explorer' }, { agentId: 'sub-1' }],
      [1, 'subagent.configured', { model: 'gemini-4-neon', reasoningEffort: 'high' }, { agentId: 'sub-1' }],
      [2, 'assistant.message', { content: 'sub reply', model: 'gemini-4-neon' }, { agentId: 'sub-1' }],
      [3, 'assistant.message', { content: 'all done' }],
    ]);
    fx.reviewInput('copilot', id);
    assert.ok(fx.transcript().includes('sub reply'), fx.transcript());
    for (const [name, text] of fx.allFiles()) assert.ok(!text.includes('gemini-4-neon'), `${name} holds gemini-4-neon`);
  } finally {
    fx.cleanup();
  }
});

test('[R105-06] recheck-questions.md for a Cause holds no Model Setting', () => {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p13s03r-')));
  try {
    const proj = join(root, 'proj');
    const home = join(root, 'home');
    const dir = join(root, 'input');
    mkdirSync(proj, { recursive: true });
    mkdirSync(dir, { recursive: true });
    const obs = {
      id: 'O01', skill: 'incubate', harness: 'Copilot CLI', conversation: 'old-o01', time: '10:00:00', position: 3, agentLog: null,
      description: 'The assistant skipped a step.',
      outcomes: [{ impact: 'High', outcome: 'The work needed a fix.', reason: 'The Developer had to correct the result.' }],
      impact: 'High', kind: 'rule adherence', missLabel: null, efficiency: null, side: null, handoff: null, askingSkill: null, area: [],
      causes: ['C10'], recordedAt: '2026-11-20T10:30:00.000Z',
    };
    const c10 = {
      id: 'C10', part: 'incubate', step: 'Step 2', description: 'The step does not say to ask first.', state: 'watching', impact: 'High',
      observations: ['O01'], outcome: 'part change', outcomeReason: null, fixType: null, fixReason: null, dismissed: null, answers: [],
      changeCommit: null, trackerCommitAt: null, confidence: null, chances: [], fixes: [], gapArea: null, follows: null,
    };
    put(join(home, 'skill-review', 'review-record.json'), JSON.stringify({
      format: 2, deep: { incubate: { 'Copilot CLI:old-o01': { date: '2026-11-20', path: null } } }, handoffs: [],
      observations: [obs], causes: [c10], installs: [], nextObservation: 2, nextCause: 11,
    }, null, 2) + '\n');
    const rows = [
      ['session.start', { sessionId: 'cop00001-aaaa', context: { cwd: '/p' } }, '2026-11-26T09:00:00Z'],
      ['user.message', { content: 'please keep the old layout' }, '2026-11-26T09:00:30Z'],
      ['session.model_change', { newModel: 'claude-opus-5.5', reasoningEffort: 'high', source: 'model_command' }, '2026-11-26T09:00:40Z'],
      ['assistant.message', { content: 'I will rewrite the file now', model: 'claude-opus-5.5' }, '2026-11-26T09:01:00Z'],
    ];
    const log = join(root, 'events.jsonl');
    writeFileSync(log, `${rows.map(([type, data, timestamp], i) => JSON.stringify({ type, data, id: `e${i + 1}`, timestamp, parentId: null })).join('\n')}\n`);
    writeFileSync(join(dir, 'meta.json'), `${JSON.stringify({
      skill: 'incubate', harness: 'Copilot CLI', conversation: 'cop00001-aaaa', projectRoot: proj,
      start: '2026-11-26T09:00:00Z', skillVersion: 'c1c1c1c', logFiles: [log], handoffs: [],
    }, null, 2)}\n`);
    writeFileSync(join(dir, 'transcript.md'), '# Conversation\n');
    writeFileSync(join(dir, 'report.json'), `${JSON.stringify({
      wentWrong: [{
        behavior: 'The assistant rewrote the file without asking.',
        outcomes: [{ impact: 'High', outcome: 'The layout changed.', reason: 'The Developer must fix the file by hand.' }],
        quotes: [{ time: '09:01:00', text: 'I will rewrite the file now' }],
        rule: { file: 'SKILL.md', rule: 'Ask before rewriting.' }, extraSpend: null, kind: 'rule adherence',
        causes: [{ part: 'incubate', step: 'Step 2', sentence: 'The step does not say to ask first.' }], area: [], change: 'Add an ask step.',
      }],
      wentWell: [{ text: 'The user request was kept.', quote: { time: '09:00:30', text: 'please keep the old layout' } }],
      notChecked: ['The subagent logs were not read.'], verdict: 'Verdict text.',
    }, null, 2)}\n`);
    const env = { ...process.env, TZ: 'UTC', WORKFLOW_HOME: home };
    delete env.SKILL_REVIEW_NOW;
    for (const cmd of ['lock', 'recheck']) {
      const res = spawnSync(process.execPath, [CLI, cmd, dir], { cwd: root, encoding: 'utf8', env });
      assert.equal(res.status, 0, `${cmd}: ${res.stdout}\n${res.stderr}`);
    }
    const md = readFileSync(join(dir, 'recheck-questions.md'), 'utf8');
    assert.ok(md.includes('## C10'), md);
    assert.ok(!/opus|5\.5|effort|reasoning|model/i.test(md), md);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
