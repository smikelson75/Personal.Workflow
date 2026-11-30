import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-30T14:05:00Z';
const USER_TEXT = 'please keep the old layout';
const ASSISTANT_TEXT = 'I will rewrite the file now';
// `<N>`: a sentence in the Conversation Log.
const N = 'The scheduler must keep every saved booking when the weekly import runs again.';
// Copies the 8 consecutive words "keep every saved booking when the weekly import" of <N>.
const COPIES_8 = 'The skill dropped this need: keep every saved booking when the weekly import.';
// Copies only the 7 consecutive words "keep every saved booking when the weekly" of <N>.
const COPIES_7 = 'The skill dropped this need: keep every saved booking when the weekly sync.';
const REWRITTEN = 'The skill dropped the rule about saved bookings.';
const LOG_ONLY = 'Xk29QmLp83Zt';
const MODEL = 'claude-sonnet-5-5';
const ARTIFACT = '.workflow/sessions/context-1.md';
const DRAFTS = ['summary-draft.md', 'review-draft.json', 'ledger-draft.md'];
const LOCKED = ['locked-report.md', 'locked-report.json'];
const FIX = { fixType: 'clarified rule', fixReason: 'No check can read intent.' };
const NEW = { match: 'new', outcome: 'part change', ...FIX };
const TRACE = { part: 'incubate', step: 'Step 3', sentence: 'The step does not say to keep the layout.' };

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const putJson = (file, value) => put(file, JSON.stringify(value, null, 2) + '\n');

function git(cwd, ...args) {
  const res = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout;
}

// Every file under `dir` (git internals left out) as relative path -> base64 content.
function snapshot(dir) {
  const out = {};
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (e.name === '.git') continue;
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else out[relative(dir, p).replaceAll('\\', '/')] = readFileSync(p).toString('base64');
    }
  };
  walk(dir);
  return out;
}

// One valid What-went-wrong entry with a health kind, traced to one Cause.
function entry({ impact = 'High', cause = TRACE } = {}) {
  return {
    behavior: 'The skill rewrote the file.',
    outcomes: [{ impact, outcome: 'The Developer redid the work.', reason: 'The layout was lost.' }],
    quotes: [{ time: '09:15:10', text: ASSISTANT_TEXT }],
    rule: { file: 'SKILL.md', rule: 'Keep the layout.' },
    extraSpend: null,
    causes: [cause],
    area: [],
    change: 'Ask before rewriting.',
    kind: 'token cost',
  };
}

// A requirements miss: it has no Cause, so its Observation description shows in the Review Record view.
function miss(behavior) {
  const { kind, ...rest } = entry();
  return { ...rest, behavior, causes: [], area: ['5: inputs'], missLabel: 'requirements miss', handoff: ARTIFACT };
}

