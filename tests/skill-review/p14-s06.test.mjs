import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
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

function reviewRecord() {
  return { format: 2, deep: {}, handoffs: [], observations: [], causes: [], installs: [], nextObservation: 1, nextCause: 1 };
}

function makeFixture() {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p14s06-')));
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
  put(join(home, 'skill-review', 'review-record.json'), JSON.stringify(reviewRecord(), null, 2) + '\n');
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
    root, home, proj, copilot, claude, outDir, env,
    // rows: [seconds after start, type, data]; session.start is line 1
    copilotLog(id, start, rows) {
      const all = [[0, 'session.start', { sessionId: id, context: { cwd: proj } }], ...rows];
      const text = all
        .map(([sec, type, data], i) => JSON.stringify({ type, data, id: `e${i + 1}`, timestamp: at(start, sec), parentId: null }))
        .join('\n');
      put(join(copilot, 'session-state', id, 'events.jsonl'), `${text}\n`);
    },
    copilotPath(id) {
      return join(copilot, 'session-state', id, 'events.jsonl');
    },
    // rows: [seconds after start, record fields]; cwd and sessionId are added
    claudeLog(id, start, rows) {
      const text = rows
        .map(([sec, rec]) => JSON.stringify({ cwd: proj, sessionId: id, timestamp: at(start, sec), ...rec }))
        .join('\n');
      put(join(claude, 'projects', 'p', `${id}.jsonl`), `${text}\n`);
    },
    reviewInput(skill, harness, id) {
      const res = spawnSync(process.execPath, [CLI, 'review-input', skill, harness, id, '--out', outDir], { cwd: proj, encoding: 'utf8', env });
      return { status: res.status, stdout: res.stdout ?? '' };
    },
    transcript() {
      return readFileSync(join(outDir, 'transcript.md'), 'utf8');
    },
    cleanup() {
      rmSync(root, { recursive: true, force: true });
    },
  };
}

const idOf = (n) => `${n}0000000-0000-4000-8000-000000000001`;
const userRec = (text, extra = {}) => ({ type: 'user', message: { role: 'user', content: text }, ...extra });
const asstText = (id, text) => ({
  type: 'assistant',
  message: { id, role: 'assistant', model: 'claude-sonnet-5.5', content: [{ type: 'text', text }], usage: { input_tokens: 1, output_tokens: 1 } },
});

const INTERRUPT = "Developer interrupt: the agent's turn ended early.";
const COMPACTION = "Compaction: earlier records left the agent's context here; later re-reads are expected.";

// A small Copilot incubate Conversation (lines 1-3 fixed) plus extra rows from line 4; seconds from START.
function copilotConv(fx, id, rows = []) {
  fx.copilotLog(id, START, [
    [0, 'user.message', { content: 'explore an idea' }],
    [0, 'skill.invoked', { name: 'incubate', content: '# incubate\n\nSkill body.' }],
    ...rows,
    [600, 'assistant.message', { content: 'all done' }],
  ]);
}

// A small Claude Code incubate Conversation (line 1 fixed) plus extra rows from line 2.
function claudeConv(fx, id, rows = []) {
  fx.claudeLog(id, START, [
    [0, userRec('<command-name>/incubate</command-name>\n<command-args>explore an idea</command-args>')],
    ...rows,
    [600, asstText('msg_final', 'all done')],
  ]);
}

const lineList = (text) => text.split(/\r?\n/);

