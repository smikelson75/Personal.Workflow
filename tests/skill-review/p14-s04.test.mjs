// P14 S04: no `notice:` line prints during a run; a missing Conversation Log prints one plain line;
// every notice reaches `## Notices` of the draft and the written Executive Summary.
// Black box: the CLI as a child process, plus the skill text by marker.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const SKILL = join(repoRoot, '.github', 'skills', 'skill-review', 'SKILL.md');
const POOL_NOW = '2026-11-30T14:00:00Z';
const DRAFT_NOW = '2026-11-30T14:05:00Z';
const APPROVE_NOW = '2026-11-30T14:20:00Z';
const ID = 'conv-1';
const BLIND = { time: '09:15:10', text: 'I will rewrite the file now' };
const BLIND_SECRET = { time: '09:21:00', text: 'Set token=abcd1234efgh5678 first' };
const RECHECK_SECRET = { time: '09:22:00', text: 'Then key=zyxw9876vuts5432 again' };
const FIX = { fixType: 'clarified rule', fixReason: 'No check can read intent.' };
// One sentence of 26 words: over the STE limit of 25.
const FIX_26 =
  'A script cannot find this fault because a person must compare every saved choice with each later reply and judge whether both still share one purpose.';
const STATEMENT = 'the assistant rewrote a page nobody asked about';

const missingLine = (harness) => `No ${harness} Conversation Log for this Project Repo.`;

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const putJson = (file, value) => put(file, `${JSON.stringify(value, null, 2)}\n`);
const getJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const jsonl = (rows) => `${rows.map((r) => JSON.stringify(r)).join('\n')}\n`;
const linesOf = (text) => text.split(/\r?\n/).filter((l) => l !== '');
const noticeLines = (lines) => lines.filter((l) => l.startsWith('notice:'));

function assertNoNotice(res, what) {
  assert.deepEqual(noticeLines(res.lines), [], `${what} printed a notice:\n${res.text}`);
}

// The lines under `## Notices` of a draft or summary, without a list marker; empty when there is no such section.
function notices(text) {
  const all = text.split(/\r?\n/);
  const at = all.indexOf('## Notices');
  if (at < 0) return [];
  const out = [];
  for (let i = at + 1; i < all.length && !all[i].startsWith('## '); i++) {
    if (all[i] !== '') out.push(all[i].replace(/^- /, ''));
  }
  return out;
}

const emptyRecord = () => ({
  format: 2,
  deep: {},
  handoffs: [],
  observations: [],
  causes: [],
  installs: [],
  nextObservation: 1,
  nextCause: 1,
});

// A Cause of an earlier Deep Review of `incubate`, with its stored Observations.
function known(id, step, observationIds) {
  const observations = observationIds.map((oid) => ({
    id: oid,
    skill: 'incubate',
    harness: 'Copilot CLI',
    conversation: `old-${oid}`,
    time: '10:00:00',
    position: 3,
    agentLog: null,
    description: 'The skill left out a needed step.',
    outcomes: [{ impact: 'Medium', outcome: 'The Developer added the step by hand.', reason: 'The step was skipped.' }],
    impact: 'Medium',
    kind: 'rule adherence',
    missLabel: null,
    efficiency: null,
    side: null,
    handoff: null,
    askingSkill: null,
    area: [],
    causes: [id],
    recordedAt: '2026-11-26T11:00:00.000Z',
  }));
  const cause = {
    id,
    part: 'incubate',
    step,
    description: `The ${step.toLowerCase()} rule lets the skill end too early.`,
    state: 'watching',
    impact: 'Medium',
    observations: observationIds,
    outcome: 'part change',
    outcomeReason: null,
    ...FIX,
    dismissed: null,
    answers: observations.map((o) => ({
      conversation: `Copilot CLI:${o.conversation}`,
      answer: 'seen',
      at: '2026-11-26T11:00:00.000Z',
    })),
    changeCommit: null,
    trackerCommitAt: null,
    confidence: null,
    chances: [],
    fixes: [],
    gapArea: null,
    follows: null,
  };
  return { cause, observations };
}

