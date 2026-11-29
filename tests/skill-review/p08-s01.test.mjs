import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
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

// ISO time `minutes` after `startIso`
function at(startIso, minutes) {
  return new Date(Date.parse(startIso) + minutes * 60000).toISOString();
}

function reviewRecord({ deep = {} } = {}) {
  return { format: 2, deep, handoffs: [], observations: [], causes: [], installs: [], nextObservation: 1, nextCause: 1 };
}

function makeFixture(record = reviewRecord()) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p08s01-')));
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
  put(join(home, 'skill-review', 'review-record.json'), JSON.stringify(record, null, 2) + '\n');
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
    root, home, proj, claude, outDir, env,
    // rows: [minutes after start, type, data]; session.start is line 1
    copilotLog(id, start, rows) {
      const all = [[0, 'session.start', { sessionId: id, context: { cwd: proj } }], ...rows];
      const text = all
        .map(([min, type, data], i) => JSON.stringify({ type, data, id: `e${i + 1}`, timestamp: at(start, min), parentId: null }))
        .join('\n');
      put(join(copilot, 'session-state', id, 'events.jsonl'), `${text}\n`);
    },
    // rows: [minutes after start, record fields]; cwd and sessionId are added
    claudeLog(id, start, rows) {
      const text = rows
        .map(([min, rec]) => JSON.stringify({ cwd: proj, sessionId: id, timestamp: at(start, min), ...rec }))
        .join('\n');
      put(join(claude, 'projects', 'p', `${id}.jsonl`), `${text}\n`);
    },
    claudeSubagent(id, name, start, rows) {
      const text = rows
        .map(([min, rec]) => JSON.stringify({ cwd: proj, sessionId: id, timestamp: at(start, min), ...rec }))
        .join('\n');
      put(join(claude, 'projects', 'p', id, 'subagents', `${name}.jsonl`), `${text}\n`);
    },
    reviewInput(skill, harness, id, { envOverride = {}, dropEnv = [] } = {}) {
      const e = { ...env, ...envOverride };
      for (const k of dropEnv) delete e[k];
      const res = spawnSync(process.execPath, [CLI, 'review-input', skill, harness, id, '--out', outDir], { cwd: proj, encoding: 'utf8', env: e });
      const lines = (res.stdout ?? '').split(/\r?\n/).filter((l) => l !== '');
      return { status: res.status, lines, stdout: res.stdout ?? '' };
    },
    cleanup() {
      rmSync(root, { recursive: true, force: true });
    },
  };
}

function filesUnder(dir, base = dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...filesUnder(p, base));
    else out.push(p.slice(base.length + 1).replaceAll('\\', '/'));
  }
  return out.sort();
}

const userRec = (text) => ({ type: 'user', message: { role: 'user', content: text } });
const asstText = (id, text, extra = {}) => ({
  type: 'assistant',
  message: { id, role: 'assistant', model: 'claude-sonnet-5.5', content: [{ type: 'text', text }], usage: { input_tokens: 1, output_tokens: 1 }, ...extra },
});

const idOf = (n) => `${n}0000000-0000-4000-8000-000000000001`;

// A small Copilot incubate Conversation plus extra rows.
function copilotConv(fx, id, rows = []) {
  fx.copilotLog(id, START, [
    [0, 'user.message', { content: 'explore an idea' }],
    [0, 'skill.invoked', { name: 'incubate', content: '# incubate\n\nSkill body.' }],
    ...rows,
    [3, 'assistant.message', { content: 'all done' }],
  ]);
}

test('[R75-01] a Claude Code Conversation with a subagent gets one transcript line per record in 2 files', () => {
  const fx = makeFixture();
  try {
    const id = idOf('a1');
    fx.claudeLog(id, START, [
      [0, userRec('<command-name>/incubate</command-name>\n<command-args>explore main-one</command-args>')],
      [1, asstText('msg_main_a', 'main-two reply')],
      [2, asstText('msg_main_b', 'main-three reply')],
    ]);
    fx.claudeSubagent(id, 'agent-1', START, [
      [0.5, asstText('msg_sub_a', 'sub-one reply')],
      [1.5, asstText('msg_sub_b', 'sub-two reply')],
    ]);
    const res = fx.reviewInput('incubate', 'claude', id);
    assert.equal(res.status, 0, res.stdout);
    assert.ok(res.lines.includes(`skill-review: review input: ${fx.outDir}`), res.stdout);
    assert.ok(res.lines.includes('transcript: 5 records in 2 files'), res.stdout);
    const text = readFileSync(join(fx.outDir, 'transcript.md'), 'utf8');
    const lines = text.split(/\r?\n/);
    assert.ok(lines.includes('## Subagent agent-1.jsonl'), text);
    const split = lines.indexOf('## Subagent agent-1.jsonl');
    const main = lines.slice(0, split);
    const sub = lines.slice(split + 1);
    const stamped = /^\[\d+\] \d{2}:\d{2}:\d{2} /;
    for (const [part, texts] of [[main, ['main-one', 'main-two reply', 'main-three reply']], [sub, ['sub-one reply', 'sub-two reply']]]) {
      for (const t of texts) {
        const hit = part.filter((l) => l.includes(t));
        assert.equal(hit.length, 1, `${t}: ${text}`);
        assert.match(hit[0], stamped, hit[0]);
      }
    }
    assert.ok(main.some((l) => /^\[\d+\] 10:00:00 .*main-one/.test(l)), text);
    assert.ok(main.some((l) => /^\[\d+\] 10:01:00 .*main-two reply/.test(l)), text);
    assert.ok(main.some((l) => /^\[\d+\] 10:02:00 .*main-three reply/.test(l)), text);
    assert.ok(sub.some((l) => /^\[\d+\] 10:00:30 .*sub-one reply/.test(l)), text);
    assert.ok(sub.some((l) => /^\[\d+\] 10:01:30 .*sub-two reply/.test(l)), text);
  } finally {
    fx.cleanup();
  }
});

