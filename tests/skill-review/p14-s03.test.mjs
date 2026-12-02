import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const LOCK_NOW = '2026-11-30T14:00:00Z';
const DRAFT_NOW = '2026-11-30T14:05:00Z';
const APPROVE_NOW = '2026-11-30T14:20:00Z';
const BLIND_TEXT = 'I will rewrite the file now';
const SEEN_REL = 'skill-review/seen-record-types.json';
const TABLE_HEAD = '## Unknown Record Types';
const BRIDGE = { harness: 'Claude Code', type: 'bridge-session' };

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const putJson = (file, value) => put(file, `${JSON.stringify(value, null, 2)}\n`);
const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const jsonl = (rows) => `${rows.map((r) => JSON.stringify(r)).join('\n')}\n`;
const seenText = (types) => `${JSON.stringify({ format: 1, types }, null, 2)}\n`;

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

const lines = (text) => text.split(/\r?\n/);
const headings = (text) => lines(text).filter((l) => l.startsWith('## '));
// Lines of one `## ` section, without the heading, up to the next heading or the end.
function section(text, heading) {
  const all = lines(text);
  const at = all.indexOf(heading);
  if (at < 0) return [];
  const out = [];
  for (let i = at + 1; i < all.length && !all[i].startsWith('## '); i++) out.push(all[i]);
  return out;
}
const noticeLines = (text) => section(text, '## Notices').filter((l) => l !== '').map((l) => l.replace(/^- /, ''));
// The data rows of the `## Unknown Record Types` table.
const rowsOf = (text) =>
  section(text, TABLE_HEAD).filter((l) => l.startsWith('| ') && !l.startsWith('| Harness |') && !l.startsWith('|---'));
const row = (harness, type, records, logs, isNew) => `| ${harness} | \`${type}\` | ${records} | ${logs} | ${isNew} |`;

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

// One machine: a Home Repo (optionally holding a committed seen-types file) and the Harness homes.
function world(t, { seen = null } = {}) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p14s03-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, 'home');
  const copilot = join(root, 'copilot');
  const claude = join(root, 'claude');
  const gitConfig = join(root, 'gitconfig');
  put(gitConfig, '');
  mkdirSync(claude, { recursive: true });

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
    SKILL_REVIEW_COPILOT_HOME: copilot,
    SKILL_REVIEW_CLAUDE_HOME: claude,
  });

  const git = (cwd, ...args) => {
    const res = spawnSync('git', args, { cwd, env, encoding: 'utf8' });
    assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
    return res.stdout;
  };

  mkdirSync(home, { recursive: true });
  git(home, 'init', '-b', 'main');
  git(home, 'config', 'core.autocrlf', 'false');
  putJson(join(home, 'skill-review', 'review-record.json'), emptyRecord());
  put(join(home, '.claude', 'skills', 'incubate', 'SKILL.md'), '# incubate\n');
  if (seen !== null) put(join(home, SEEN_REL), seen);
  git(home, 'add', '-A');
  git(home, 'commit', '-m', 'init home');

  return {
    root,
    home,
    copilot,
    claude,
    env,
    git,
    seenFile: join(home, SEEN_REL),
    summaries: join(home, 'skill-review', 'summaries'),
    head: () => git(home, 'rev-parse', 'HEAD').trim(),
    porcelain: (repo) => git(repo, 'status', '--porcelain', '--untracked-files=all'),
    committed: () => git(home, 'diff-tree', '--no-commit-id', '--name-only', '-r', 'HEAD').split(/\r?\n/).filter(Boolean).sort(),
  };
}

