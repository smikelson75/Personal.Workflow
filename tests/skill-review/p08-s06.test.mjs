import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const USER_TEXT = 'please keep the old layout';
const ASSISTANT_TEXT = 'I will rewrite the file now';

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

function lines(recs) {
  return recs.map((r) => JSON.stringify(r)).join('\n') + '\n';
}

function wentWrong(quotes) {
  return {
    behavior: 'The skill rewrote the file.',
    outcomes: [{ impact: 'High', outcome: 'The Developer redid the work.', reason: 'The layout was lost.' }],
    quotes,
    rule: { file: 'SKILL.md', rule: 'Keep the layout.' },
    extraSpend: null,
    causes: [{ part: 'Skill', step: 'Step 3', sentence: 'The step does not say to keep the layout.' }],
    area: [],
    kind: 'token cost',
    change: 'Ask before rewriting.',
  };
}

// Builds an input folder by hand. `claude: true` makes a Claude Code folder whose quoted text sits
// only in a subagent file listed second in logFiles.
function makeFolder({ wrong = [], well = [], claude = false } = {}) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p08s06-')));
  const dir = join(root, 'input');
  const conversation = 'conv-1';
  let logFiles;
  if (!claude) {
    const log = join(root, 'log', 'events.jsonl');
    put(
      log,
      lines([
        { type: 'session.start', data: { sessionId: conversation }, id: 'e1', timestamp: '2026-11-29T09:14:00Z', parentId: null },
        { type: 'user.message', data: { content: USER_TEXT }, id: 'e2', timestamp: '2026-11-29T09:14:03Z', parentId: null },
        { type: 'assistant.message', data: { content: ASSISTANT_TEXT }, id: 'e3', timestamp: '2026-11-29T09:15:10Z', parentId: null },
      ]),
    );
    logFiles = [log];
  } else {
    const main = join(root, 'log', `${conversation}.jsonl`);
    const sub = join(root, 'log', conversation, 'subagents', 'agent-1.jsonl');
    put(
      main,
      lines([
        { type: 'system', sessionId: conversation, timestamp: '2026-11-29T09:14:00Z' },
        { type: 'user', sessionId: conversation, timestamp: '2026-11-29T09:14:03Z', message: { role: 'user', content: 'go ahead' } },
      ]),
    );
    put(
      sub,
      lines([
        {
          type: 'assistant',
          sessionId: conversation,
          timestamp: '2026-11-29T09:15:10Z',
          message: { role: 'assistant', id: 'msg-1', model: 'claude-sonnet-5.5', content: [{ type: 'text', text: ASSISTANT_TEXT }] },
        },
      ]),
    );
    logFiles = [main, sub];
  }
  const meta = {
    skill: 'incubate',
    harness: claude ? 'Claude Code' : 'Copilot CLI',
    conversation,
    projectRoot: join(root, 'Sched'),
    start: '2026-11-29T09:14:00Z',
    skillVersion: 'c1c1c1c',
    logFiles,
    handoffs: [],
  };
  put(join(dir, 'meta.json'), JSON.stringify(meta, null, 2) + '\n');
  put(join(dir, 'transcript.md'), '# Conversation\n');
  put(join(dir, 'skill.md'), '# incubate\n');
  put(join(dir, 'user-interaction.md'), '');
  put(join(dir, 'impact-rules.md'), '- Critical: x\n');
  const report = {
    wentWrong: wrong.length ? [wentWrong(wrong)] : [],
    wentWell: well.map((quote) => ({ text: 'It listened.', quote })),
    notChecked: [],
    verdict: 'One problem found.',
  };
  put(join(dir, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  return {
    dir,
    run() {
      const env = { ...process.env, TZ: 'UTC' };
      delete env.WORKFLOW_HOME;
      const res = spawnSync(process.execPath, [CLI, 'lock', dir], {
        cwd: root,
        env,
        encoding: 'utf8',
      });
      const stdout = res.stdout ?? '';
      const read = (n) => {
        try {
          return readFileSync(join(dir, n), 'utf8');
        } catch {
          return null;
        }
      };
      return {
        status: res.status,
        lines: stdout.split(/\r?\n/).filter((l) => l !== ''),
        md: read('locked-report.md'),
        json: read('locked-report.json'),
      };
    },
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
}

const notFound = (lns) => lns.filter((l) => l.includes('quote-not-found'));
const notices = (res) => JSON.parse(res.json).notices;

test('[R76-02] a quote 30 seconds from its record is found and prints no notice', () => {
  const f = makeFolder({ wrong: [{ time: '09:15:40', text: ASSISTANT_TEXT }] });
  try {
    const res = f.run();
    assert.ok(res.lines.some((l) => l.startsWith('skill-review: report locked:')), `no lock line: ${res.lines.join(' | ')}`);
    assert.equal(res.status, 0);
    assert.deepEqual(notFound(res.lines), []);
    assert.ok(!notices(res).some((n) => n.includes('quote-not-found')));
  } finally {
    f.cleanup();
  }
});

test('[R76-03] a quote not in the log prints a notice and stays in the locked report', () => {
  const f = makeFolder({ wrong: [{ time: '09:15:10', text: 'I never said that' }] });
  try {
    const res = f.run();
    assert.ok(!res.lines.some((l) => l.startsWith('notice:')), res.lines.join(' | '));
    assert.ok(notices(res).includes('notice: quote-not-found: W1 09:15:10'));
    assert.ok(res.md.includes('I never said that'));
  } finally {
    f.cleanup();
  }
});

test('[R76-04] a well quote more than 60 seconds from its record prints a notice', () => {
  const f = makeFolder({ well: [{ time: '09:16:30', text: USER_TEXT }] });
  try {
    const res = f.run();
    assert.ok(!res.lines.some((l) => l.startsWith('notice:')), res.lines.join(' | '));
    assert.ok(notices(res).includes('notice: quote-not-found: well 1 09:16:30'));
  } finally {
    f.cleanup();
  }
});

test('[Q-quote-accuracy-01] of 3 quotes, only the invented one is named', () => {
  const f = makeFolder({
    wrong: [
      { time: '09:15:10', text: ASSISTANT_TEXT },
      { time: '09:14:03', text: 'we agreed to delete everything' },
    ],
    well: [{ time: '09:14:03', text: USER_TEXT }],
  });
  try {
    const res = f.run();
    assert.ok(res.lines.some((l) => l.startsWith('skill-review: report locked:')), res.lines.join(' | '));
    assert.deepEqual(notFound(res.lines), []);
    assert.deepEqual(notices(res).filter((n) => n.includes('quote-not-found')), ['notice: quote-not-found: W1 09:14:03']);
  } finally {
    f.cleanup();
  }
});

test('[R76-05] a quote found only in a Claude Code subagent file prints no notice', () => {
  const f = makeFolder({ claude: true, wrong: [{ time: '09:15:10', text: ASSISTANT_TEXT }] });
  try {
    const res = f.run();
    assert.ok(res.lines.some((l) => l.startsWith('skill-review: report locked:')), `no lock line: ${res.lines.join(' | ')}`);
    assert.equal(res.status, 0);
    assert.deepEqual(notFound(res.lines), []);
    assert.ok(!notices(res).some((n) => n.includes('quote-not-found')));
  } finally {
    f.cleanup();
  }
});