// A format 2 Review Record holding the Causes, their Observations, and every `deep` mark they need.
function recordWith(entries) {
  const causes = entries.map((e) => e.cause);
  const observations = entries.flatMap((e) => e.observations);
  const deep = {};
  for (const o of observations) {
    deep[o.skill] ??= {};
    deep[o.skill][`${o.harness}:${o.conversation}`] = { date: '2026-11-26', path: null };
  }
  const next = (list) => Math.max(0, ...list.map((x) => Number(x.id.slice(1)))) + 1;
  return { ...emptyRecord(), deep, observations, causes, nextObservation: next(observations), nextCause: next(causes) };
}

const seen = (id, quote) => ({
  id,
  answer: 'seen',
  quote,
  outcome: { impact: 'Medium', outcome: 'The Developer ran the check by hand.', reason: 'The check was skipped.' },
  extraSpend: null,
});

function wentWrong(quotes) {
  return {
    behavior: 'The skill rewrote the file.',
    outcomes: [{ impact: 'High', outcome: 'The Developer redid the work.', reason: 'The layout was lost.' }],
    quotes,
    rule: { file: 'SKILL.md', rule: 'Keep the layout.' },
    extraSpend: null,
    causes: [{ part: 'incubate', step: 'Step 3', sentence: 'The step does not say to keep the layout.' }],
    area: [],
    change: 'Ask before rewriting.',
    kind: 'token cost',
  };
}

const reportOf = (quotes = [BLIND]) => ({
  wentWrong: [wentWrong(quotes)],
  wentWell: [],
  notChecked: [],
  verdict: 'One problem found.',
});