// A Project Repo `name` with two idle Copilot CLI Conversations that used `incubate`, extra Conversation Logs
// holding the given `unknown` Record Types ({type: count}), and an input folder locked and rechecked
// by the real commands, with matches.json written. `observation-review` is not yet run.
function project(w, name, { claude = {}, copilot = {} } = {}) {
  const proj = join(w.root, name);
  const dir = join(w.root, `${name}-input`);
  const poolFile = join(w.root, `${name}-pool.json`);
  const id = `${name}-conv-1`;
  const otherId = `${name}-conv-2`;
  const key = `Copilot CLI:${id}`;

  mkdirSync(proj, { recursive: true });
  w.git(proj, 'init', '-b', 'main');
  w.git(proj, 'config', 'core.autocrlf', 'false');
  put(join(proj, 'README.md'), `# ${name}\n`);
  w.git(proj, 'add', '-A');
  w.git(proj, 'commit', '-m', 'init project');
  put(join(proj, 'scratch.txt'), 'Local scratch file.\n');

  const conversationLog = (convId, hour) => {
    const at = (clock) => `2026-11-29T${hour}:${clock}Z`;
    return jsonl([
      { type: 'session.start', data: { sessionId: convId, context: { cwd: proj } }, id: 'e1', timestamp: at('14:00'), parentId: null },
      { type: 'user.message', data: { content: 'please keep the old layout' }, id: 'e2', timestamp: at('14:03'), parentId: null },
      { type: 'skill.invoked', data: { name: 'incubate' }, id: 'e3', timestamp: at('14:05'), parentId: null },
      { type: 'assistant.message', data: { content: BLIND_TEXT }, id: 'e4', timestamp: at('15:10'), parentId: null },
    ]);
  };
  const log = join(w.copilot, 'session-state', id, 'events.jsonl');
  put(log, conversationLog(id, '09'));
  put(join(w.copilot, 'session-state', otherId, 'events.jsonl'), conversationLog(otherId, '08'));

  // Extra Conversation Logs of this Project Repo that hold only the `unknown` records.
  const at = (n) => `2026-11-28T10:00:${String(n % 60).padStart(2, '0')}Z`;
  if (Object.keys(copilot).length) {
    const rows = [{ type: 'session.start', data: { sessionId: `${name}-extra`, context: { cwd: proj } }, id: 'x0', timestamp: at(0), parentId: null }];
    let n = 0;
    for (const [type, count] of Object.entries(copilot)) {
      for (let i = 0; i < count; i++) rows.push({ type, data: {}, id: `x${++n}`, timestamp: at(n), parentId: null });
    }
    put(join(w.copilot, 'session-state', `${name}-extra`, 'events.jsonl'), jsonl(rows));
  }
  if (Object.keys(claude).length) {
    const rows = [
      { type: 'user', cwd: proj, sessionId: `${name}-cc`, timestamp: at(0), message: { role: 'user', content: 'hello there' } },
    ];
    let n = 0;
    for (const [type, count] of Object.entries(claude)) {
      for (let i = 0; i < count; i++) rows.push({ type, cwd: proj, sessionId: `${name}-cc`, timestamp: at(++n) });
    }
    put(join(w.claude, 'projects', name, `${name}-cc.jsonl`), jsonl(rows));
  }

  putJson(join(dir, 'meta.json'), {
    skill: 'incubate',
    harness: 'Copilot CLI',
    conversation: id,
    projectRoot: proj,
    start: '2026-11-29T09:14:00Z',
    skillVersion: 'c1c1c1c',
    createdAt: '2026-11-29T10:00:00.000Z',
    logFiles: [log],
    handoffs: [],
  });
  putJson(join(dir, 'report.json'), {
    wentWrong: [
      {
        behavior: 'The skill rewrote the file.',
        outcomes: [{ impact: 'High', outcome: 'The Developer redid the work.', reason: 'The layout was lost.' }],
        quotes: [{ time: '09:15:10', text: BLIND_TEXT }],
        rule: { file: 'SKILL.md', rule: 'Keep the layout.' },
        extraSpend: null,
        causes: [{ part: 'incubate', step: 'Step 3', sentence: 'The step does not say to keep the layout.' }],
        area: [],
        change: 'Ask before rewriting.',
        kind: 'token cost',
      },
    ],
    wentWell: [],
    notChecked: [],
    verdict: 'One problem found.',
  });

  const exec = (args, now = APPROVE_NOW) => {
    const res = spawnSync(process.execPath, [CLI, ...args], { cwd: proj, env: { ...w.env, SKILL_REVIEW_NOW: now }, encoding: 'utf8' });
    return {
      status: res.status,
      lines: (res.stdout ?? '').split(/\r?\n/).filter((l) => l !== ''),
      text: `${res.stdout ?? ''}${res.stderr ?? ''}`,
    };
  };
  const setup = (args, now) => {
    const res = exec(args, now);
    assert.equal(res.status, 0, `fixture command ${args[0]} failed: ${res.text}`);
  };

  setup(['lock', dir], LOCK_NOW);
  setup(['recheck', dir], LOCK_NOW);
  assert.deepEqual(readJson(join(dir, 'recheck-questions.json')).asked, [], 'fixture: no Cause is asked');
  putJson(join(dir, 'matches.json'), {
    causes: {
      'W1.1': { match: 'new', outcome: 'part change', fixType: 'clarified rule', fixReason: 'No check can read intent.' },
    },
    gaps: {},
  });
  const member = (convId) => ({ harness: 'Copilot CLI', id: convId });
  putJson(poolFile, {
    skill: 'incubate',
    entries: { 1: member(otherId), 2: member(id), 4: member(otherId), 5: member(id) },
    pool: [
      { ...member(id), text: 'first entry' },
      { ...member(otherId), text: 'second entry' },
    ],
    notices: ['notice: no-conversation-log: Claude Code'],
    picked: { ...member(id), from: 'tokens 5' },
  });

  const summaryName = `2026-11-30-1405-${name}-incubate.md`;
  const draftFile = join(dir, 'summary-draft.md');
  return {
    proj,
    dir,
    exec,
    key,
    summaryName,
    summaryPath: join(w.summaries, summaryName),
    draftFile,
    draft: () => exec(['observation-review', dir, '--pool', poolFile], DRAFT_NOW),
    approve: () => exec(['approve', dir]),
    readDraft: () => readFileSync(draftFile, 'utf8'),
    unknownFile: join(dir, 'unknown-types.json'),
  };
}

