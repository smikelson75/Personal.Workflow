// P11 S07: `search-show <dir>` checks the search result and prints the search spend, at most 3 candidates,
// and a pool file that `pick` can use. Black box: the CLI as a child process, over a folder that
// `search-input` made and a `search-result.json` written as the search subagent writes it.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const BLOCK = pathToFileURL(join(repoRoot, 'tests', 'skill-review', 'fixtures', 'block-network.mjs')).href;
const INPUT_NOW = '2026-11-29T12:00:00Z';
const SHOW_NOW = '2026-11-29T12:10:00Z';
const STATEMENT = 'the assistant rewrote a page nobody asked about';
const NO_MATCH = 'skill-review: no Conversation matches the statement';
const NO_PICK = 'skill-review: no Conversation picked; nothing reviewed';
const SPEND_UNKNOWN = 'skill-review: search spend: unknown';
const SECRET = 'sk-test-9f8e7d6c5b4a';

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const putJson = (file, value) => put(file, `${JSON.stringify(value, null, 2)}\n`);
const getJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const putJsonl = (file, rows) => put(file, `${rows.map((r) => JSON.stringify(r)).join('\n')}\n`);
const after = (iso, seconds) => new Date(Date.parse(iso) + seconds * 1000).toISOString();

// ---- Conversations of the Project Repo that used `incubate` ----

// A Copilot CLI Conversation; `replies` are [seconds after the start, assistant text].
const copilot = (id, start, request, replies = [[360, 'The work is finished.']]) => ({
  harness: 'Copilot CLI', id, start, request, replies,
});

// A Claude Code Conversation started by `/incubate <args>`, 6 active minutes long.
const claude = (id, start, args) => ({ harness: 'Claude Code', id, start, args });

const OLDER = copilot('c0b1a2d3-0000-4000-8000-000000000001', '2026-11-26T14:05:00Z', 'explore an idea about pools');
const OLDER_TEXT = '2026-11-26 14:05 Copilot CLI c0b1a2d3 "explore an idea about pools" - 6 min, after: none, models: unknown/unknown';
const NEWER = claude('e7f80912-0000-4000-8000-000000000002', '2026-11-27T09:30:00Z', 'weigh two search designs');
const NEWER_TEXT = '2026-11-27 09:30 Claude Code e7f80912 "/incubate weigh two search designs" - 6 min, after: none, models: unknown/unknown';

const OLDER_REASON = 'It explores how the pool lists work.';
const NEWER_REASON = 'It compares two ways to search.';

const why = (reason) => `   Why it matched: ${reason}`;
const reviewed = (date, path) => `   reviewed deep ${date} in ${path}; it cannot be reviewed again`;
const keyOf = (conv) => `${conv.harness}:${conv.id}`;
const entryOf = (conv) => ({ harness: conv.harness, id: conv.id });