// A Home Repo, a Project Repo `Sched`, and the Harness homes.
//   copilot: 'incubate' (one idle Conversation `conv-1` that used incubate), 'other' (one that used no known skill), 'none'.
//   claude: one old filler Claude Code Conversation, or none.
//   manifest: a workflow version in the Home Repo with no install record.
function makeFixture(t, { copilot = 'incubate', claude = false, manifest = null, record = emptyRecord(), extraEvents = [] } = {}) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p14s04-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, 'home');
  const proj = join(root, 'Sched');
  const copilotHome = join(root, 'copilot');
  const claudeHome = join(root, 'claude');
  const gitConfig = join(root, 'gitconfig');
  put(gitConfig, '');
  mkdirSync(join(copilotHome, 'session-state'), { recursive: true });
  mkdirSync(join(claudeHome, 'projects'), { recursive: true });

  const env = {};
  for (const [name, value] of Object.entries(process.env)) {
    const upper = name.toUpperCase();
    if (upper !== 'WORKFLOW_HOME' && !upper.startsWith('SKILL_REVIEW_') && !upper.startsWith('GIT_')) env[name] = value;
  }
  Object.assign(env, {
    TZ: 'UTC',
    WORKFLOW_HOME: home,
    SKILL_REVIEW_COPILOT_HOME: copilotHome,
    SKILL_REVIEW_CLAUDE_HOME: claudeHome,
    GIT_CONFIG_GLOBAL: gitConfig,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 't',
    GIT_AUTHOR_EMAIL: 't@t',
    GIT_COMMITTER_NAME: 't',
    GIT_COMMITTER_EMAIL: 't@t',
  });

  const git = (cwd, ...args) => {
    const res = spawnSync('git', args, { cwd, encoding: 'utf8', env });
    assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
    return res.stdout;
  };

  put(join(home, '.claude', 'skills', 'incubate', 'SKILL.md'), '# incubate\n');
  putJson(join(home, 'skill-review', 'review-record.json'), record);
  put(join(proj, 'README.md'), 'Sched\n');
  for (const repo of [home, proj]) {
    git(repo, 'init', '-b', 'main');
    git(repo, 'config', 'core.autocrlf', 'false');
    git(repo, 'add', '-A');
    git(repo, 'commit', '-m', 'init');
  }
  if (manifest) putJson(join(home, '.git', 'personal-workflow', 'manifest.json'), { version: manifest });

  if (copilot !== 'none') {
    const skill = copilot === 'incubate' ? 'incubate' : 'not-a-known-skill';
    const at = (clock) => `2026-11-29T${clock}Z`;
    const rows = [
      ['09:14:00', 'session.start', { sessionId: ID, context: { cwd: proj } }],
      ['09:14:03', 'user.message', { content: 'please keep the old layout' }],
      ['09:14:05', 'skill.invoked', { name: skill }],
      ['09:15:10', 'assistant.message', { content: BLIND.text }],
      ['09:21:00', 'assistant.message', { content: BLIND_SECRET.text }],
      ['09:22:00', 'assistant.message', { content: RECHECK_SECRET.text }],
      ...extraEvents.map(([clock, type, data]) => [clock, type, data]),
    ];
    put(
      join(copilotHome, 'session-state', ID, 'events.jsonl'),
      jsonl(rows.map(([clock, type, data], i) => ({ type, data, id: `e${i + 1}`, timestamp: at(clock), parentId: null }))),
    );
  }
  if (claude) {
    const base = { cwd: proj, sessionId: 'filler-claude', timestamp: '2026-11-20T08:00:00.000Z' };
    put(
      join(claudeHome, 'projects', 'folder', 'filler-claude.jsonl'),
      jsonl([
        { type: 'system', ...base },
        { type: 'user', ...base, message: { role: 'user', content: 'ok' } },
        { type: 'assistant', ...base, message: { role: 'assistant', content: [{ type: 'text', text: 'done' }] } },
      ]),
    );
  }

  const poolFile = join(root, 'run', 'pool.json');
  const dir = join(root, 'run', 'input');
  const searchDir = join(root, 'run', 'search');
  const summariesDir = join(home, 'skill-review', 'summaries');

  const cli = (now, ...args) => {
    const res = spawnSync(process.execPath, [CLI, ...args], { cwd: proj, env: { ...env, SKILL_REVIEW_NOW: now }, encoding: 'utf8' });
    const stdout = res.stdout ?? '';
    return { status: res.status, stdout, lines: linesOf(stdout), text: `exit ${res.status}\n${stdout}${res.stderr ?? ''}` };
  };
  const must = (res, what) => {
    assert.equal(res.status, 0, `fixture: ${what} failed: ${res.text}`);
    return res;
  };

  // One run from `pool` up to and including the stage `until`; every command must exit 0.
  const flow = ({ until = 'approve', report = reportOf(), answers = [], matches, rewrites = null } = {}) => {
    const order = ['pool', 'review-input', 'lock', 'recheck-lock', 'observation-review', 'approve'];
    const out = {};
    const done = (stage) => order.indexOf(stage) >= order.indexOf(until);

    out.pool = must(cli(POOL_NOW, 'pool', 'incubate', '--out', poolFile), 'pool');
    if (done('pool') && until === 'pool') return out;
    const { entries } = getJson(poolFile);
    const number = Object.keys(entries).find((n) => entries[n].id === ID);
    assert.ok(number, `fixture: ${ID} is in the Pool`);
    out.pick = must(cli(POOL_NOW, 'pick', 'incubate', number, '--pool', poolFile), 'pick');
    out.reviewInput = must(cli(POOL_NOW, 'review-input', 'incubate', 'copilot', ID, '--out', dir), 'review-input');
    if (until === 'review-input') return out;
    putJson(join(dir, 'report.json'), report);
    out.lock = must(cli(POOL_NOW, 'lock', dir), 'lock');
    if (until === 'lock') return out;
    out.recheck = must(cli(POOL_NOW, 'recheck', dir), 'recheck');
    const asked = getJson(join(dir, 'recheck-questions.json')).asked.map((c) => c.id);
    assert.deepEqual(asked, answers.map((a) => a.id), 'fixture: the Causes the Recheck asks about');
    if (answers.length) {
      putJson(join(dir, 'recheck-answers.json'), { answers });
      out.recheckLock = must(cli(POOL_NOW, 'recheck-lock', dir), 'recheck-lock');
    }
    putJson(join(dir, 'matches.json'), matches ?? { causes: { 'W1.1': { match: 'new', outcome: 'part change', ...FIX } }, gaps: {} });
    const review = ['observation-review', dir, '--pool', poolFile, ...(rewrites === null ? [] : ['--rewrites', String(rewrites)])];
    out.review = must(cli(DRAFT_NOW, ...review), 'observation-review');
    out.draft = () => readFileSync(join(dir, 'summary-draft.md'), 'utf8');
    if (until === 'observation-review') return out;
    out.approve = must(cli(APPROVE_NOW, 'approve', dir), 'approve');
    out.summary = () => {
      const files = readdirSync(summariesDir);
      assert.equal(files.length, 1, `one summary file: ${files.join(', ')}`);
      return readFileSync(join(summariesDir, files[0]), 'utf8');
    };
    return out;
  };

  // search-input, the subagent's search-result.json, then search-show.
  const search = (candidates) => {
    must(cli(POOL_NOW, 'search-input', 'incubate', STATEMENT, '--out', searchDir), 'search-input');
    putJson(join(searchDir, 'search-result.json'), { candidates });
    return cli(DRAFT_NOW, 'search-show', searchDir, '--out', poolFile);
  };

  return { poolFile, dir, cli, flow, search };
}