test('[R108-05] the 5 ignore types and a hook.start record have no transcript line', () => {
  const fx = makeFixture();
  try {
    const id = idOf('c1');
    const types = ['system.notification', 'session.binary_asset', 'session.warning', 'session.mode_notice_delivered', 'session.task_complete', 'hook.start'];
    copilotConv(fx, id, types.map((t, i) => [60 + i, t, { content: `IGNORED-MARK-${i}` }]));
    const res = fx.reviewInput('incubate', 'copilot', id);
    assert.equal(res.status, 0, res.stdout);
    const text = fx.transcript();
    const lines = lineList(text);
    assert.ok(lines.some((l) => /^\[\d+\] \d{2}:\d{2}:\d{2} assistant: all done$/.test(l)), text);
    for (let i = 0; i < types.length; i++) {
      assert.ok(!text.includes(`IGNORED-MARK-${i}`), `${types[i]}: ${text}`);
      assert.ok(!text.includes(types[i]), `${types[i]}: ${text}`);
      assert.ok(!lines.some((l) => l.startsWith(`[${4 + i}] `)), `line ${4 + i}: ${text}`);
    }
    assert.ok(!lines.some((l) => /\bother:/.test(l)), text);
  } finally {
    fx.cleanup();
  }
});

test('[R75-34] a bridge-session record and a line that is not JSON have no transcript line and no other: line', () => {
  const fx = makeFixture();
  try {
    const id = idOf('c2');
    copilotConv(fx, id, [[60, 'bridge-session', { content: 'BRIDGE-MARK' }]]);
    appendFileSync(fx.copilotPath(id), '{not json\n');
    const res = fx.reviewInput('incubate', 'copilot', id);
    assert.equal(res.status, 0, res.stdout);
    const text = fx.transcript();
    const lines = lineList(text);
    assert.ok(lines.some((l) => /^\[\d+\] \d{2}:\d{2}:\d{2} assistant: all done$/.test(l)), text);
    assert.ok(!text.includes('BRIDGE-MARK'), text);
    assert.ok(!text.includes('bridge-session'), text);
    assert.ok(!text.includes('not json'), text);
    assert.ok(!lines.some((l) => l.startsWith('[4] ')), text);
    assert.ok(!lines.some((l) => l.startsWith('[6] ')), text);
    assert.ok(!lines.some((l) => /\bother:/.test(l)), text);
  } finally {
    fx.cleanup();
  }
});