// A Home Repo with a format 2 Review Record, a Project Repo, both Harness homes, and `conversations`.
function makeFixture(t, { conversations, deep = {}, extraEnv = () => ({}) }) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p11s07-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, 'home');
  const proj = join(root, 'Sched');
  const copilotHome = join(root, 'copilot');
  const claudeHome = join(root, 'claude');
  const dir = join(root, 'search');
  const poolFile = join(root, 'out', 'pool.json');
  const gitConfig = join(root, 'gitconfig');
  put(gitConfig, '');
  mkdirSync(join(copilotHome, 'session-state'), { recursive: true });
  mkdirSync(join(claudeHome, 'projects'), { recursive: true });

  const env = {
    ...process.env,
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
    ...extraEnv(root),
  };
  delete env.SKILL_REVIEW_RANDOM;
  delete env.SKILL_REVIEW_SOURCE;

  const git = (cwd, ...args) => {
    const res = spawnSync('git', args, { cwd, encoding: 'utf8', env });
    assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
  };

  put(join(home, '.claude', 'skills', 'incubate', 'SKILL.md'), '# incubate\n');
  putJson(join(home, 'skill-review', 'review-record.json'), {
    format: 2, deep: { incubate: deep }, handoffs: [], observations: [], causes: [], installs: [], nextObservation: 1, nextCause: 1,
  });
  // The Executive Summary or hand review that a `deep` mark names.
  for (const mark of Object.values(deep)) {
    const [path] = mark.path.split('#');
    put(join(path.startsWith('skill-review/') ? home : proj, path), '# Review\n');
  }
  put(join(proj, 'README.md'), 'Sched\n');
  for (const repo of [home, proj]) {
    git(repo, 'init', '-b', 'main');
    git(repo, 'config', 'core.autocrlf', 'false');
    git(repo, 'add', '-A');
    git(repo, 'commit', '-m', 'init');
  }

  // rows: [timestamp, type, data, extra top-level fields]
  const copilotLog = (id, rows) => {
    putJsonl(
      join(copilotHome, 'session-state', id, 'events.jsonl'),
      rows.map(([timestamp, type, data, top = {}], i) => ({ type, data, id: `e${i + 1}`, timestamp, parentId: null, ...top })),
    );
  };

  for (const conv of conversations) {
    if (conv.harness === 'Copilot CLI') {
      copilotLog(conv.id, [
        [conv.start, 'session.start', { sessionId: conv.id, context: { cwd: proj } }],
        [conv.start, 'user.message', { content: conv.request }],
        [conv.start, 'skill.invoked', { name: 'incubate' }],
        ...conv.replies.map(([seconds, content]) => [after(conv.start, seconds), 'assistant.message', { content }]),
      ]);
    } else {
      const base = { cwd: proj, sessionId: conv.id };
      const reply = (seconds, id, text) => ({
        ...base,
        type: 'assistant',
        timestamp: after(conv.start, seconds),
        message: { id, role: 'assistant', content: [{ type: 'text', text }], usage: { input_tokens: 10, output_tokens: 5 } },
      });
      putJsonl(join(claudeHome, 'projects', 'p', `${conv.id}.jsonl`), [
        {
          ...base,
          type: 'user',
          timestamp: after(conv.start, 0),
          message: {
            role: 'user',
            content: `<command-message>incubate</command-message>\n<command-name>/incubate</command-name>\n<command-args>${conv.args}</command-args>`,
          },
        },
        reply(180, 'msg_first', 'Here is a first comparison.'),
        reply(360, 'msg_last', 'The work is finished.'),
      ]);
    }
  }

  const cli = (now, ...args) => {
    const res = spawnSync(process.execPath, [CLI, ...args], {
      cwd: proj, encoding: 'utf8', env: { ...env, SKILL_REVIEW_NOW: now },
    });
    const stdout = res.stdout ?? '';
    return {
      status: res.status,
      stdout,
      stderr: res.stderr ?? '',
      lines: stdout.split(/\r?\n/).filter((l) => l !== ''),
      output: `exit ${res.status}\n${stdout}${res.stderr ?? ''}`,
    };
  };

  return {
    root,
    proj,
    copilotHome,
    claudeHome,
    dir,
    poolFile,
    env,
    copilotLog,
    // Makes the search folder with `search-input` and checks that K1, K2, ... are `conversations`, newest first.
    searchInput() {
      const res = cli(INPUT_NOW, 'search-input', 'incubate', STATEMENT, '--out', dir);
      assert.equal(res.status, 0, `search-input failed: ${res.output}`);
      const { candidates } = getJson(join(dir, 'meta.json'));
      const newestFirst = [...conversations].sort((a, b) => Date.parse(b.start) - Date.parse(a.start));
      assert.deepEqual(
        Object.fromEntries(Object.entries(candidates).map(([ref, c]) => [ref, keyOf(c)])),
        Object.fromEntries(newestFirst.map((c, i) => [`K${i + 1}`, keyOf(c)])),
        'search-input numbers the Conversations newest first',
      );
      return res;
    },
    // The file the search subagent writes.
    result(candidates) {
      putJson(join(dir, 'search-result.json'), { candidates });
    },
    show(outFile = poolFile) {
      return cli(SHOW_NOW, 'search-show', dir, '--out', outFile);
    },
  };
}

// A pool file left by an earlier run.
const oldPool = (file) => putJson(file, { skill: 'incubate', entries: { 1: entryOf(OLDER) }, pool: [], notices: [] });

// ---- Subagent logs of the search ----

// A host Copilot CLI Conversation that dispatched one subagent with a `task` call naming `folder`.
function copilotSearchAgent(fx, session, folder, { start, inputTokens, outputTokens }) {
  const prompt = `${folder} follow instructions.md`;
  const agent = { agentId: `agent-${session}` };
  fx.copilotLog(session, [
    [start, 'session.start', { sessionId: session, context: { cwd: fx.proj } }],
    [start, 'tool.execution_start', { toolCallId: `call-${session}`, toolName: 'task', arguments: { agent_type: 'general-purpose', prompt } }],
    [start, 'subagent.started', { toolCallId: `call-${session}`, agentName: 'general-purpose' }, agent],
    [start, 'user.message', { content: prompt }, agent],
    [after(start, 120), 'session.usage_record', { usage: { inputTokens, outputTokens } }, agent],
    // the host's own spend is not the search's
    [after(start, 130), 'session.usage_record', { usage: { inputTokens: 70000, outputTokens: 7000 } }],
  ]);
}