function drafted(p) {
  const res = p.draft();
  assert.equal(res.status, 0, `observation-review must succeed: ${res.text}`);
  return res;
}

function approved(p) {
  const res = p.approve();
  assert.equal(res.status, 0, `approve must succeed: ${res.text}`);
  return res;
}

test('[R109-01] an approved run shows an unseen type as yes, adds its pair to the seen-types file, and commits it', (t) => {
  const w = world(t);
  const p = project(w, 'Sched', { claude: { 'bridge-session': 1 } });
  drafted(p);
  assert.deepEqual(rowsOf(p.readDraft()), [row('Claude Code', 'bridge-session', 1, 1, 'yes')]);

  approved(p);

  assert.deepEqual(rowsOf(readFileSync(p.summaryPath, 'utf8')), [row('Claude Code', 'bridge-session', 1, 1, 'yes')]);
  assert.equal(readFileSync(w.seenFile, 'utf8'), seenText([BRIDGE]));
  assert.ok(w.committed().includes(SEEN_REL), `committed: ${w.committed().join(', ')}`);
  assert.equal(w.porcelain(w.home), '', 'the seen-types file is committed, not left dirty');
});

test('[R109-02] a pair seen in one Project Repo is no in a run of a second Project Repo', (t) => {
  const w = world(t);
  const a = project(w, 'Sched', { claude: { 'bridge-session': 1 } });
  const b = project(w, 'Plan', { claude: { 'bridge-session': 1 } });
  drafted(a);
  approved(a);

  drafted(b);

  assert.deepEqual(rowsOf(b.readDraft()), [row('Claude Code', 'bridge-session', 1, 1, 'no')]);
});

