import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { read, repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const SKILL = '.github/skills/skill-review/SKILL.md';
const NOW = '2026-11-30T15:00:00Z';
const DOCUMENT = 'docs/research/incubate-session-review.md';

// Document headings, without their `#` marks.
const H5 = 'Session 5 - onboard-project on the first model';
const H6 = 'Session 6 - onboard-project on the second model';

// Conversation IDs; a review names the first 8 characters.
const ID5 = '5e5e5e5e-1111-4aaa-8bbb-000000000005';
const ID6 = '6f6f6f6f-2222-4aaa-8bbb-000000000006';

// The one long assistant sentence of the first Conversation Log.
const REPLY = 'I will move every room booking into the new calendar before lunch today';

// Change to consider sentences.
const FIRST = 'Ask before you change the plan.';
const SECOND = 'Check the step before you continue.';
const TWO_SENTENCES = 'Ask before you change the plan. Check the step before you continue.';
// One sentence of 21 words.
const LONG = 'Ask the Developer about each part of the plan before you change any file that the plan already names in it.';
// Holds 8 consecutive words of REPLY: "move every room booking into the new calendar".
const COPIED = 'Do not move every room booking into the new calendar.';
const SECRET = 'sk-test-9f8e7d6c5b4a';

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const putJson = (file, value) => put(file, `${JSON.stringify(value, null, 2)}\n`);
const getJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const jsonl = (rows) => `${rows.map((r) => JSON.stringify(r)).join('\n')}\n`;

// Every file under `dir` outside `.git`, as relative path -> bytes.
function snapshot(dir) {
  const out = {};
  const walk = (abs, rel) => {
    for (const entry of readdirSync(abs, { withFileTypes: true })) {
      if (entry.name === '.git') continue;
      const childRel = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(join(abs, entry.name), childRel);
      else out[childRel] = readFileSync(join(abs, entry.name)).toString('base64');
    }
  };
  walk(dir, '');
  return out;
}

// A Copilot CLI Conversation of 2026-11-24 with one `incubate` use.
function copilotConversation(cwd) {
  const rows = [
    ['session.start', { sessionId: ID5, context: { cwd } }, '2026-11-24T01:25:44Z'],
    ['skill.invoked', { name: 'incubate' }, '2026-11-24T01:31:33Z'],
    ['user.message', { content: 'help me shape this idea' }, '2026-11-24T01:32:00Z'],
    ['assistant.message', { content: REPLY }, '2026-11-24T01:35:00Z'],
  ];
  return jsonl(rows.map(([type, data, timestamp], i) => ({ type, data, id: `e${i + 1}`, timestamp, parentId: null })));
}

// A Claude Code Conversation of 2026-11-24 with one `incubate` use.
function claudeConversation(cwd) {
  const base = { cwd, sessionId: ID6 };
  return jsonl([
    { ...base, type: 'user', uuid: 'u1', timestamp: '2026-11-24T02:38:00Z', message: { role: 'user', content: '<command-name>/incubate</command-name>' } },
    { ...base, type: 'user', uuid: 'u2', timestamp: '2026-11-24T02:39:00Z', message: { role: 'user', content: 'resume the onboarding note' } },
    {
      ...base,
      type: 'assistant',
      uuid: 'a1',
      timestamp: '2026-11-24T02:40:00Z',
      message: { id: 'msg_1', role: 'assistant', model: 'claude-opus-5.5', content: [{ type: 'text', text: 'I read the note first.' }] },
    },
  ]);
}

// <home> is a git Home Repo with no Review Record, <pw> a git repo that passes the setup checks and whose hand
// reviews name one committed change in a Signal Tracker, and both Harnesses hold one matched Conversation.
// `setup-input` has made the setup folder.
function fixture(t) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p12s13-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, 'home');
  const pw = join(root, 'Personal.Workflow');
  const dir = join(root, 'setup');
  const copilot = join(root, 'copilot');
  const claude = join(root, 'claude');
  const gitConfig = join(root, 'gitconfig');
  put(gitConfig, '');

  const env = { ...process.env };
  for (const name of Object.keys(env)) {
    if (/^(GIT_|SKILL_REVIEW_)/i.test(name) || /^WORKFLOW_HOME$/i.test(name)) delete env[name];
  }
  Object.assign(env, {
    TZ: 'UTC',
    GIT_CONFIG_GLOBAL: gitConfig,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 'Fixture',
    GIT_AUTHOR_EMAIL: 'fixture@example.invalid',
    GIT_COMMITTER_NAME: 'Fixture',
    GIT_COMMITTER_EMAIL: 'fixture@example.invalid',
    WORKFLOW_HOME: home,
    SKILL_REVIEW_NOW: NOW,
    SKILL_REVIEW_COPILOT_HOME: copilot,
    SKILL_REVIEW_CLAUDE_HOME: claude,
  });

  const git = (cwd, args, date) => {
    const dated = date ? { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } : {};
    const res = spawnSync('git', args, { cwd, env: { ...env, ...dated }, encoding: 'utf8' });
    assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
    return res.stdout.trim();
  };
  const init = (cwd) => {
    mkdirSync(cwd, { recursive: true });
    git(cwd, ['init', '-b', 'main']);
    git(cwd, ['config', 'core.autocrlf', 'false']);
  };
  const commitAll = (cwd, message, date) => {
    git(cwd, ['add', '-A']);
    git(cwd, ['commit', '-m', message], date);
    return git(cwd, ['rev-parse', 'HEAD']);
  };

  init(home);
  put(join(home, '.claude', 'skills', 'incubate', 'SKILL.md'), '# incubate\n');
  commitAll(home, 'init home', '2026-11-20T08:00:00Z');

  init(pw);
  put(join(pw, 'scripts', 'update-home.mjs'), '// update script\n');
  put(join(pw, 'language-addons', 'README.md'), '# Language Add-ons\n');
  commitAll(pw, 'init workflow', '2026-11-20T08:00:00Z');
  put(join(pw, '.github', 'skills', 'incubate', 'SKILL.md'), '# incubate\n\nAnswer direct questions first.\n');
  const changeCommit = commitAll(pw, 'change incubate', '2026-11-23T02:00:00Z').slice(0, 7);
  put(
    join(pw, DOCUMENT),
    [
      '# Incubate Skill Session Review',
      '',
      `## ${H5}`,
      '',
      'Review text for the fifth session.',
      '',
      `## ${H6}`,
      '',
      'Review text for the sixth session.',
      '',
      '## Signal Tracker',
      '',
      `| \`${changeCommit}\` | Answer direct questions first. |`,
      '',
    ].join('\n'),
  );
  commitAll(pw, 'add hand reviews', '2026-11-25T08:00:00Z');

  put(join(copilot, 'session-state', ID5, 'events.jsonl'), copilotConversation(pw));
  put(join(claude, 'projects', 'fixture-project', `${ID6}.jsonl`), claudeConversation(pw));

  const exec = (args) => {
    const res = spawnSync(process.execPath, [CLI, ...args], { cwd: pw, env, encoding: 'utf8' });
    return {
      status: res.status,
      stdout: res.stdout ?? '',
      lines: (res.stdout ?? '').split(/\r?\n/).filter((l) => l !== ''),
      text: `${res.stdout ?? ''}${res.stderr ?? ''}`,
    };
  };

  const prepared = exec(['setup-input', '--out', dir]);
  assert.equal(prepared.status, 0, `setup-input failed: ${prepared.text}`);

  const draftFile = join(dir, 'setup-draft.json');
  const draft = (findings) => {
    putJson(join(dir, 'findings.json'), findings);
    return exec(['setup-draft', dir]);
  };
  const state = () => ({
    home: { head: git(home, ['rev-parse', 'HEAD']), status: git(home, ['status', '--porcelain']), files: snapshot(home) },
    pw: { head: git(pw, ['rev-parse', 'HEAD']), status: git(pw, ['status', '--porcelain']), files: snapshot(pw) },
  });

  return {
    changeCommit,
    // A good draft: exit 0, the printed lines, and the text and Review Record of setup-draft.json.
    drafted(findings) {
      const res = draft(findings);
      assert.equal(res.status, 0, `setup-draft failed: ${res.text}`);
      assert.ok(existsSync(draftFile), `no setup-draft.json: ${res.text}`);
      const draftText = readFileSync(draftFile, 'utf8');
      return { ...res, draftText, record: JSON.parse(draftText).record };
    },
    // The Review Record that `setup-approve` writes for the shown draft.
    approved() {
      const res = exec(['setup-approve', dir]);
      assert.equal(res.status, 0, `setup-approve failed: ${res.text}`);
      return getJson(join(home, 'skill-review', 'review-record.json'));
    },
    // A refused draft: exit 1, no draft, and both repos unchanged. Returns the run's result.
    refused(findings) {
      const before = state();
      const res = draft(findings);
      assert.equal(res.status, 1, `exit code: ${res.text}`);
      assert.equal(existsSync(draftFile), false, 'setup-draft.json must not exist');
      assert.deepEqual(state(), before);
      return res;
    },
  };
}