test('[R75-02] a 5,000-character user message is written whole on one transcript line (boundary)', () => {
  const fx = makeFixture();
  try {
    const id = idOf('a2');
    const tail = 'END-OF-LONG-RECORD';
    const long = ('lorem ipsum dolor ' .repeat(400)).slice(0, 5000 - tail.length) + tail;
    assert.equal(long.length, 5000);
    copilotConv(fx, id, [[1, 'user.message', { content: long }]]);
    const res = fx.reviewInput('incubate', 'copilot', id);
    assert.equal(res.status, 0, res.stdout);
    const lines = readFileSync(join(fx.outDir, 'transcript.md'), 'utf8').split(/\r?\n/);
    const hit = lines.filter((l) => l.includes('END-OF-LONG-RECORD'));
    assert.equal(hit.length, 1);
    assert.ok(hit[0].includes(long), 'the whole 5,000 characters are on the one line');
    assert.match(hit[0], /^\[\d+\] \d{2}:\d{2}:\d{2} /);
  } finally {
    fx.cleanup();
  }
});

test('[R75-03] a tool call shows its name and input, and a message.id seen twice gives one usage line', () => {
  const fx = makeFixture();
  try {
    const id = idOf('a3');
    const usage = { input_tokens: 10, cache_read_input_tokens: 2000000, cache_creation_input_tokens: 5, output_tokens: 7 };
    fx.claudeLog(id, START, [
      [0, userRec('<command-name>/incubate</command-name>\n<command-args>push it</command-args>')],
      [1, {
        type: 'assistant',
        message: { id: 'msg_same', role: 'assistant', model: 'claude-sonnet-5.5', usage, content: [{ type: 'tool_use', id: 'toolu_1', name: 'Bash', input: { command: 'git push' } }] },
      }],
      [2, {
        type: 'assistant',
        message: { id: 'msg_same', role: 'assistant', model: 'claude-sonnet-5.5', usage, content: [{ type: 'text', text: 'pushed' }] },
      }],
    ]);
    const res = fx.reviewInput('incubate', 'claude', id);
    assert.equal(res.status, 0, res.stdout);
    const text = readFileSync(join(fx.outDir, 'transcript.md'), 'utf8');
    assert.ok(text.includes('tool: Bash {"command":"git push"}'), text);
    const usageLines = text.split(/\r?\n/).filter((l) => l.includes('usage: claude-sonnet-5.5 input 10, cache read 2000000, cache write 5, output 7'));
    assert.equal(usageLines.length, 1, text);
    assert.equal(text.split(/\r?\n/).filter((l) => l.includes('usage: ')).length, 1, text);
  } finally {
    fx.cleanup();
  }
});

test('[R75-04] a Copilot usage record shows the model, AIU to 2 decimals, and the four token counts', () => {
  const fx = makeFixture();
  try {
    const id = idOf('a4');
    const model = 'gpt-6.1-sol';
    const tokens = { input: 57547, cacheRead: 0, cacheWrite: 0, output: 241 };
    copilotConv(fx, id, [[2, 'session.usage_record', {
      model,
      inputTokens: tokens.input,
      outputTokens: tokens.output,
      cacheReadTokens: tokens.cacheRead,
      cacheWriteTokens: tokens.cacheWrite,
      usage: {
        model,
        inputTokens: tokens.input,
        outputTokens: tokens.output,
        cacheReadTokens: tokens.cacheRead,
        cacheWriteTokens: tokens.cacheWrite,
        copilotUsage: {
          totalNanoAiu: 17625600000,
          tokenDetails: [
            { batchSize: 1000000, costPerBatch: 1, tokenCount: tokens.input, tokenType: 'input', model },
            { batchSize: 1000000, costPerBatch: 1, tokenCount: tokens.cacheRead, tokenType: 'cache_read', model },
            { batchSize: 1000000, costPerBatch: 1, tokenCount: tokens.cacheWrite, tokenType: 'cache_write', model },
            { batchSize: 1000000, costPerBatch: 1, tokenCount: tokens.output, tokenType: 'output', model },
          ],
        },
      },
    }]]);
    const res = fx.reviewInput('incubate', 'copilot', id);
    assert.equal(res.status, 0, res.stdout);
    const text = readFileSync(join(fx.outDir, 'transcript.md'), 'utf8');
    assert.ok(text.includes('usage: gpt-6.1-sol 17.63 AIU, input 57547, cache read 0, cache write 0, output 241'), text);
  } finally {
    fx.cleanup();
  }
});