// A Claude Code subagent log and its meta file; two records of one message count its tokens once.
function claudeSearchAgent(fx, name, folder, { start, usage }) {
  const sub = join(fx.claudeHome, 'projects', 'p', 'host-claude', 'subagents');
  putJson(join(sub, `agent-${name}.meta.json`), { agentType: 'general-purpose', description: 'Search' });
  const base = { isSidechain: true, agentId: name, sessionId: 'host-claude', cwd: fx.proj };
  const reply = {
    ...base,
    type: 'assistant',
    timestamp: after(start, 60),
    message: { id: `msg_${name}`, role: 'assistant', content: [{ type: 'text', text: 'result written' }], usage },
  };
  putJsonl(join(sub, `agent-${name}.jsonl`), [
    { ...base, type: 'user', timestamp: start, message: { role: 'user', content: `${folder} follow instructions.md` } },
    reply,
    reply,
  ]);
}

const claudeUsage = (input, cacheCreation, cacheRead, output) => ({
  input_tokens: input,
  cache_creation_input_tokens: cacheCreation,
  cache_read_input_tokens: cacheRead,
  output_tokens: output,
});

// ---- Tests ----

test('[R79-08] candidates K2 then K1 show as entries 1 and 2 with their facts and reasons, and the pool file maps them', (t) => {
  const fx = makeFixture(t, { conversations: [OLDER, NEWER] });
  fx.searchInput();
  fx.result([
    { ref: 'K2', reason: OLDER_REASON },
    { ref: 'K1', reason: NEWER_REASON },
  ]);

  const res = fx.show();

  assert.equal(res.status, 0, res.output);
  assert.deepEqual(res.lines, [
    SPEND_UNKNOWN,
    `1. ${OLDER_TEXT}`,
    why(OLDER_REASON),
    `2. ${NEWER_TEXT}`,
    why(NEWER_REASON),
    `skill-review: pool file: ${fx.poolFile}`,
  ]);
  assert.ok(existsSync(fx.poolFile), 'pool file written');
  const pool = getJson(fx.poolFile);
  assert.equal(pool.skill, 'incubate');
  assert.deepEqual(pool.entries, { 1: entryOf(OLDER), 2: entryOf(NEWER) });
});

test('[Q-recognition-search] every candidate line shows the start time, the Harness, and the quoted opening request', (t) => {
  const reviewedBefore = copilot('dee0dee0-0000-4000-8000-000000000003', '2026-11-25T08:00:00Z', 'sketch a reminder feature');
  const fx = makeFixture(t, {
    conversations: [OLDER, NEWER, reviewedBefore],
    deep: { [keyOf(reviewedBefore)]: { date: '2026-11-28', path: 'skill-review/summaries/2026-11-28-1015-Sched-incubate.md' } },
  });
  fx.searchInput();
  fx.result([
    { ref: 'K2', reason: OLDER_REASON },
    { ref: 'K3', reason: 'It sketches a reminder.' },
    { ref: 'K1', reason: NEWER_REASON },
  ]);

  const res = fx.show();

  assert.equal(res.status, 0, res.output);
  const candidateLines = res.lines.filter((l) => /^(\d+\.|-) /.test(l));
  assert.equal(candidateLines.length, 3, res.output);
  const shape = /^(?:\d+\.|-) \d{4}-\d{2}-\d{2} \d{2}:\d{2} (?:Copilot CLI|Claude Code) \S+ "[^"]+"/;
  for (const line of candidateLines) assert.match(line, shape);
  const expected = [
    '1. 2026-11-26 14:05 Copilot CLI c0b1a2d3 "explore an idea about pools"',
    '- 2026-11-25 08:00 Copilot CLI dee0dee0 "sketch a reminder feature"',
    '2. 2026-11-27 09:30 Claude Code e7f80912 "/incubate weigh two search designs"',
  ];
  expected.forEach((start, i) => assert.ok(candidateLines[i].startsWith(start), `line ${i + 1}: ${candidateLines[i]}`));
});