const review = (label, heading, id) => ({ label, heading, conversation: id.slice(0, 8), start: null, date: '2026-11-24' });

const cause = (key, extra = {}) => ({
  key,
  part: 'incubate',
  step: 'Exit check',
  sentence: `The step does not guard against ${key}.`,
  outcome: 'part change',
  fixType: 'clarified rule',
  fixReason: 'No check can read the reply.',
  ...extra,
});

// One Medium observation of one review; `change` is its Change to consider sentence.
const finding = (label, time, causes, change) => ({
  review: label,
  time,
  behavior: `The assistant skipped the ${causes.join(' and ')} check.`,
  kind: 'rule adherence',
  outcomes: [{ impact: 'Medium', outcome: 'The Developer repeated the request.', reason: 'The work needed another turn.' }],
  causes,
  change,
});

const first = (causes, change) => finding('S5', '2026-11-24T01:35:00Z', causes, change);
const second = (causes, change) => finding('S6', '2026-11-24T02:40:00Z', causes, change);

const findings = (causes, observations) => ({
  reviews: [review('S5', H5, ID5), review('S6', H6, ID6)],
  causes,
  observations,
  notProposed: [],
});

// Two matched observations of one shared Cause; only the first one's `change` varies.
const faultyFirst = (change) => findings([cause('recap')], [first(['recap'], change), second(['recap'], SECOND)]);