test('[R109-03] a run that showed yes and stopped after observation-review leaves the file unchanged and the next draft yes', (t) => {
  const old = { harness: 'Copilot CLI', type: 'old.type' };
  const seeded = seenText([old]);
  const w = world(t, { seen: seeded });
  const p = project(w, 'Sched', { claude: { 'bridge-session': 1 } });

  drafted(p);
  assert.deepEqual(rowsOf(p.readDraft()), [row('Claude Code', 'bridge-session', 1, 1, 'yes')]);
  assert.equal(readFileSync(w.seenFile, 'utf8'), seeded);

  drafted(p);

  assert.deepEqual(rowsOf(p.readDraft()), [row('Claude Code', 'bridge-session', 1, 1, 'yes')]);
  assert.equal(readFileSync(w.seenFile, 'utf8'), seeded);
  assert.equal(w.porcelain(w.home), '');
});

test('[R109-04] an unreadable seen-types file flags every row yes, adds a seen-types-unreadable notice, and the draft still exits 0', (t) => {
  const w = world(t, { seen: '{{broken' });
  const p = project(w, 'Sched', { claude: { 'bridge-session': 2 }, copilot: { 'instruction.update_delivery': 1 } });

  const res = p.draft();

  assert.equal(res.status, 0, res.text);
  const draft = p.readDraft();
  assert.deepEqual(rowsOf(draft), [
    row('Copilot CLI', 'instruction.update_delivery', 1, 1, 'yes'),
    row('Claude Code', 'bridge-session', 2, 1, 'yes'),
  ]);
  assert.ok(noticeLines(draft).includes(`notice: seen-types-unreadable: ${w.seenFile}`), `notices: ${noticeLines(draft).join(' | ')}`);
  assert.equal(readFileSync(w.seenFile, 'utf8'), '{{broken', 'observation-review does not rewrite the file');
});

test('[R109-05] with no seen-types file, an approved run creates it holding this run\'s pairs', (t) => {
  const w = world(t);
  const p = project(w, 'Sched', { claude: { 'bridge-session': 1 }, copilot: { 'instruction.update_delivery': 1 } });
  drafted(p);
  assert.equal(existsSync(w.seenFile), false, 'the draft creates no seen-types file');

  approved(p);

  assert.equal(readFileSync(w.seenFile, 'utf8'), seenText([{ harness: 'Copilot CLI', type: 'instruction.update_delivery' }, BRIDGE]));
});

test('[R109-06] an approved run rewrites an unreadable seen-types file with only this run\'s pairs', (t) => {
  const w = world(t, { seen: '{{broken' });
  const p = project(w, 'Sched', { claude: { 'bridge-session': 1 } });
  drafted(p);

  approved(p);

  assert.equal(readFileSync(w.seenFile, 'utf8'), seenText([BRIDGE]));
  assert.ok(w.committed().includes(SEEN_REL), `committed: ${w.committed().join(', ')}`);
});

test('[R109-07] a pair no log holds any more stays in the seen-types file after an approved run', (t) => {
  const old = { harness: 'Copilot CLI', type: 'old.type' };
  const w = world(t, { seen: seenText([old]) });
  const p = project(w, 'Sched', { claude: { 'bridge-session': 1 } });
  drafted(p);

  approved(p);

  assert.equal(readFileSync(w.seenFile, 'utf8'), seenText([old, BRIDGE]));
});

test('[R109-08] the seen-types file holds only the keys format and types, and each entry only harness and type', (t) => {
  const w = world(t);
  const p = project(w, 'Sched', { claude: { 'bridge-session': 3 }, copilot: { 'instruction.update_delivery': 2 } });
  drafted(p);

  approved(p);

  const file = readJson(w.seenFile);
  assert.deepEqual(Object.keys(file).sort(), ['format', 'types']);
  assert.equal(file.format, 1);
  assert.equal(file.types.length, 2);
  for (const entry of file.types) assert.deepEqual(Object.keys(entry).sort(), ['harness', 'type']);
});