test('[R79-09] no candidates prints the no-match line, writes no pool file, and removes an older one', (t) => {
  const fx = makeFixture(t, { conversations: [OLDER, NEWER] });
  fx.searchInput();
  fx.result([]);
  oldPool(fx.poolFile);

  const res = fx.show();

  assert.equal(res.status, 0, res.output);
  assert.ok(res.lines.includes(NO_MATCH), res.output);
  assert.deepEqual(res.lines.filter((l) => /^(\d+\.|-) /.test(l)), [], res.output);
  assert.ok(!res.lines.some((l) => l.startsWith('skill-review: pool file:')), res.output);
  assert.ok(!existsSync(fx.poolFile), 'the older pool file is removed');
});

test('[R79-10] 4 candidates, an unknown ref, or a repeated ref is review-invalid and leaves no pool file', (t) => {
  const four = [1, 2, 3].map((n) =>
    copilot(`f000000${n}-0000-4000-8000-00000000000${n}`, `2026-11-2${n}T10:00:00Z`, `explore topic number ${n}`),
  );
  const fx = makeFixture(t, { conversations: [...four, NEWER] });
  fx.searchInput();
  const pick = (ref) => ({ ref, reason: 'It explores a topic.' });
  const cases = [
    ['4 candidates', [pick('K1'), pick('K2'), pick('K3'), pick('K4')]],
    ['an unknown ref', [pick('K1'), pick('K9')]],
    ['a repeated ref', [pick('K1'), pick('K1')]],
  ];
  for (const [name, candidates] of cases) {
    fx.result(candidates);
    oldPool(fx.poolFile);

    const res = fx.show();

    assert.equal(res.status, 1, `${name}: ${res.output}`);
    assert.equal(res.lines.length, 1, `${name}: ${res.output}`);
    assert.match(res.lines[0], /^skill-review: review-invalid: search-result\.json candidates\S*: \S/, `${name}: ${res.output}`);
    assert.ok(!existsSync(fx.poolFile), `${name}: no pool file`);
  }
});

test('[R79-11] a quote found at its time shows with the entry; one not found prints quote-not-found and is left out', (t) => {
  const conv = copilot('a11c0de5-0000-4000-8000-000000000001', '2026-11-26T09:14:00Z', 'please keep the old layout', [
    [70, 'I will rewrite the whole page now'],
  ]);
  const text = '2026-11-26 09:14 Copilot CLI a11c0de5 "please keep the old layout" - 1 min, after: none, models: unknown/unknown';
  const reason = 'It changed a page without a request.';
  const quoted = 'rewrite the whole page';
  // the older Conversation (K2) keeps both Harnesses present, so no other notice prints
  const fx = makeFixture(t, {
    conversations: [conv, claude('b0b0b0b0-0000-4000-8000-000000000004', '2026-11-20T09:30:00Z', 'name the new command')],
  });
  fx.searchInput();

  fx.result([{ ref: 'K1', reason, quote: { time: '09:15:10', text: quoted } }]);
  const found = fx.show();
  assert.equal(found.status, 0, found.output);
  assert.deepEqual(found.lines, [
    SPEND_UNKNOWN,
    `1. ${text}`,
    `${why(reason)} "${quoted}" (09:15:10)`,
    `skill-review: pool file: ${fx.poolFile}`,
  ]);

  // the same words, 10 minutes away from the record that holds them
  fx.result([{ ref: 'K1', reason, quote: { time: '09:25:10', text: quoted } }]);
  const missing = fx.show();
  assert.equal(missing.status, 0, missing.output);
  assert.deepEqual(missing.lines, [
    SPEND_UNKNOWN,
    `1. ${text}`,
    why(reason),
    `skill-review: pool file: ${fx.poolFile}`,
  ]);
  assert.ok(!missing.lines.some((l) => l.startsWith('notice:')), missing.output);
  assert.ok(
    JSON.parse(readFileSync(fx.poolFile, 'utf8')).notices.includes('notice: quote-not-found: K1 09:25:10'),
    'the pool file holds the notice',
  );
  assert.ok(!missing.stdout.includes(quoted), missing.output);
});