const changesOf = (record) => record.observations.map((o) => [o.id, o.change]);

const invalidLines = (res) => res.lines.filter((l) => l.includes('review-invalid'));

// The lines from the first `W<n>` header up to the `Causes` heading.
function proposalLines(lines) {
  const from = lines.indexOf('W1 - Medium');
  const to = lines.indexOf('Causes');
  assert.ok(from >= 0 && to > from, `no W blocks before Causes:\n${lines.join('\n')}`);
  return lines.slice(from, to);
}

test('[R78-45] each W block prints its change sentence after its last Cause line, and each recorded Observation holds it', (t) => {
  const f = fixture(t);
  const res = f.drafted(
    findings([cause('recap'), cause('order')], [first(['recap', 'order'], FIRST), second(['recap'], SECOND)]),
  );

  const outcomeLine = '- Medium: The Developer repeated the request. - The work needed another turn.';
  const recap = 'C01 (new:recap) incubate Exit check: The step does not guard against recap.';
  const order = 'C02 (new:order) incubate Exit check: The step does not guard against order.';
  assert.deepEqual(proposalLines(res.lines), [
    'W1 - Medium',
    'The assistant skipped the recap and order check.',
    outcomeLine,
    `- Cause 1: ${recap}`,
    `- Cause 2: ${order}`,
    `- Change to consider: ${FIRST}`,
    'W2 - Medium',
    'The assistant skipped the recap check.',
    outcomeLine,
    `- Cause 1: ${recap}`,
    `- Change to consider: ${SECOND}`,
  ]);

  const record = f.approved();
  assert.deepEqual(changesOf(record), [
    ['O01', FIRST],
    ['O02', SECOND],
  ]);
});