test('[R109-09] approve rejects an unknown-types.json edited after observation-review and writes nothing', (t) => {
  const w = world(t);
  const p = project(w, 'Sched', { claude: { 'bridge-session': 1 } });
  drafted(p);
  const edited = readJson(p.unknownFile);
  assert.ok(edited.rows.length > 0, 'unknown-types.json has the row');
  edited.rows[0].records += 1;
  putJson(p.unknownFile, edited);
  const before = {
    home: snapshot(w.home),
    head: w.head(),
    status: w.porcelain(w.home),
    input: snapshot(p.dir),
    project: w.porcelain(p.proj),
  };

  const res = p.approve();

  assert.deepEqual(res.lines, ['skill-review: review-invalid: review-draft.json: unknown-types.json changed; rerun observation-review'], res.text);
  assert.equal(res.status, 1);
  assert.deepEqual(snapshot(w.home), before.home);
  assert.equal(w.head(), before.head);
  assert.equal(w.porcelain(w.home), before.status);
  assert.deepEqual(snapshot(p.dir), before.input);
  assert.equal(w.porcelain(p.proj), before.project);
  assert.equal(existsSync(w.seenFile), false);
});

test('[R107-02] an unseen type comes first in the table, ahead of seen types with more records', (t) => {
  const seen = [
    { harness: 'Copilot CLI', type: 'session.permission_grants_recorded' },
    { harness: 'Copilot CLI', type: 'zz.busy_seen' },
  ];
  const w = world(t, { seen: seenText(seen) });
  const p = project(w, 'Sched', {
    copilot: { 'instruction.update_delivery': 14, 'session.permission_grants_recorded': 2, 'zz.busy_seen': 30 },
  });

  drafted(p);

  assert.deepEqual(rowsOf(p.readDraft()), [
    row('Copilot CLI', 'instruction.update_delivery', 14, 1, 'yes'),
    row('Copilot CLI', 'zz.busy_seen', 30, 1, 'no'),
    row('Copilot CLI', 'session.permission_grants_recorded', 2, 1, 'no'),
  ]);
});

test('[R107-09] the written Executive Summary ends with ## Notices and then ## Unknown Record Types, equal to the draft\'s table', (t) => {
  const w = world(t);
  const p = project(w, 'Sched', { claude: { 'bridge-session': 1 } });
  drafted(p);
  const draft = p.readDraft();
  assert.ok(headings(draft).includes('## Notices'), `the draft has a ## Notices section: ${headings(draft).join(' | ')}`);

  approved(p);

  const summary = readFileSync(p.summaryPath, 'utf8');
  assert.deepEqual(headings(summary).slice(-2), ['## Notices', TABLE_HEAD]);
  const tail = (text) => text.slice(text.indexOf(`\n${TABLE_HEAD}\n`));
  assert.ok(tail(summary).startsWith(`\n${TABLE_HEAD}\n`));
  assert.equal(tail(summary), tail(draft));
});

test('[R107-10] without a reviewer log, approve puts reviewer-log-missing in ## Notices before ## Unknown Record Types', (t) => {
  const w = world(t);
  const p = project(w, 'Sched', { claude: { 'bridge-session': 1 } });
  drafted(p);

  approved(p);

  const summary = readFileSync(p.summaryPath, 'utf8');
  const all = lines(summary);
  const missing = all.findIndex((l) => l.replace(/^- /, '').startsWith('notice: reviewer-log-missing'));
  assert.ok(missing >= 0, `notice present:\n${summary}`);
  assert.ok(missing > all.indexOf('## Notices'), 'after the ## Notices heading');
  assert.ok(missing < all.indexOf(TABLE_HEAD), 'before the ## Unknown Record Types heading');
  assert.ok(noticeLines(summary).some((l) => l.startsWith('notice: reviewer-log-missing')));
});

test('[R62-27] an approved run commits exactly the summary, ledger.md, review-record.json, and seen-record-types.json under skill-review/', (t) => {
  const w = world(t);
  const p = project(w, 'Sched', { claude: { 'bridge-session': 1 } });
  drafted(p);
  const before = w.head();

  approved(p);

  assert.notEqual(w.head(), before);
  assert.deepEqual(w.committed(), [
    'skill-review/ledger.md',
    'skill-review/review-record.json',
    SEEN_REL,
    `skill-review/summaries/${p.summaryName}`,
  ]);
});
