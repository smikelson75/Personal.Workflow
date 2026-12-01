import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const SKILL = join(repoRoot, '.github', 'skills', 'skill-review', 'SKILL.md');

const linesOf = (text) => text.split(/\r?\n/).filter((l) => l !== '');

// The text of the SKILL.md section whose heading starts `## <n>.`.
function section(n) {
  const parts = readFileSync(SKILL, 'utf8').split(/^## /m).slice(1);
  const found = parts.find((p) => p.startsWith(`${n}. `));
  assert.ok(found, `SKILL.md has section ${n}`);
  return found;
}

const ASK_SORT = 'Which Conversation? Answer with a number, R, or none.';
const ASK_SEARCH = 'Which Conversation? Answer with a number or none.';
const NO_ASK = 'Do not call AskUserQuestion or ask_user for the pick';
const NO_DEFAULT = 'Do not name a default, recommended, or suggested entry';

function fixture(t, search) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p13s07-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, 'home');
  const proj = join(root, 'Sched');
  const poolFile = join(root, 'pool.json');
  mkdirSync(join(home, '.claude', 'skills', 'incubate'), { recursive: true });
  writeFileSync(join(home, '.claude', 'skills', 'incubate', 'SKILL.md'), '# incubate\n');
  mkdirSync(proj, { recursive: true });
  spawnSync('git', ['init', '-b', 'main'], { cwd: proj, encoding: 'utf8' });
  const pool = {
    skill: 'incubate',
    entries: { 1: { harness: 'Copilot CLI', id: 'conv-1' }, 2: { harness: 'Copilot CLI', id: 'conv-2' } },
    pool: search ? [] : [{ harness: 'Copilot CLI', id: 'conv-1', text: 'entry one' }],
    notices: [],
    ...(search ? { search: { dir: join(root, 'search'), spend: { tokens: 1000, minutes: 2 } } } : {}),
  };
  writeFileSync(poolFile, `${JSON.stringify(pool, null, 2)}\n`);
  const env = {};
  for (const [name, value] of Object.entries(process.env)) {
    const upper = name.toUpperCase();
    if (upper !== 'WORKFLOW_HOME' && !upper.startsWith('SKILL_REVIEW_')) env[name] = value;
  }
  Object.assign(env, { TZ: 'UTC', WORKFLOW_HOME: home, SKILL_REVIEW_NOW: '2026-11-30T14:05:00Z' });
  const pick = (answer) => {
    const res = spawnSync(process.execPath, [CLI, 'pick', 'incubate', answer, '--pool', poolFile], { cwd: proj, encoding: 'utf8', env });
    return { status: res.status, lines: linesOf(res.stdout ?? '') };
  };
  return { poolFile, pick };
}

test('[R102-01] skill section 2 holds the triage question and shows every printed line unchanged in its own message', () => {
  const s = section(2);
  assert.ok(s.includes(ASK_SORT), 'section 2 holds the exact question');
  assert.match(s, /every line `pool` printed in your own message as plain text, unchanged and in order/);
});

test('[R102-02] skill section 8 holds the search question and shows every printed line unchanged in its own message', () => {
  const s = section(8);
  assert.ok(s.includes(ASK_SEARCH), 'section 8 holds the exact question');
  assert.match(s, /every line `search-show` printed in your own message as plain text, unchanged and in order/);
});

test('[R102-03] skill text forbids question-form calls and named defaults for the pick', () => {
  for (const n of [2, 8]) {
    assert.ok(section(n).includes(NO_ASK), `section ${n} holds the no-question-call rule`);
    assert.ok(section(n).includes(NO_DEFAULT), `section ${n} holds the no-default rule`);
  }
});

test('[R102-04] skill section 8 shows the candidates and asks no question when every candidate is deep', () => {
  assert.match(section(8), /show the candidates and ask no question/);
});

test('[R102-05] pick with a bad answer on a triage pool prints the R74 prompt and writes nothing', (t) => {
  const fx = fixture(t, false);
  const before = readFileSync(fx.poolFile, 'utf8');
  const res = fx.pick('7');
  assert.deepEqual(res.lines, ['Answer with a number, R, or none.']);
  assert.equal(res.status, 1);
  assert.equal(readFileSync(fx.poolFile, 'utf8'), before);
});

test('[R102-06] pick with R on a search pool prints the R79 prompt and writes nothing', (t) => {
  const fx = fixture(t, true);
  const before = readFileSync(fx.poolFile, 'utf8');
  const res = fx.pick('R');
  assert.deepEqual(res.lines, ['Answer with a number or none.']);
  assert.equal(res.status, 1);
  assert.equal(readFileSync(fx.poolFile, 'utf8'), before);
});

test('[R102-07] skill section 2 shows the printed Answer line and waits for a new answer', () => {
  const s = section(2);
  assert.match(s, /`Answer with \.\.\.`/);
  assert.match(s, /show it and wait for a new answer/);
});

test('[R105-08] Recheck and follow-up steps never name a model or effort to the reviewer', () => {
  const sentence = 'Never name a model or a reasoning effort to the reviewer';
  assert.ok(section(4).includes(sentence), 'section 4');
  assert.ok(section(6).includes(sentence), 'section 6');
});