test('[R114-01] a missing Claude Code log prints one plain line, keeps the notice in the pool file, and the draft lists it', (t) => {
  const f = makeFixture(t);
  const out = f.flow({ until: 'observation-review' });

  assertNoNotice(out.pool, 'pool');
  assert.equal(out.pool.lines[0], missingLine('Claude Code'), out.pool.text);
  assert.ok(getJson(f.poolFile).notices.includes('notice: no-conversation-log: Claude Code'), JSON.stringify(getJson(f.poolFile).notices));
  assert.ok(notices(out.draft()).includes('notice: no-conversation-log: Claude Code'), out.draft());
});

test('[R114-02] an install version with no install record prints no line and the written Executive Summary lists it', (t) => {
  const f = makeFixture(t, { claude: true, manifest: '7e8d9f0' });
  const out = f.flow();

  assert.deepEqual(out.pool.lines.filter((l) => l.includes('unrecorded-install')), [], out.pool.text);
  assertNoNotice(out.pool, 'pool');
  assert.ok(notices(out.summary()).includes('notice: unrecorded-install: 7e8d9f0'), out.summary());
});

test('[R114-03] a missing Claude Code log and an empty incubate Pool print the plain line, then nothing to review', (t) => {
  const f = makeFixture(t, { copilot: 'other' });
  const res = f.cli(POOL_NOW, 'pool', 'incubate', '--out', f.poolFile);

  assert.equal(res.status, 0, res.text);
  assert.deepEqual(res.lines, [missingLine('Claude Code'), 'skill-review: nothing to review for incubate']);
});

test('[R114-04] a missing Copilot CLI log makes the first pool line the plain line', (t) => {
  const f = makeFixture(t, { copilot: 'none', claude: true });
  const res = f.cli(POOL_NOW, 'pool');

  assert.equal(res.status, 0, res.text);
  assert.equal(res.lines[0], missingLine('Copilot CLI'), res.text);
  assertNoNotice(res, 'pool');
});

test('[R114-05] search-show with a missing Claude Code log starts with the plain line and prints no notice', (t) => {
  const f = makeFixture(t);
  const res = f.search([{ ref: 'K1', reason: 'It changed a page without a request.' }]);

  assert.equal(res.status, 0, res.text);
  assert.equal(res.lines[0], missingLine('Claude Code'), res.text);
  assertNoNotice(res, 'search-show');
});

test('[R114-06] a locked quote not in the log prints no notice on lock and the draft lists it', (t) => {
  const f = makeFixture(t, { claude: true });
  const out = f.flow({ until: 'observation-review', report: reportOf([{ time: '09:15:10', text: 'I never said that' }]) });

  assertNoNotice(out.lock, 'lock');
  assert.ok(notices(out.draft()).includes('notice: quote-not-found: W1 09:15:10'), out.draft());
});

test('[R114-07] a Recheck answer quoting a secret prints no notice on recheck-lock and the draft lists it', (t) => {
  const f = makeFixture(t, { claude: true, record: recordWith([known('C10', 'Step 4', ['O01'])]) });
  const out = f.flow({ until: 'observation-review', answers: [seen('C10', RECHECK_SECRET)] });

  assert.ok(out.recheckLock.lines.includes('C10: seen'), out.recheckLock.text);
  assertNoNotice(out.recheckLock, 'recheck-lock');
  assert.ok(notices(out.draft()).includes('notice: secret-removed: 1 quotes'), out.draft());
});