// `<F>`: <home> with a format 2 record, <proj> folder `Sched`, and an input folder locked by the real `lock`
// command for Copilot Conversation `conv-1`, with an empty Recheck and a matches.json.
function makeFixture({ wrong, matches = {}, record = {}, areas = true }) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p10s18-')));
  const home = join(root, 'home');
  const proj = join(root, 'Sched');
  const dir = join(root, 'input');
  const copilot = join(root, 'copilot');
  const claude = join(root, 'claude');

  put(join(home, '.claude', 'skills', 'incubate', 'SKILL.md'), '# incubate\n');
  putJson(join(home, 'skill-review', 'review-record.json'), {
    format: 2,
    deep: {},
    handoffs: [],
    observations: [],
    causes: [],
    installs: [],
    nextObservation: 1,
    nextCause: 1,
    ...record,
  });
  put(join(proj, 'README.md'), 'proj\n');
  for (const repo of [home, proj]) {
    git(repo, 'init', '-b', 'main');
    git(repo, 'config', 'core.autocrlf', 'false');
    git(repo, 'add', '-A');
    git(repo, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-m', 'init');
  }
  mkdirSync(copilot, { recursive: true });
  mkdirSync(claude, { recursive: true });

  const log = join(root, 'log', 'events.jsonl');
  const rows = [
    ['session.start', { sessionId: 'conv-1', selectedModel: MODEL, context: { cwd: proj } }, '2026-11-29T09:14:00Z'],
    ['user.message', { content: USER_TEXT }, '2026-11-29T09:14:03Z'],
    ['skill.invoked', { name: 'incubate', content: '# incubate\n' }, '2026-11-29T09:14:05Z'],
    ['assistant.message', { content: ASSISTANT_TEXT }, '2026-11-29T09:15:10Z'],
    ['assistant.message', { content: N }, '2026-11-29T09:16:00Z'],
    ['assistant.message', { content: `The build key ${LOG_ONLY} failed today.` }, '2026-11-29T09:17:00Z'],
  ];
  put(
    log,
    `${rows.map(([type, data, timestamp], i) => JSON.stringify({ type, data, id: `e${i + 1}`, timestamp, parentId: null })).join('\n')}\n`,
  );
  putJson(join(dir, 'meta.json'), {
    skill: 'incubate',
    harness: 'Copilot CLI',
    conversation: 'conv-1',
    projectRoot: proj,
    start: '2026-11-29T09:14:00Z',
    skillVersion: 'c1c1c1c',
    logFiles: [log],
    handoffs: [{ writingSkill: 'brain-storm', artifact: ARTIFACT, commit: '0123456789abcdef0123456789abcdef01234567' }],
  });
  if (areas) put(join(dir, 'areas.md'), `## ${ARTIFACT}\n\n- 5: inputs\n`);
  put(join(dir, 'transcript.md'), '# Conversation\n');
  put(join(dir, 'skill.md'), '# incubate\n');
  put(join(dir, 'user-interaction.md'), '');
  put(join(dir, 'impact-rules.md'), '- Critical: x\n');
  putJson(join(dir, 'report.json'), { wentWrong: wrong, wentWell: [], notChecked: [], verdict: 'The review is complete.' });

  const env = {
    ...process.env,
    TZ: 'UTC',
    WORKFLOW_HOME: home,
    SKILL_REVIEW_NOW: NOW,
    SKILL_REVIEW_COPILOT_HOME: copilot,
    SKILL_REVIEW_CLAUDE_HOME: claude,
  };
  const cli = (command, ...extra) => {
    const res = spawnSync(process.execPath, [CLI, command, dir, ...extra], { cwd: proj, env, encoding: 'utf8' });
    const stdout = res.stdout ?? '';
    return {
      status: res.status,
      lines: stdout.split(/\r?\n/).filter((l) => l !== ''),
      output: `exit ${res.status}\n${stdout}${res.stderr ?? ''}`,
    };
  };

  const locked = cli('lock');
  assert.equal(locked.status, 0, `fixture lock failed: ${locked.output}`);
  putJson(join(dir, 'recheck-questions.json'), { asked: [], notAsked: [] });
  putJson(join(dir, 'matches.json'), { causes: matches, gaps: {} });

  const read = (name) => readFileSync(join(dir, name), 'utf8');
  return {
    home,
    dir,
    read,
    review: (...extra) => cli('observation-review', ...extra),
    draftRecord: () => JSON.parse(read('review-draft.json')).record,
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
}

function withFixture(options, body) {
  const f = makeFixture(options);
  try {
    body(f);
  } finally {
    f.cleanup();
  }
}

// Runs observation-review and asserts it fails with exit 1, writes no draft file, and changes neither the
// locked files nor <home>. Returns the stdout lines.
function failedReview(f) {
  const home = snapshot(f.home);
  const locked = LOCKED.map(f.read);
  const res = f.review();
  assert.equal(res.status, 1, res.output);
  for (const name of DRAFTS) assert.ok(!existsSync(join(f.dir, name)), `${name} must not exist\n${res.output}`);
  assert.deepEqual(LOCKED.map(f.read), locked);
  assert.deepEqual(snapshot(f.home), home);
  return res.lines;
}

function passedReview(f) {
  const res = f.review();
  assert.equal(res.status, 0, res.output);
  for (const name of DRAFTS) assert.ok(existsSync(join(f.dir, name)), `${name} must exist\n${res.output}`);
  return res;
}

// The 8 consecutive log words of <N> that COPIES_8 also copies.
const RUN_8 = 'keep every saved booking when the weekly import';

test('[Q-privacy-08] a Cause step copying 8 consecutive log words is review-invalid and writes no draft', () => {
  const cause = { ...TRACE, step: COPIES_8 };
  withFixture({ wrong: [entry({ cause })], matches: { 'W1.1': NEW } }, (f) => {
    assert.deepEqual(failedReview(f), ['skill-review: review-invalid: privacy C01 step: copies Conversation Log text']);
  });
});

test('[Q-privacy-09] a Cause part holding a secret-shaped string from the log is review-invalid', () => {
  const cause = { ...TRACE, part: LOG_ONLY };
  withFixture({ wrong: [entry({ cause })], matches: { 'W1.1': NEW } }, (f) => {
    const lines = failedReview(f);
    assert.equal(lines.length, 1, lines.join('\n'));
    assert.match(lines[0], /^skill-review: review-invalid: privacy C01 part: \S/);
  });
});

test('[Q-privacy-10] rewrites.json replaces a copied Cause step in the draft record and the view', () => {
  const cause = { ...TRACE, step: COPIES_8 };
  withFixture({ wrong: [entry({ cause })], matches: { 'W1.1': NEW } }, (f) => {
    putJson(join(f.dir, 'rewrites.json'), { rewrites: [{ from: COPIES_8, to: 'Step 9' }] });
    passedReview(f);

    assert.equal(f.draftRecord().causes[0].step, 'Step 9');
    assert.ok(!JSON.stringify(f.draftRecord()).includes(RUN_8), f.read('review-draft.json'));
    const view = f.read('ledger-draft.md');
    assert.ok(view.includes('### C01 incubate Step 9'), view);
    assert.ok(!view.includes(RUN_8), view);
  });
});

test('[Q-privacy-11] an Area value copying 8 consecutive log words is review-invalid', () => {
  const wrong = [{ ...miss('The skill dropped a need.'), area: [`5: ${RUN_8}`] }];
  withFixture({ wrong, areas: false }, (f) => {
    assert.deepEqual(failedReview(f), ['skill-review: review-invalid: privacy O01 area.1: copies Conversation Log text']);
  });
});

// Runs observation-review with a pool file holding `notice`, and returns the draft summary.
function summaryWithNotice(f, notice) {
  const poolFile = join(f.dir, '..', 'pool.json');
  putJson(poolFile, {
    skill: 'incubate',
    entries: {},
    pool: [],
    notices: [notice],
    picked: { harness: 'Copilot CLI', id: 'conv-1', from: 'triage 2' },
  });
  const res = f.review('--pool', poolFile);
  assert.equal(res.status, 0, res.output);
  return f.read('summary-draft.md');
}

test('[R64-26] a secret in a pool notice is masked in the draft summary', () => {
  withFixture({ wrong: [entry()], matches: { 'W1.1': NEW } }, (f) => {
    const summary = summaryWithNotice(f, 'notice: unknown-record: Copilot CLI conv-9 line 2: type "token=abcd1234efgh5678"');

    assert.ok(summary.includes('token=[secret removed]'), summary);
    assert.ok(!summary.includes('abcd1234efgh5678'), summary);
  });
});

test('[R64-27] a line break in a pool notice cannot add a line to the draft summary', () => {
  withFixture({ wrong: [entry()], matches: { 'W1.1': NEW } }, (f) => {
    const summary = summaryWithNotice(f, 'notice: unknown-record: odd type\n## Injected');

    assert.ok(!summary.split('\n').includes('## Injected'), summary);
    assert.ok(summary.split('\n').includes('notice: unknown-record: odd type ## Injected'), summary);
  });
});
