import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const MODEL = 'claude-sonnet-5.5';
const QUOTE = 'please keep the old layout';

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

function jsonl(records) {
  return records.map((r) => JSON.stringify(r)).join('\n') + '\n';
}

function usageRecord(timestamp, model, rates) {
  return {
    type: 'session.usage_record',
    timestamp,
    data: {
      usage: {
        copilotUsage: {
          tokenDetails: Object.entries(rates).map(([tokenType, costPerBatch]) => ({
            batchSize: 1000000,
            costPerBatch,
            tokenCount: 1000,
            tokenType,
            model,
          })),
        },
      },
    },
  };
}

function makeFixture() {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p08s07-')));
  const f = { root, proj: join(root, 'Sched'), copilot: join(root, 'copilot'), n: 0 };
  mkdirSync(f.proj, { recursive: true });
  const res = spawnSync('git', ['init', '-b', 'main'], { cwd: f.proj, encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr);
  mkdirSync(join(f.copilot, 'session-state'), { recursive: true });
  return f;
}

// A Copilot CLI log in the Project Repo (a possible rate source).
function addCopilotLog(f, id, records) {
  const file = join(f.copilot, 'session-state', id, 'events.jsonl');
  const start = { type: 'session.start', timestamp: records[0].timestamp, data: { context: { cwd: f.proj } } };
  put(file, jsonl([start, ...records]));
  return file;
}

// Builds the input folder and returns its path. `harness` is 'Copilot CLI' or 'Claude Code'.
function makeInput(f, { harness, extraSpend, impact }) {
  const dir = join(f.root, `input-${f.n++}`);
  let logFile;
  if (harness === 'Claude Code') {
    logFile = join(f.root, 'claude', `conv-${f.n}.jsonl`);
    put(logFile, jsonl([{ type: 'user', timestamp: '2026-11-29T09:15:10.000Z', message: { role: 'user', content: QUOTE } }]));
  } else {
    logFile = addCopilotLog(f, `main-${f.n}`, [
      { type: 'user.message', timestamp: '2026-11-29T09:15:10.000Z', data: { content: QUOTE } },
    ]);
  }
  put(
    join(dir, 'meta.json'),
    JSON.stringify({
      skill: 'incubate',
      harness,
      conversation: 'conv-1',
      projectRoot: f.proj,
      start: '2026-11-29T09:15:10.000Z',
      skillVersion: 'c1c1c1c',
      logFiles: [logFile],
      handoffs: [],
    }),
  );
  put(
    join(dir, 'report.json'),
    JSON.stringify({
      wentWrong: [
        {
          behavior: 'The agent rewrote the file.',
          outcomes: [{ impact, outcome: 'Rework needed', reason: 'The layout was lost.' }],
          quotes: [{ time: '09:15:10', text: QUOTE }],
          rule: { file: 'SKILL.md', rule: 'Keep the layout.' },
          extraSpend,
          causes: [{ part: 'Skill', step: 'Step 3', sentence: 'The step does not say to keep the layout.' }],
          area: [],
          kind: 'token cost',
          change: 'Add a keep-layout rule.',
        },
      ],
      wentWell: [],
      notChecked: [],
      verdict: 'The work needs rework.',
    }),
  );
  return dir;
}

function lock(f, dir) {
  const env = { ...process.env, TZ: 'UTC', SKILL_REVIEW_COPILOT_HOME: f.copilot };
  delete env.WORKFLOW_HOME;
  const res = spawnSync(process.execPath, [CLI, 'lock', dir], {
    cwd: f.proj,
    encoding: 'utf8',
    env,
  });
  let md = '';
  try {
    md = readFileSync(join(dir, 'locked-report.md'), 'utf8');
  } catch {
    md = '';
  }
  return { res, md, lines: md.split(/\r?\n/) };
}

function verdictFirstLine(lines) {
  const i = lines.indexOf('## Verdict');
  assert.ok(i >= 0, 'locked-report.md has a ## Verdict heading');
  return lines.slice(i + 1).find((l) => l.trim() !== '');
}

// `head` and `verdict` are checked only when the scenario states them.
function check(f, dir, { head, spend, verdict }) {
  const { res, md, lines } = lock(f, dir);
  assert.equal(res.status, 0, `lock exits 0: ${res.stdout}${res.stderr}`);
  if (head) assert.ok(lines.includes(head), `locked-report.md has "${head}"\n${md}`);
  assert.ok(lines.includes(`- Extra spend: ${spend}`), `locked-report.md has "- Extra spend: ${spend}"\n${md}`);
  if (verdict) assert.equal(verdictFirstLine(lines), verdict);
}

function run(body) {
  const f = makeFixture();
  try {
    body(f);
  } finally {
    rmSync(f.root, { recursive: true, force: true });
  }
}

const CLAUDE_SPEND = (cacheRead) => ({
  model: MODEL,
  tokens: { input: 0, cacheRead, cacheWrite: 0, output: 0 },
});

test('[R82-01] 1,520 AIU raises a High Copilot W1 to Critical and the Verdict follows', () => {
  run((f) => {
    const dir = makeInput(f, { harness: 'Copilot CLI', impact: 'High', extraSpend: { aiu: 1520 } });
    check(f, dir, { head: 'W1 - Critical', spend: '1,520 AIU', verdict: 'Critical problems' });
  });
});

test('[R82-02] 1,390 AIU raises a Medium W1 to High (boundary)', () => {
  run((f) => {
    const dir = makeInput(f, { harness: 'Copilot CLI', impact: 'Medium', extraSpend: { aiu: 1390 } });
    check(f, dir, { head: 'W1 - High', spend: '1,390 AIU' });
  });
});

test('[R81-02] 2 AIU keeps a Low W1 Low, and 40 AIU raises a Low W1 to Medium', () => {
  run((f) => {
    const low = makeInput(f, { harness: 'Copilot CLI', impact: 'Low', extraSpend: { aiu: 2 } });
    check(f, low, { head: 'W1 - Low', spend: '2 AIU' });
    const mid = makeInput(f, { harness: 'Copilot CLI', impact: 'Low', extraSpend: { aiu: 40 } });
    check(f, mid, { head: 'W1 - Medium', spend: '40 AIU' });
  });
});

test('[R82-03] Claude Code tokens convert at the Copilot CLI rate for the same model', () => {
  run((f) => {
    addCopilotLog(f, 'rates-1', [usageRecord('2026-11-28T10:00:00.000Z', MODEL, { cache_read: 10000000000 })]);
    const dir = makeInput(f, { harness: 'Claude Code', impact: 'Low', extraSpend: CLAUDE_SPEND(2000000) });
    check(f, dir, { spend: '20 AIU' });
  });
});

test('[R82-04] without a Copilot CLI rate for the model, spend shows in tokens and no band applies', () => {
  run((f) => {
    addCopilotLog(f, 'rates-1', [usageRecord('2026-11-28T10:00:00.000Z', 'gpt-6.1-sol', { cache_read: 10000000000 })]);
    const dir = makeInput(f, { harness: 'Claude Code', impact: 'Low', extraSpend: CLAUDE_SPEND(3000000000) });
    check(f, dir, { head: 'W1 - Low', spend: '3,000,000,000 tokens, AIU unknown' });
  });
});

test('[R82-05] the rate comes from the Copilot log with the newest last record', () => {
  run((f) => {
    // The newer log has the lower id and the earlier first record, so neither id order nor start picks it.
    addCopilotLog(f, 'zzz-older', [
      usageRecord('2026-11-27T08:00:00.000Z', MODEL, { cache_read: 10000000000 }),
      usageRecord('2026-11-27T09:00:00.000Z', MODEL, { cache_read: 10000000000 }),
    ]);
    addCopilotLog(f, 'aaa-newer', [
      usageRecord('2026-11-26T08:00:00.000Z', MODEL, { cache_read: 10000000000 }),
      usageRecord('2026-11-28T10:00:00.000Z', MODEL, { cache_read: 20000000000 }),
    ]);
    const dir = makeInput(f, { harness: 'Claude Code', impact: 'Low', extraSpend: CLAUDE_SPEND(2000000) });
    check(f, dir, { spend: '40 AIU' });
  });
});
