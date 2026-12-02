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
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p15s02-')));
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
const OPEN = { type: 'assistant', message: { id: 'msg_0', role: 'assistant', content: [{ type: 'tool_use', id: 'toolu_1', name: 'Skill', input: { skill: 'incubate' } }] } };
const cmd = (name, args) => `<command-name>/${name}</command-name>\n<command-message>${name}</command-message>\n<command-args>${args}</command-args>`;
const out = (text) => `<local-command-stdout>${text}</local-command-stdout>`;
const reply = (text) => ({
  type: 'assistant',
  message: { id: 'msg_x', role: 'assistant', content: [{ type: 'text', text }] },
});
const lines = (t) => t.split(/\r?\n/);

function run(id, rows) {
  const fx = makeFixture();
  fx.claudeLog(id, [[0, OPEN], ...rows.map((r, i) => [i + 1, r]), [rows.length + 1, reply('plain closing reply')]]);
  fx.reviewInput('claude', id);
  return fx;
}

function noLineHolds(fx, bads) {
  const t = fx.transcript();
  assert.ok(t.includes('plain closing reply'), t);
  for (const l of lines(t)) for (const bad of bads) assert.ok(!l.includes(bad), `line holds ${bad}: ${l}`);
  for (const [name, text] of fx.allFiles()) {
    for (const bad of bads) assert.ok(!text.includes(bad), `${name} holds ${bad}`);
  }
}

test('[R105-09] an /effort command and its reply leave no line in the input', () => {
  const fx = run('10509000-0000-4000-8000-000000000009', [
    userRec(cmd('effort', 'medium')),
    userRec(out('Set effort level to medium (saved as your default for new sessions): Balanced approach with standard implementation and testing')),
  ]);
  try {
    noLineHolds(fx, ['/effort', '<command-name>', 'Set effort level']);
  } finally {
    fx.cleanup();
  }
});

test('[R105-10] a /model command and its reply leave no line in the input', () => {
  const fx = run('10510000-0000-4000-8000-000000000010', [
    userRec(cmd('model', 'haiku')),
    userRec(out('Set model to Haiku 5.5')),
  ]);
  try {
    noLineHolds(fx, ['/model', 'haiku', 'Haiku 5.5']);
  } finally {
    fx.cleanup();
  }
});

test('[R105-11] a /fast command and its reply leave no line in the input', () => {
  const fx = run('10511000-0000-4000-8000-000000000011', [
    userRec(cmd('fast', '')),
    userRec(out('ZEBRA-FAST-REPLY')),
  ]);
  try {
    noLineHolds(fx, ['/fast', 'ZEBRA-FAST-REPLY']);
  } finally {
    fx.cleanup();
  }
});

test('[R105-12] output after a text-array command, an ignore record and two replies leaves no line', () => {
  const fx = run('10512000-0000-4000-8000-000000000012', [
    userRec([{ type: 'text', text: cmd('effort', 'high') }]),
    userRec('<local-command-stderr>ZEBRA-ERR</local-command-stderr>'),
    { type: 'file-history-snapshot', messageId: 'm1', snapshot: { messageId: 'm1', trackedFileBackups: {}, timestamp: at(START, 3) }, isSnapshotUpdate: false },
    userRec(out('ZEBRA-TWO')),
  ]);
  try {
    noLineHolds(fx, ['/effort', 'ZEBRA-ERR', 'ZEBRA-TWO']);
  } finally {
    fx.cleanup();
  }
});

test('[R105-13] a typed message after a /model command and its reply stays in the transcript', () => {
  const fx = run('10513000-0000-4000-8000-000000000013', [
    userRec(cmd('model', 'haiku')),
    userRec(out('Set model to Haiku 5.5')),
    userRec('use opus for the next part'),
  ]);
  try {
    const t = fx.transcript();
    assert.ok(lines(t).some((l) => l.includes('user: use opus for the next part')), t);
  } finally {
    fx.cleanup();
  }
});

test('[R105-14] a /help command and its reply stay in the transcript', () => {
  const fx = run('10514000-0000-4000-8000-000000000014', [
    userRec(cmd('help', '')),
    userRec(out('ZEBRA-HELP')),
  ]);
  try {
    const ls = lines(fx.transcript());
    assert.ok(ls.some((l) => l.includes('user:') && l.includes('/help')), ls.join('\n'));
    assert.ok(ls.some((l) => l.includes('ZEBRA-HELP')), ls.join('\n'));
  } finally {
    fx.cleanup();
  }
});