test('[R114-08] a search reason quote not in the log prints no notice and the pool file holds it', (t) => {
  const f = makeFixture(t, { claude: true });
  const res = f.search([{ ref: 'K1', reason: 'It changed a page without a request.', quote: { time: '09:25:10', text: BLIND.text } }]);

  assert.equal(res.status, 0, res.text);
  assertNoNotice(res, 'search-show');
  assert.ok(getJson(f.poolFile).notices.includes('notice: quote-not-found: K1 09:25:10'), JSON.stringify(getJson(f.poolFile).notices));
});

test('[R114-09] approve with no reviewer log prints no notice', (t) => {
  const f = makeFixture(t, { claude: true });
  const out = f.flow();

  assertNoNotice(out.approve, 'approve');
  assert.ok(out.approve.lines.some((l) => l.startsWith('skill-review: Executive Summary: ')), out.approve.text);
});

test('[R60-53] text that still fails the STE check at --rewrites 3 is listed as ste-check-failed under Notices', (t) => {
  const f = makeFixture(t, { claude: true });
  const out = f.flow({
    until: 'observation-review',
    rewrites: 3,
    matches: { causes: { 'W1.1': { match: 'new', outcome: 'part change', fixType: 'clarified rule', fixReason: FIX_26 } }, gaps: {} },
  });

  assert.ok(notices(out.draft()).includes('notice: ste-check-failed: 1 sentences'), out.draft());
});

test('[R114-10] the skill text says no notice line prints and no longer says to show every notice line', () => {
  const text = readFileSync(SKILL, 'utf8');
  assert.ok(!text.includes('Show every `notice:` line'), 'the old rule stands');
  assert.ok(text.includes('No `notice:` line prints during a run.'), 'the new rule is missing');
});

test('[R102-08] skill section 2 names the missing-log line in its printed lines to show and no notices', () => {
  const parts = readFileSync(SKILL, 'utf8').split(/^## /m).slice(1);
  const section = parts.find((p) => p.startsWith('2. '));
  assert.ok(section, 'SKILL.md has section 2');
  assert.ok(section.includes('No <Harness> Conversation Log for this Project Repo.'), section);
  assert.ok(!/notice/i.test(section), section);
});

test('[Q-quiet-run-01] a full run with a missing log, an unrecorded install, an unknown Record Type, a secret, and an unfound quote prints no notice', (t) => {
  const f = makeFixture(t, {
    manifest: '7e8d9f0',
    record: recordWith([known('C10', 'Step 4', ['O01'])]),
    extraEvents: [['09:23:00', 'mystery.event', {}]],
  });
  const out = f.flow({
    report: reportOf([BLIND_SECRET, { time: '09:15:10', text: 'I never said that' }]),
    answers: [seen('C10', RECHECK_SECRET)],
  });

  const commands = {
    pool: out.pool,
    'review-input': out.reviewInput,
    lock: out.lock,
    recheck: out.recheck,
    'recheck-lock': out.recheckLock,
    'observation-review': out.review,
    approve: out.approve,
  };
  for (const [name, res] of Object.entries(commands)) assertNoNotice(res, name);
  const plain = Object.values(out)
    .filter((r) => r && typeof r === 'object' && Array.isArray(r.lines))
    .flatMap((r) => r.lines)
    .filter((l) => l === missingLine('Claude Code'));
  assert.equal(plain.length, 1, 'one missing-log line in the whole run');
  assert.equal(out.pool.lines[0], missingLine('Claude Code'), out.pool.text);

  const listed = notices(out.summary());
  for (const n of [
    'notice: no-conversation-log: Claude Code',
    'notice: unrecorded-install: 7e8d9f0',
    'notice: quote-not-found: W1 09:15:10',
  ]) {
    assert.ok(listed.includes(n), `${n} missing from Notices:\n${listed.join('\n')}`);
  }
  assert.ok(listed.some((l) => l.startsWith('notice: secret-removed: ')), listed.join('\n'));
});