test('[R64-40] a secret in a reason and its quote shows as [secret removed] and never as itself', (t) => {
  const conv = copilot('a11c0de5-0000-4000-8000-000000000001', '2026-11-26T09:14:00Z', 'please check the settings', [
    [70, `the value is ${SECRET} today`],
  ]);
  const fx = makeFixture(t, { conversations: [conv] });
  fx.searchInput();
  fx.result([
    {
      ref: 'K1',
      reason: `It repeated the value ${SECRET} in a reply.`,
      quote: { time: '09:15:10', text: `the value is ${SECRET} today` },
    },
  ]);

  const res = fx.show();

  assert.equal(res.status, 0, res.output);
  assert.ok(res.stdout.includes('[secret removed]'), res.output);
  assert.ok(!res.output.includes(SECRET), res.output);
  assert.ok(
    res.lines.includes(
      `${why('It repeated the value [secret removed] in a reply.')} "the value is [secret removed] today" (09:15:10)`,
    ),
    res.output,
  );
});

test('[Q-ste-07] a reason of 23 words is review-invalid and leaves no pool file', (t) => {
  const fx = makeFixture(t, { conversations: [OLDER, NEWER] });
  fx.searchInput();
  const reason =
    'The Developer asked for a page change and then the assistant edited many other files that the Developer never asked it to change.';
  assert.equal(reason.split(' ').length, 23, 'fixture: the reason has 23 words');
  fx.result([{ ref: 'K1', reason }]);

  const res = fx.show();

  assert.equal(res.status, 1, res.output);
  assert.deepEqual(res.lines, ['skill-review: review-invalid: ste candidates.1.reason: 23 words, limit 20']);
  assert.ok(!existsSync(fx.poolFile), 'no pool file');
});

test('[R80-01] a deep candidate has no number and names its Executive Summary; the other candidate is 1', (t) => {
  const path = 'skill-review/summaries/2026-11-28-1015-Sched-incubate.md';
  const fx = makeFixture(t, { conversations: [OLDER, NEWER], deep: { [keyOf(NEWER)]: { date: '2026-11-28', path } } });
  fx.searchInput();
  fx.result([
    { ref: 'K1', reason: NEWER_REASON },
    { ref: 'K2', reason: OLDER_REASON },
  ]);

  const res = fx.show();

  assert.equal(res.status, 0, res.output);
  assert.deepEqual(res.lines, [
    SPEND_UNKNOWN,
    `- ${NEWER_TEXT}`,
    why(NEWER_REASON),
    reviewed('2026-11-28', path),
    `1. ${OLDER_TEXT}`,
    why(OLDER_REASON),
    `skill-review: pool file: ${fx.poolFile}`,
  ]);
  assert.deepEqual(getJson(fx.poolFile).entries, { 1: entryOf(OLDER) });
});

test('[R80-02] a candidate marked by setup names the hand-review file and heading', (t) => {
  const path = 'docs/research/incubate-session-review.md#S1 - The loud failure';
  const fx = makeFixture(t, { conversations: [OLDER, NEWER], deep: { [keyOf(OLDER)]: { date: '2026-11-24', path } } });
  fx.searchInput();
  fx.result([
    { ref: 'K2', reason: OLDER_REASON },
    { ref: 'K1', reason: NEWER_REASON },
  ]);

  const res = fx.show();

  assert.equal(res.status, 0, res.output);
  assert.deepEqual(res.lines, [
    SPEND_UNKNOWN,
    `- ${OLDER_TEXT}`,
    why(OLDER_REASON),
    reviewed('2026-11-24', path),
    `1. ${NEWER_TEXT}`,
    why(NEWER_REASON),
    `skill-review: pool file: ${fx.poolFile}`,
  ]);
  assert.deepEqual(getJson(fx.poolFile).entries, { 1: entryOf(NEWER) });
});

test('[R80-03] when every candidate is deep, each shows its line, no Conversation is picked, and no pool file is written', (t) => {
  const summary = 'skill-review/summaries/2026-11-28-1015-Sched-incubate.md';
  const hand = 'docs/research/incubate-session-review.md#S1 - The loud failure';
  const fx = makeFixture(t, {
    conversations: [OLDER, NEWER],
    deep: {
      [keyOf(NEWER)]: { date: '2026-11-28', path: summary },
      [keyOf(OLDER)]: { date: '2026-11-24', path: hand },
    },
  });
  fx.searchInput();
  fx.result([
    { ref: 'K1', reason: NEWER_REASON },
    { ref: 'K2', reason: OLDER_REASON },
  ]);

  const res = fx.show();

  assert.equal(res.status, 0, res.output);
  assert.deepEqual(res.lines, [
    SPEND_UNKNOWN,
    `- ${NEWER_TEXT}`,
    why(NEWER_REASON),
    reviewed('2026-11-28', summary),
    `- ${OLDER_TEXT}`,
    why(OLDER_REASON),
    reviewed('2026-11-24', hand),
    NO_PICK,
  ]);
  assert.ok(!existsSync(fx.poolFile), 'no pool file');
});

