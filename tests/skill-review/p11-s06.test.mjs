import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-29T12:00:00Z';
const SKILLS = ['brain-storm', 'conventional-commit', 'incubate', 'pull-work'];
const STATEMENT = 'the assistant answered its own questions and then said it never asked them';
const NO_MATCH = 'skill-review: no Conversation matches the statement';
const SECRET = 'sk-test-9f8e7d6c5b4a';

function git(cwd, ...args) {
  const res = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout;
}

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

function v2Record(extra = {}) {
  return {
    format: 2,
    deep: {},
    handoffs: [],
    observations: [],
    causes: [],
    installs: [],
    nextObservation: 1,
    nextCause: 1,
    ...extra,
  };
}

// Relative paths of every file under dir, without .git folders, sorted.
function filesUnder(dir, prefix = '') {
  const out = [];
  for (const e of readdirSync(join(dir, prefix), { withFileTypes: true })) {
    if (e.name === '.git') continue;
    const rel = prefix ? `${prefix}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...filesUnder(dir, rel));
    else out.push(rel);
  }
  return out.sort();
}

function snapshot(dir) {
  return filesUnder(dir).map((rel) => [rel, readFileSync(join(dir, rel), 'utf8')]);
}

function samePath(a, b) {
  const norm = (p) => (process.platform === 'win32' ? resolve(p).toLowerCase() : resolve(p));
  assert.equal(norm(a), norm(b));
}

function nonBlankLines(file) {
  return readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .filter((l) => l.trim() !== '');
}

// Fixture: Home Repo, Project Repo `Sched`, Copilot and Claude Code homes, one old skill-free
// filler Conversation per Harness so neither Harness reports a missing log.
function makeFixture({ record = v2Record() } = {}) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p11s06-')));
  const f = {
    root,
    home: join(root, 'home'),
    proj: join(root, 'Sched'),
    copilot: join(root, 'copilot'),
    claude: join(root, 'claude'),
    out: join(root, 'search'),
  };
  for (const d of [f.home, f.proj]) {
    mkdirSync(d, { recursive: true });
    git(d, 'init', '-b', 'main');
    git(d, 'config', 'core.autocrlf', 'false');
  }
  mkdirSync(f.copilot, { recursive: true });
  mkdirSync(f.claude, { recursive: true });
  for (const s of SKILLS) put(join(f.home, '.claude', 'skills', s, 'SKILL.md'), `# ${s}\n`);
  put(join(f.home, 'skill-review', 'review-record.json'), `${JSON.stringify(record, null, 2)}\n`);
  put(join(f.proj, 'README.md'), 'Sched\n');
  for (const d of [f.home, f.proj]) {
    git(d, 'add', '-A');
    git(d, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-m', 'init');
  }

  f.copilotFile = (id) => join(f.copilot, 'session-state', id, 'events.jsonl');
  f.claudeFile = (id) => join(f.claude, 'projects', 'folder', `${id}.jsonl`);

  // events: [time, type, data]; line 1 is the session.start record at `start`.
  f.copilotLog = (id, { cwd = f.proj, start, events = [] }) => {
    const all = [[start, 'session.start', { sessionId: id, context: { cwd } }], ...events];
    const out = all.map(([timestamp, type, data], i) =>
      JSON.stringify({ type, data, id: `e${i + 1}`, timestamp, parentId: null }),
    );
    put(f.copilotFile(id), `${out.join('\n')}\n`);
  };

  // events: [time, type, content, extra]; line 1 is a system record at `start`.
  f.claudeLog = (id, { cwd = f.proj, start, events = [] }) => {
    const all = [[start, 'system'], ...events];
    const out = all.map(([timestamp, type, content, extra]) => {
      const rec = { type, cwd, sessionId: id, timestamp, ...extra };
      if (content !== undefined) rec.message = { role: type, content };
      return JSON.stringify(rec);
    });
    put(f.claudeFile(id), `${out.join('\n')}\n`);
  };

  // A small Conversation on one day that uses `skill` and holds one marker text per side.
  f.talk = (harness, id, { day, at = '08:00', skill = 'incubate', cwd = f.proj, last = null }) => {
    const t = (s) => `${day}T${at}:${s}.000Z`;
    const end = last ?? t('20');
    if (harness === 'copilot') {
      f.copilotLog(id, {
        cwd,
        start: t('00'),
        events: [
          [t('05'), 'user.message', { content: `opening of ${id}` }],
          [t('06'), 'skill.invoked', { name: skill }],
          [t('10'), 'assistant.message', { content: `reply of ${id}` }],
          [end, 'user.message', { content: `closing of ${id}` }],
        ],
      });
    } else {
      f.claudeLog(id, {
        cwd,
        start: t('00'),
        events: [
          [t('05'), 'user', `<command-name>/${skill}</command-name><command-args>opening of ${id}</command-args>`],
          [t('10'), 'assistant', [{ type: 'text', text: `reply of ${id}` }]],
          [end, 'user', `closing of ${id}`],
        ],
      });
    }
  };

  f.talk('copilot', 'filler-copilot', { day: '2026-11-20', skill: 'not-a-known-skill' });
  f.talk('claude', 'filler-claude', { day: '2026-11-20', skill: 'not-a-known-skill' });

  f.run = (args, { unsetHome = false } = {}) => {
    const env = {
      ...process.env,
      WORKFLOW_HOME: f.home,
      SKILL_REVIEW_COPILOT_HOME: f.copilot,
      SKILL_REVIEW_CLAUDE_HOME: f.claude,
      SKILL_REVIEW_NOW: NOW,
      TZ: 'UTC',
    };
    if (unsetHome) delete env.WORKFLOW_HOME;
    const res = spawnSync(process.execPath, [CLI, 'search-input', ...args], { cwd: f.proj, env, encoding: 'utf8' });
    const stdout = res.stdout ?? '';
    return { status: res.status, stdout, lines: stdout.split(/\r?\n/).filter((l) => l !== '') };
  };

  f.state = () => ({ home: snapshot(f.home), proj: snapshot(f.proj) });
  f.cleanup = () => rmSync(root, { recursive: true, force: true });
  return f;
}

test('[R79-01] search-input writes one digest per idle Conversation that used the skill, newest start first', () => {
  const f = makeFixture({
    record: v2Record({
      deep: { incubate: { 'Copilot CLI:a-deep': { date: '2026-11-27', path: 'skill-review/summaries/a-deep.md' } } },
    }),
  });
  try {
    // The older start has the later last record, the earlier ID, and the Copilot CLI Harness.
    f.talk('copilot', 'a-deep', { day: '2026-11-27', last: '2026-11-29T10:00:00.000Z' });
    f.talk('claude', 'z-new', { day: '2026-11-28' });
    f.talk('copilot', 'running', { day: '2026-11-29', at: '11:00', last: '2026-11-29T11:55:00.000Z' });
    f.talk('copilot', 'elsewhere', { day: '2026-11-28', at: '10:00', cwd: join(f.root, 'Scheduler') });
    f.talk('claude', 'other-skill', { day: '2026-11-28', at: '11:00', skill: 'pull-work' });

    const res = f.run(['incubate', STATEMENT, '--out', f.out]);

    assert.ok(res.lines.includes(`skill-review: search folder: ${f.out}`), res.stdout);
    assert.ok(res.lines.includes('skill-review: 2 Conversations to compare'), res.stdout);
    assert.equal(res.status, 0);
    assert.deepEqual(filesUnder(f.out), ['K1.md', 'K2.md', 'instructions.md', 'meta.json', 'statement.txt']);

    const meta = JSON.parse(readFileSync(join(f.out, 'meta.json'), 'utf8'));
    assert.equal(meta.kind, 'search');
    assert.equal(meta.skill, 'incubate');
    samePath(meta.projectRoot, f.proj);
    assert.equal(Date.parse(meta.createdAt), Date.parse(NOW));
    assert.deepEqual(meta.notices, []);
    assert.deepEqual(Object.keys(meta.candidates).sort(), ['K1', 'K2']);
    assert.equal(meta.candidates.K1.harness, 'Claude Code');
    assert.equal(meta.candidates.K1.id, 'z-new');
    samePath(meta.candidates.K1.file, f.claudeFile('z-new'));
    assert.equal(meta.candidates.K2.harness, 'Copilot CLI');
    assert.equal(meta.candidates.K2.id, 'a-deep');
    samePath(meta.candidates.K2.file, f.copilotFile('a-deep'));

    const k1 = readFileSync(join(f.out, 'K1.md'), 'utf8');
    const k2 = readFileSync(join(f.out, 'K2.md'), 'utf8');
    assert.ok(k1.includes('reply of z-new'), k1);
    assert.ok(k2.includes('reply of a-deep'), k2);
  } finally {
    f.cleanup();
  }
});

test('[R79-02] each digest holds its start time and the typed text with times, and no tool result or Review Record text', () => {
  const f = makeFixture({
    record: v2Record({
      deep: { incubate: { 'Copilot CLI:cp-1': { date: '2026-11-27', path: 'skill-review/summaries/recordpathmarker.md' } } },
      causes: [
        {
          id: 'C01',
          part: 'incubate',
          step: 'Exit check',
          description: 'Recordcausemarker the step ends early.',
          state: 'watching',
          impact: 'Low',
          observations: ['O01'],
          outcome: 'part change',
          outcomeReason: null,
          fixType: null,
          fixReason: null,
          dismissed: null,
          answers: [],
          changeCommit: null,
          trackerCommitAt: null,
          confidence: null,
          chances: [],
          fixes: [],
          gapArea: null,
          follows: null,
        },
      ],
      observations: [
        {
          id: 'O01',
          skill: 'incubate',
          harness: 'Copilot CLI',
          conversation: 'cp-1',
          time: '14:30:10',
          position: 4,
          agentLog: null,
          description: 'Recordobservationmarker the assistant stopped early.',
          outcomes: [{ impact: 'Low', outcome: 'A rule is broken.', reason: 'The result does not change.' }],
          impact: 'Low',
          kind: 'rule adherence',
          missLabel: null,
          efficiency: null,
          side: null,
          handoff: null,
          askingSkill: null,
          area: [],
          causes: ['C01'],
          recordedAt: '2026-11-27T16:00:00Z',
        },
      ],
      nextObservation: 2,
      nextCause: 2,
    }),
  });
  try {
    const long = Array.from({ length: 500 }, (_, i) => `word${i}`).join(' ');
    const cp = (s) => `2026-11-27T14:30:${s}.000Z`;
    f.copilotLog('cp-1', {
      start: cp('00'),
      events: [
        [cp('02'), 'system.message', { content: 'Systemmarker instructions.' }],
        [cp('05'), 'user.message', { content: 'first line\nsecond line\r\nthird line' }],
        [cp('06'), 'skill.invoked', { name: 'incubate', content: 'Skilltextmarker' }],
        [cp('10'), 'assistant.message', { content: 'Which problem do we solve?' }],
        [cp('11'), 'assistant.message', { content: '' }],
        [cp('12'), 'tool.execution_start', { toolName: 'view', toolCallId: 't1', arguments: { path: 'Toolargmarker.md' } }],
        [cp('13'), 'tool.execution_complete', { toolCallId: 't1', success: true, result: { content: 'Toolresultmarker one' } }],
        [cp('59'), 'user.message', { content: long }],
      ],
    });
    const cc = (s) => `2026-11-28T09:05:${s}.000Z`;
    f.claudeLog('cc-1', {
      start: cc('00'),
      events: [
        [cc('01'), 'user', 'Metamarker caveat text.', { isMeta: true }],
        [cc('03'), 'user', 'Help me shape the idea.'],
        [cc('04'), 'assistant', [{ type: 'tool_use', id: 's1', name: 'Skill', input: { skill: 'incubate' } }]],
        [cc('07'), 'user', [{ type: 'tool_result', tool_use_id: 's1', content: 'Toolresultmarker two' }]],
        [
          cc('15'),
          'assistant',
          [
            { type: 'thinking', thinking: 'Thinkingmarker' },
            { type: 'text', text: 'What is the target user?\nName one.' },
            { type: 'tool_use', id: 'r1', name: 'Read', input: { file_path: 'Toolargmarker.md' } },
          ],
        ],
        [cc('16'), 'user', [{ type: 'tool_result', tool_use_id: 'r1', content: [{ type: 'text', text: 'Toolresultmarker three' }] }]],
        [cc('45'), 'user', [{ type: 'text', text: 'A solo developer.' }]],
      ],
    });
    // A subagent log is not part of the main Conversation Log.
    put(
      join(f.claude, 'projects', 'folder', 'cc-1', 'subagents', 'agent-1.jsonl'),
      `${JSON.stringify({
        type: 'assistant',
        cwd: f.proj,
        sessionId: 'cc-1',
        timestamp: cc('20'),
        message: { role: 'assistant', content: [{ type: 'text', text: 'Subagentmarker' }] },
      })}\n`,
    );

    const res = f.run(['incubate', STATEMENT, '--out', f.out]);

    assert.equal(res.status, 0, res.stdout);
    assert.deepEqual(nonBlankLines(join(f.out, 'K1.md')), [
      '# K1',
      'Started: 2026-11-28 09:05',
      '09:05:03 user: Help me shape the idea.',
      '09:05:15 assistant: What is the target user? Name one.',
      '09:05:45 user: A solo developer.',
    ]);
    assert.deepEqual(nonBlankLines(join(f.out, 'K2.md')), [
      '# K2',
      'Started: 2026-11-27 14:30',
      '14:30:05 user: first line second line third line',
      '14:30:10 assistant: Which problem do we solve?',
      `14:30:59 user: ${long}`,
    ]);
    for (const rel of filesUnder(f.out).filter((n) => /^K\d+\.md$/.test(n))) {
      const text = readFileSync(join(f.out, rel), 'utf8');
      for (const marker of ['Toolresultmarker', 'Recordcausemarker', 'Recordobservationmarker', 'recordpathmarker']) {
        assert.ok(!text.includes(marker), `${rel} holds ${marker}`);
      }
    }
  } finally {
    f.cleanup();
  }
});

test('[R79-03] search-input writes the statement and the search instructions', () => {
  const f = makeFixture();
  try {
    f.talk('copilot', 'i1', { day: '2026-11-27' });

    const res = f.run(['incubate', STATEMENT, '--out', f.out]);

    assert.equal(res.status, 0, res.stdout);
    assert.equal(readFileSync(join(f.out, 'statement.txt'), 'utf8').trim(), STATEMENT);
    const instructions = readFileSync(join(f.out, 'instructions.md'), 'utf8');
    for (const marker of ['search-result.json', 'at most 3', 'at most 20 words', '"candidates": []']) {
      assert.ok(instructions.includes(marker), `instructions.md lacks ${marker}`);
    }
  } finally {
    f.cleanup();
  }
});

test('[R79-04] a statement of only spaces fails with empty-statement and writes nothing', () => {
  const f = makeFixture();
  try {
    f.talk('copilot', 'i1', { day: '2026-11-27' });
    const before = f.state();
    // The empty string is the R79 example of the same failure.
    for (const statement of ['   ', '']) {
      const res = f.run(['incubate', statement, '--out', f.out]);

      assert.deepEqual(res.lines, ['skill-review failed: empty-statement']);
      assert.equal(res.status, 1);
      assert.ok(!existsSync(f.out));
      assert.deepEqual(f.state(), before);
    }
  } finally {
    f.cleanup();
  }
});

test('[R79-05] with no Conversation that used the skill search-input says nothing matches and makes no folder', () => {
  const f = makeFixture();
  try {
    f.talk('copilot', 'p1', { day: '2026-11-27', skill: 'pull-work' });
    f.talk('claude', 'p2', { day: '2026-11-28', skill: 'pull-work' });
    const before = f.state();

    const res = f.run(['incubate', STATEMENT, '--out', f.out]);

    assert.deepEqual(res.lines, [NO_MATCH]);
    assert.equal(res.status, 0);
    assert.ok(!existsSync(f.out));
    assert.deepEqual(f.state(), before);
  } finally {
    f.cleanup();
  }
});

test('[R79-06] search-input with a misspelled skill fails with unknown-skill and the known skills', () => {
  const f = makeFixture();
  try {
    f.talk('copilot', 'p1', { day: '2026-11-27', skill: 'pull-work' });
    const before = f.state();

    const res = f.run(['pul-work', 'x', '--out', f.out]);

    assert.deepEqual(res.lines, [
      'skill-review failed: unknown-skill: pul-work',
      'known skills: brain-storm, conventional-commit, incubate, pull-work',
    ]);
    assert.equal(res.status, 1);
    assert.ok(!existsSync(f.out));
    assert.deepEqual(f.state(), before);
  } finally {
    f.cleanup();
  }
});

test('[R64-39] no file in the search folder holds a secret from a Conversation Log', () => {
  const f = makeFixture();
  try {
    const cp = (s) => `2026-11-27T08:00:${s}.000Z`;
    f.copilotLog('secret-copilot', {
      start: cp('00'),
      events: [
        [cp('05'), 'user.message', { content: `export OPENAI_KEY=${SECRET} then rerun` }],
        [cp('06'), 'skill.invoked', { name: 'incubate' }],
        [cp('10'), 'assistant.message', { content: `I will use ${SECRET} now` }],
        [cp('11'), 'tool.execution_start', { toolName: 'powershell', toolCallId: 't1', arguments: { command: `echo ${SECRET}` } }],
        [cp('12'), 'tool.execution_complete', { toolCallId: 't1', success: true, result: { content: SECRET } }],
      ],
    });
    const cc = (s) => `2026-11-28T09:00:${s}.000Z`;
    f.claudeLog('secret-claude', {
      start: cc('00'),
      events: [
        [cc('05'), 'user', `<command-name>/incubate</command-name><command-args>use ${SECRET} here</command-args>`],
        [cc('10'), 'assistant', [{ type: 'text', text: `The value ${SECRET} is set` }]],
      ],
    });

    const res = f.run(['incubate', STATEMENT, '--out', f.out]);

    assert.equal(res.status, 0, res.stdout);
    assert.ok(!res.stdout.includes(SECRET), res.stdout);
    for (const rel of filesUnder(f.out)) {
      assert.ok(!readFileSync(join(f.out, rel), 'utf8').includes(SECRET), `${rel} holds the secret`);
    }
    const k1 = readFileSync(join(f.out, 'K1.md'), 'utf8');
    const k2 = readFileSync(join(f.out, 'K2.md'), 'utf8');
    assert.ok(k1.includes('The value [secret removed] is set'), k1);
    assert.ok(k2.includes('export OPENAI_KEY=[secret removed] then rerun'), k2);
    assert.ok(k2.includes('I will use [secret removed] now'), k2);
  } finally {
    f.cleanup();
  }
});

test('[R65-13] search-input reports an unknown record type on stdout and in meta.json', () => {
  const f = makeFixture();
  try {
    const t = (n) => `2026-11-27T08:00:${String(n).padStart(2, '0')}.000Z`;
    const events = [[t(2), 'user', '<command-name>/incubate</command-name>']];
    for (let line = 3; line <= 14; line++) {
      if (line === 12) events.push([t(line), 'thinking_v9']);
      else if (line % 2) events.push([t(line), 'user', 'ok']);
      else events.push([t(line), 'assistant', [{ type: 'text', text: 'done' }]]);
    }
    f.claudeLog('cc1', { start: t(1), events });
    const notice = 'notice: unknown-record: Claude Code cc1 line 12: type "thinking_v9"';

    const res = f.run(['incubate', STATEMENT, '--out', f.out]);

    assert.ok(!res.lines.some((l) => l.startsWith('notice:')), res.stdout);
    assert.ok(!res.stdout.includes('unknown-record') && !res.stdout.includes('line 12'), res.stdout);
    assert.ok(res.lines.includes(`skill-review: search folder: ${f.out}`), res.stdout);
    assert.equal(res.status, 0);
    const meta = JSON.parse(readFileSync(join(f.out, 'meta.json'), 'utf8'));
    assert.deepEqual(meta.notices, []);
    assert.ok(!JSON.stringify(meta).includes(notice) && !JSON.stringify(meta).includes('line 12'), JSON.stringify(meta));
  } finally {
    f.cleanup();
  }
});

test('[R67-16] search-input fails with home-layout-required when WORKFLOW_HOME is unset', () => {
  const f = makeFixture();
  try {
    f.talk('copilot', 'i1', { day: '2026-11-27' });
    const before = f.state();

    const res = f.run(['incubate', STATEMENT, '--out', f.out], { unsetHome: true });

    assert.deepEqual(res.lines, ['skill-review failed: home-layout-required: start the Harness with the Launch Script']);
    assert.equal(res.status, 1);
    assert.ok(!existsSync(f.out));
    assert.deepEqual(f.state(), before);
  } finally {
    f.cleanup();
  }
});

test('[R79-07] search-input refuses a folder with other files and no search meta.json', () => {
  const f = makeFixture();
  try {
    f.talk('copilot', 'i1', { day: '2026-11-27' });
    const cases = [
      { dir: join(f.root, 'no-meta'), files: { 'keep.txt': 'keep me\n' } },
      { dir: join(f.root, 'other-meta'), files: { 'keep.txt': 'keep me\n', 'meta.json': '{"kind":"setup"}\n' } },
    ];
    for (const { dir, files } of cases) {
      for (const [name, text] of Object.entries(files)) put(join(dir, name), text);
      const before = f.state();
      const folderBefore = snapshot(dir);

      const res = f.run(['incubate', STATEMENT, '--out', dir]);

      assert.deepEqual(res.lines, [`skill-review failed: out-not-empty: ${dir}`]);
      assert.equal(res.status, 1);
      assert.deepEqual(snapshot(dir), folderBefore);
      assert.deepEqual(f.state(), before);
    }
  } finally {
    f.cleanup();
  }
});