test('[R78-46] Observations of a changed Cause and a dismissed Cause each print and hold their sentence', (t) => {
  const f = fixture(t);
  const res = f.drafted(
    findings(
      [
        cause('recap', { change: f.changeCommit }),
        cause('menu', { dismiss: { reason: 'model habit', name: 'gemini-4-neon' } }),
      ],
      [first(['recap'], FIRST), second(['menu'], SECOND)],
    ),
  );

  assert.ok(res.lines.includes(`- C01 new -> changed (${f.changeCommit})`), res.text);
  assert.ok(res.lines.includes('- C02 new -> dismissed (model habit: gemini-4-neon)'), res.text);
  const lines = proposalLines(res.lines);
  const secondAt = lines.indexOf('W2 - Medium');
  assert.ok(secondAt > 0, res.text);
  assert.equal(lines[secondAt - 1], `- Change to consider: ${FIRST}`, res.text);
  assert.equal(lines.at(-1), `- Change to consider: ${SECOND}`, res.text);

  const record = f.approved();
  assert.deepEqual(
    record.causes.map((c) => [c.id, c.state, c.changeCommit]),
    [
      ['C01', 'changed', f.changeCommit],
      ['C02', 'dismissed', null],
    ],
  );
  assert.deepEqual(changesOf(record), [
    ['O01', FIRST],
    ['O02', SECOND],
  ]);
});

test('[R78-47] a first observation with no change is refused with no draft (failure)', (t) => {
  const f = fixture(t);
  const input = faultyFirst(FIRST);
  delete input.observations[0].change;

  const res = f.refused(input);

  assert.deepEqual(res.lines, ['skill-review: review-invalid: findings.json observations.1.change: needs text'], res.text);
});

test('[R78-48] a change of two sentences is refused (failure)', (t) => {
  const f = fixture(t);

  const res = f.refused(faultyFirst(TWO_SENTENCES));

  assert.deepEqual(res.lines, ['skill-review: review-invalid: findings.json observations.1.change: needs one sentence'], res.text);
});

test('[R78-49] the setup section shows change on the observation and states one sentence of at most 20 words', () => {
  const section = read(SKILL)
    .split(/^(?=## )/m)
    .find((s) => /^## (?:\d+\. )?Setup\s*$/m.test(s.split(/\r?\n/)[0]));
  assert.ok(section, `${SKILL} has no Setup section`);

  const block = /```json\s*\n([\s\S]*?)\n\s*```/.exec(section);
  assert.ok(block, `${SKILL} Setup section has no findings.json shape`);
  const shape = JSON.parse(block[1]);
  assert.equal(typeof shape.observations[0].change, 'string', 'the sample observation holds no "change" text');

  const prose = section.replace(block[0], '').split(/\r?\n/);
  const stated = prose.some(
    (line) =>
      /`change`/.test(line) &&
      /\bone sentence\b/i.test(line) &&
      /\bat most 20 words\b/i.test(line) &&
      /\b(each|every)\b/i.test(line) &&
      /observation/i.test(line),
  );
  assert.ok(stated, `${SKILL} Setup section has no line that gives each observation a \`change\` of one sentence of at most 20 words`);
});

test('[Q-ste-12] a change of 21 words fails the STE check with no draft (failure)', (t) => {
  const f = fixture(t);

  const res = f.refused(faultyFirst(LONG));

  assert.deepEqual(invalidLines(res), ['skill-review: review-invalid: ste O01 change: 21 words, limit 20'], res.text);
});

test('[Q-privacy-17] a change that copies 8 consecutive log words fails the privacy check with no draft (failure)', (t) => {
  const f = fixture(t);

  const res = f.refused(faultyFirst(COPIED));

  assert.deepEqual(invalidLines(res), ['skill-review: review-invalid: privacy O01 change: copies Conversation Log text'], res.text);
});

test('[R64-44] a secret in a change shows as [secret removed] on screen and in setup-draft.json', (t) => {
  const f = fixture(t);

  const res = f.drafted(faultyFirst(`Remove the key ${SECRET} from the note.`));

  const masked = 'Remove the key [secret removed] from the note.';
  assert.ok(!res.text.includes(SECRET), res.text);
  assert.ok(res.lines.includes(`- Change to consider: ${masked}`), res.text);
  assert.ok(!res.draftText.includes(SECRET), res.draftText);
  assert.deepEqual(changesOf(res.record), [
    ['O01', masked],
    ['O02', SECOND],
  ]);
});