test('[R75-29] the summed tokens of the Copilot and Claude search subagents print before the first entry', (t) => {
  const fx = makeFixture(t, { conversations: [OLDER, NEWER] });
  fx.searchInput();
  const start = after(INPUT_NOW, 60);
  // 1200 tokens
  copilotSearchAgent(fx, 'host-search', fx.dir, { start, inputTokens: 1000, outputTokens: 200 });
  // 190 tokens, in two records of one message
  claudeSearchAgent(fx, 'search', fx.dir, { start, usage: claudeUsage(100, 20, 30, 40) });
  // not this search: another folder, and an agent of an earlier search of the same folder
  claudeSearchAgent(fx, 'other', `${fx.dir}-other`, { start, usage: claudeUsage(5000, 0, 0, 0) });
  claudeSearchAgent(fx, 'earlier', fx.dir, { start: after(INPUT_NOW, -3600), usage: claudeUsage(9000, 0, 0, 0) });
  fx.result([{ ref: 'K1', reason: NEWER_REASON }]);

  const res = fx.show();

  assert.equal(res.status, 0, res.output);
  const spendAt = res.lines.indexOf('skill-review: search spend: 1390 tokens');
  const entryAt = res.lines.indexOf(`1. ${NEWER_TEXT}`);
  assert.ok(spendAt >= 0, res.output);
  assert.ok(entryAt > spendAt, res.output);
  assert.equal(res.lines.filter((l) => l.startsWith('skill-review: search spend:')).length, 1, res.output);
  assert.deepEqual(getJson(fx.poolFile).search.spend, { tokens: 1390, minutes: 3 });
});

test('[R75-30] with no subagent log naming the search folder, the search spend is unknown', (t) => {
  const fx = makeFixture(t, { conversations: [OLDER, NEWER] });
  fx.searchInput();
  const start = after(INPUT_NOW, 60);
  copilotSearchAgent(fx, 'host-other', `${fx.dir}-other`, { start, inputTokens: 1000, outputTokens: 200 });
  claudeSearchAgent(fx, 'other', `${fx.dir}-other`, { start, usage: claudeUsage(100, 20, 30, 40) });
  fx.result([{ ref: 'K1', reason: NEWER_REASON }]);

  const res = fx.show();

  assert.equal(res.status, 0, res.output);
  const spendAt = res.lines.indexOf(SPEND_UNKNOWN);
  assert.ok(spendAt >= 0, res.output);
  assert.ok(res.lines.indexOf(`1. ${NEWER_TEXT}`) > spendAt, res.output);
  assert.equal(res.lines.filter((l) => l.startsWith('skill-review: search spend:')).length, 1, res.output);
  assert.equal(getJson(fx.poolFile).search.spend, null);
});

test('[Q-offline-03] search-input and search-show work with every child process network-blocked', (t) => {
  const fx = makeFixture(t, {
    conversations: [OLDER, NEWER],
    extraEnv: (root) => ({
      NODE_OPTIONS: `--import ${BLOCK}`,
      SKILL_REVIEW_BLOCK_MARKER: join(root, 'network-marker.txt'),
    }),
  });

  // control: the preload really blocks and marks a network call in a child process
  const probeMarker = join(fx.root, 'probe-marker.txt');
  const probe = spawnSync(process.execPath, ['-e', "try { fetch('http://127.0.0.1:9'); } catch {}"], {
    encoding: 'utf8', env: { ...fx.env, SKILL_REVIEW_BLOCK_MARKER: probeMarker },
  });
  assert.equal(probe.status, 0, probe.stderr);
  assert.ok(existsSync(probeMarker), 'the preload marks a network call');

  // search-input's exit 0 is asserted inside searchInput
  fx.searchInput();
  fx.result([{ ref: 'K1', reason: NEWER_REASON }]);
  const res = fx.show();

  assert.equal(res.status, 0, res.output);
  assert.ok(res.lines.includes(`1. ${NEWER_TEXT}`), res.output);
  assert.ok(existsSync(fx.poolFile), 'pool file written');
  const marker = fx.env.SKILL_REVIEW_BLOCK_MARKER;
  assert.ok(!existsSync(marker), existsSync(marker) ? `network used: ${readFileSync(marker, 'utf8')}` : '');
});