test('[R111-01] a Copilot CLI abort with reason user_initiated shows the Developer interrupt line', () => {
  const fx = makeFixture();
  try {
    const id = idOf('c3');
    copilotConv(fx, id, [[123, 'abort', { reason: 'user_initiated' }]]);
    const res = fx.reviewInput('incubate', 'copilot', id);
    assert.equal(res.status, 0, res.stdout);
    const text = fx.transcript();
    const hit = lineList(text).filter((l) => l.includes('10:02:03'));
    assert.equal(hit.length, 1, text);
    assert.match(hit[0], /^\[\d+\] 10:02:03 Developer interrupt: the agent's turn ended early\.$/, text);
  } finally {
    fx.cleanup();
  }
});

test('[R111-02] a Claude Code interrupt user record shows the interrupt line once and no Request interrupted text', () => {
  const fx = makeFixture();
  try {
    const id = idOf('c4');
    claudeConv(fx, id, [[123, userRec('[Request interrupted by user for tool use]')]]);
    const res = fx.reviewInput('incubate', 'claude', id);
    assert.equal(res.status, 0, res.stdout);
    const text = fx.transcript();
    const lines = lineList(text);
    const hit = lines.filter((l) => l.includes('Developer interrupt'));
    assert.equal(hit.length, 1, text);
    assert.match(hit[0], /^\[\d+\] 10:02:03 Developer interrupt: the agent's turn ended early\.$/, text);
    assert.ok(!lines.some((l) => l.includes('Request interrupted')), text);
  } finally {
    fx.cleanup();
  }
});

test('[R111-03] a Copilot CLI abort with reason timeout shows Turn ended early and no Developer interrupt', () => {
  const fx = makeFixture();
  try {
    const id = idOf('c5');
    copilotConv(fx, id, [[123, 'abort', { reason: 'timeout' }]]);
    const res = fx.reviewInput('incubate', 'copilot', id);
    assert.equal(res.status, 0, res.stdout);
    const text = fx.transcript();
    const lines = lineList(text);
    assert.ok(lines.some((l) => /^\[\d+\] 10:02:03 Turn ended early: timeout\.$/.test(l)), text);
    assert.ok(!text.includes('Developer interrupt'), text);
  } finally {
    fx.cleanup();
  }
});

test('[R112-01] a Claude Code compact_boundary shows the Compaction line and the summary has no transcript line', () => {
  const fx = makeFixture();
  try {
    const id = idOf('c6');
    const summary = Array.from({ length: 1800 }, (_, i) => `summaryword${i}`).join(' ');
    claudeConv(fx, id, [
      [60, { type: 'system', subtype: 'compact_boundary' }],
      [61, userRec(summary, { isCompactSummary: true })],
    ]);
    const res = fx.reviewInput('incubate', 'claude', id);
    assert.equal(res.status, 0, res.stdout);
    const text = fx.transcript();
    const lines = lineList(text);
    const hit = lines.filter((l) => l.includes('Compaction:'));
    assert.equal(hit.length, 1, text);
    assert.match(hit[0], /^\[2\] 10:01:00 Compaction: earlier records left the agent's context here; later re-reads are expected\.$/, text);
    assert.ok(hit[0].endsWith(COMPACTION), text);
    assert.ok(!text.includes('summaryword'), 'no word of the summary shows');
    assert.ok(!lines.some((l) => l.startsWith('[3] ')), text);
  } finally {
    fx.cleanup();
  }
});

test('[R112-02] a Copilot CLI session.compaction_complete shows the Compaction line and not its summaryContent', () => {
  const fx = makeFixture();
  try {
    const id = idOf('c7');
    copilotConv(fx, id, [[60, 'session.compaction_complete', { summaryContent: 'ZEBRA-SUMMARY' }]]);
    const res = fx.reviewInput('incubate', 'copilot', id);
    assert.equal(res.status, 0, res.stdout);
    const text = fx.transcript();
    const hit = lineList(text).filter((l) => l.includes('Compaction:'));
    assert.equal(hit.length, 1, text);
    assert.match(hit[0], /^\[4\] 10:01:00 Compaction: earlier records left the agent's context here; later re-reads are expected\.$/, text);
    assert.ok(!text.includes('ZEBRA-SUMMARY'), text);
  } finally {
    fx.cleanup();
  }
});

test('[R112-03] a session.compaction_start with no complete has no transcript line', () => {
  const fx = makeFixture();
  try {
    const id = idOf('c8');
    copilotConv(fx, id, [[60, 'session.compaction_start', { marker: 'START-MARK' }]]);
    const res = fx.reviewInput('incubate', 'copilot', id);
    assert.equal(res.status, 0, res.stdout);
    const text = fx.transcript();
    const lines = lineList(text);
    assert.ok(lines.some((l) => /^\[\d+\] \d{2}:\d{2}:\d{2} assistant: all done$/.test(l)), text);
    assert.ok(!lines.some((l) => l.startsWith('[4] ')), text);
    assert.ok(!text.includes('Compaction'), text);
    assert.ok(!text.includes('compaction_start'), text);
    assert.ok(!text.includes('START-MARK'), text);
    assert.ok(!lines.some((l) => /\bother:/.test(l)), text);
  } finally {
    fx.cleanup();
  }
});

test('[R113-01] a session.mode_changed shows the Mode changed line with both modes', () => {
  const fx = makeFixture();
  try {
    const id = idOf('c9');
    copilotConv(fx, id, [[60, 'session.mode_changed', { previousMode: 'interactive', newMode: 'autopilot' }]]);
    const res = fx.reviewInput('incubate', 'copilot', id);
    assert.equal(res.status, 0, res.stdout);
    const text = fx.transcript();
    const hit = lineList(text).filter((l) => l.includes('Mode changed'));
    assert.equal(hit.length, 1, text);
    assert.match(hit[0], /^\[4\] 10:01:00 Mode changed: interactive -> autopilot\.$/, text);
  } finally {
    fx.cleanup();
  }
});