test('[R75-05] the folder holds exactly five files and nothing from the Review Record, ledger, summaries, or pool files', () => {
  const otherDeep = 'dee0dee0-0000-4000-8000-000000000009';
  const fx = makeFixture(reviewRecord({ deep: { incubate: { [`Copilot CLI:${otherDeep}`]: { date: '2026-11-28', path: 'summary.md' } } } }));
  try {
    put(join(fx.home, 'skill-review', 'ledger.md'), 'LEDGER-MARKER\n');
    put(join(fx.home, 'skill-review', 'summaries', 'summary.md'), 'SUMMARY-MARKER\n');
    put(join(fx.root, 'pool', 'pool.json'), '{"note":"POOL-MARKER"}\n');
    const id = idOf('a5');
    copilotConv(fx, id);
    const res = fx.reviewInput('incubate', 'copilot', id);
    assert.equal(res.status, 0, res.stdout);
    assert.deepEqual(filesUnder(fx.outDir), ['impact-rules.md', 'meta.json', 'skill.md', 'transcript.md', 'user-interaction.md']);
    for (const name of filesUnder(fx.outDir)) {
      const body = readFileSync(join(fx.outDir, name), 'utf8');
      for (const banned of ['LEDGER-MARKER', 'SUMMARY-MARKER', 'POOL-MARKER', 'deep']) {
        assert.ok(!body.includes(banned), `${name} holds ${banned}`);
      }
    }
  } finally {
    fx.cleanup();
  }
});

test('[R75-06] impact-rules.md holds one bullet per Impact level and the AIU bands', () => {
  const fx = makeFixture();
  try {
    const id = idOf('a6');
    copilotConv(fx, id);
    const res = fx.reviewInput('incubate', 'copilot', id);
    assert.equal(res.status, 0, res.stdout);
    const rules = readFileSync(join(fx.outDir, 'impact-rules.md'), 'utf8');
    const lines = rules.split(/\r?\n/);
    for (const level of ['Critical', 'High', 'Medium', 'Low']) {
      assert.ok(lines.some((l) => l.startsWith(`- ${level}`)), `no "- ${level}" line: ${rules}`);
    }
    for (const band of ['1,400 AIU', '350', '35']) {
      assert.ok(rules.includes(band), `no ${band}: ${rules}`);
    }
  } finally {
    fx.cleanup();
  }
});

test('[R64-11] a secret in a user record is masked in the transcript and absent from every file (failure)', () => {
  const fx = makeFixture();
  try {
    const id = idOf('a7');
    copilotConv(fx, id, [[1, 'user.message', { content: 'export OPENAI_KEY=sk-test-9f8e7d6c5b4a then rerun' }]]);
    const res = fx.reviewInput('incubate', 'copilot', id);
    assert.equal(res.status, 0, res.stdout);
    const text = readFileSync(join(fx.outDir, 'transcript.md'), 'utf8');
    assert.ok(text.includes('export OPENAI_KEY=[secret removed] then rerun'), text);
    for (const name of filesUnder(fx.outDir)) {
      assert.ok(!readFileSync(join(fx.outDir, name), 'utf8').includes('sk-test-9f8e7d6c5b4a'), `${name} holds the secret`);
    }
    assert.ok(!res.stdout.includes('sk-test-9f8e7d6c5b4a'), res.stdout);
  } finally {
    fx.cleanup();
  }
});

test('[R52-32] a Conversation that is not in the Project Repo gives log-missing and no folder (failure)', () => {
  const fx = makeFixture();
  try {
    stdClaudeOther(fx);
    const res = fx.reviewInput('incubate', 'claude', 'deadbeef');
    assert.equal(res.status, 1, res.stdout);
    assert.deepEqual(res.lines, ['skill-review failed: log-missing: Claude Code deadbeef']);
    assert.ok(!existsSync(fx.outDir), 'input folder must not exist');
  } finally {
    fx.cleanup();
  }
});

function stdClaudeOther(fx) {
  fx.claudeLog(idOf('b1'), START, [
    [0, userRec('<command-name>/incubate</command-name>\n<command-args>other work</command-args>')],
    [1, asstText('msg_other', 'ok')],
  ]);
}

test('[R67-09] review-input without WORKFLOW_HOME fails with home-layout-required and writes no folder (failure)', () => {
  const fx = makeFixture();
  try {
    const id = idOf('a8');
    copilotConv(fx, id);
    const res = fx.reviewInput('incubate', 'copilot', id, { dropEnv: ['WORKFLOW_HOME'] });
    assert.equal(res.status, 1, res.stdout);
    assert.deepEqual(res.lines, ['skill-review failed: home-layout-required: start the Harness with the Launch Script']);
    assert.ok(!existsSync(fx.outDir), 'input folder must not exist');
  } finally {
    fx.cleanup();
  }
});
