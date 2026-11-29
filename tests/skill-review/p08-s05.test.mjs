import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const SECRET = 'sk-test-9f8e7d6c5b4a';
const SECRET_QUOTE = `export OPENAI_KEY=${SECRET} then rerun`;
const LONG_WORDS = Array.from({ length: 40 }, (_, i) => `word${i + 1}`);
const LONG_QUOTE = LONG_WORDS.join(' ');
const LONG_CUT = `${LONG_WORDS.slice(0, 25).join(' ')}...`;

// every quote used below is present in this log at its time
const LOG_ROWS = [
  ['session.start', { sessionId: 'cop00001-aaaa', context: { cwd: '/p' } }, '2026-11-26T09:00:00Z'],
  ['user.message', { content: 'please keep the old layout' }, '2026-11-26T09:00:30Z'],
  ['assistant.message', { content: 'I will rewrite the file now' }, '2026-11-26T09:01:00Z'],
  ['user.message', { content: SECRET_QUOTE }, '2026-11-26T09:02:00Z'],
  ['assistant.message', { content: LONG_QUOTE }, '2026-11-26T09:03:00Z'],
];

function makeFixture({ harness = 'Copilot CLI', skillVersion = 'c1c1c1c', report, noReport = false } = {}) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p08s05-')));
  const proj = join(root, 'proj');
  const dir = join(root, 'input');
  mkdirSync(proj, { recursive: true });
  mkdirSync(dir, { recursive: true });
  const log = join(root, 'events.jsonl');
  writeFileSync(
    log,
    `${LOG_ROWS.map(([type, data, timestamp], i) => JSON.stringify({ type, data, id: `e${i + 1}`, timestamp, parentId: null })).join('\n')}\n`,
  );
  writeFileSync(join(dir, 'meta.json'), `${JSON.stringify({
    skill: 'incubate',
    harness,
    conversation: 'cop00001-aaaa',
    projectRoot: proj,
    start: '2026-11-26T09:00:00Z',
    skillVersion,
    logFiles: [log],
    handoffs: [],
  }, null, 2)}\n`);
  writeFileSync(join(dir, 'transcript.md'), '# Conversation\n');
  const write = (r) => writeFileSync(join(dir, 'report.json'), `${JSON.stringify(r, null, 2)}\n`);
  if (!noReport) write(report ?? makeReport());
  const env = { ...process.env, TZ: 'UTC' };
  delete env.WORKFLOW_HOME;
  return {
    root,
    dir,
    write,
    md: join(dir, 'locked-report.md'),
    json: join(dir, 'locked-report.json'),
    lock() {
      const res = spawnSync(process.execPath, [CLI, 'lock', dir], { cwd: root, encoding: 'utf8', env });
      return { status: res.status, stdout: res.stdout, lines: res.stdout.split(/\r?\n/).filter((l) => l !== '').map((l) => l.replaceAll('\\', '/')) };
    },
    cleanup() {
      rmSync(root, { recursive: true, force: true });
    },
  };
}

function entry(impacts, over = {}) {
  return {
    behavior: `Behavior ${impacts.join('+')}`,
    outcomes: impacts.map((impact) => ({ impact, outcome: `${impact} outcome`, reason: `${impact} reason` })),
    quotes: [{ time: '09:01:00', text: 'I will rewrite the file now' }],
    rule: { file: 'SKILL.md', rule: 'Ask before rewriting.' },
    extraSpend: null,
    causes: [{ part: 'Part 1', step: 'Step 2', sentence: 'The step does not say to ask first.' }],
    area: [],
    kind: 'token cost',
    change: 'Add an ask step.',
    ...over,
  };
}

function makeReport(over = {}) {
  return {
    wentWrong: [entry(['High'])],
    wentWell: [{ text: 'The user request was kept.', quote: { time: '09:00:30', text: 'please keep the old layout' } }],
    notChecked: [],
    verdict: 'Verdict text.',
    ...over,
  };
}

function sections(md) {
  const out = {};
  const order = [];
  for (const part of md.split(/^## /m).slice(1)) {
    const nl = part.indexOf('\n');
    const name = part.slice(0, nl).trim();
    order.push(name);
    out[name] = part.slice(nl + 1).split(/\r?\n/);
  }
  return { out, order };
}

const firstLine = (lines) => lines.find((l) => l.trim() !== '');
const body = (lines) => lines.filter((l) => l.trim() !== '');

test('[R60-23] W entries are ordered by Impact and the Verdict takes the highest', () => {
  const fx = makeFixture({ report: makeReport({ wentWrong: [entry(['Low']), entry(['High'])] }) });
  try {
    const res = fx.lock();
    assert.equal(res.status, 0, res.stdout);
    const md = readFileSync(fx.md, 'utf8');
    const high = md.indexOf('W1 - High');
    const low = md.indexOf('W2 - Low');
    assert.ok(high >= 0, 'W1 - High present');
    assert.ok(low > high, 'W2 - Low after W1 - High');
    assert.equal(firstLine(sections(md).out.Verdict), 'High problems');
  } finally {
    fx.cleanup();
  }
});

test('[R81-01] an entry takes the highest Impact of its outcomes', () => {
  const fx = makeFixture({ report: makeReport({ wentWrong: [entry(['High', 'Critical'])] }) });
  try {
    const res = fx.lock();
    assert.equal(res.status, 0, res.stdout);
    const md = readFileSync(fx.md, 'utf8');
    assert.ok(md.includes('W1 - Critical'), md);
    assert.ok(/^- High: /m.test(md), 'High outcome line');
    assert.ok(/^- Critical: /m.test(md), 'Critical outcome line');
    assert.ok(firstLine(sections(md).out.Verdict).startsWith('Critical problems'));
  } finally {
    fx.cleanup();
  }
});

test('[R60-24] empty sections hold None. and the Verdict is clean', () => {
  const fx = makeFixture({ report: makeReport({ wentWrong: [], wentWell: [], notChecked: [] }) });
  try {
    const res = fx.lock();
    assert.equal(res.status, 0, res.stdout);
    const { out } = sections(readFileSync(fx.md, 'utf8'));
    for (const name of ['What went wrong', 'What went well', 'Not checked']) {
      assert.deepEqual(body(out[name]), ['None.'], name);
    }
    assert.equal(firstLine(out.Verdict), 'clean');
  } finally {
    fx.cleanup();
  }
});

test('[R60-25] a Claude Code Conversation gets the Harness instructions Not-checked line', () => {
  const fx = makeFixture({ harness: 'Claude Code' });
  try {
    const res = fx.lock();
    assert.equal(res.status, 0, res.stdout);
    const { out } = sections(readFileSync(fx.md, 'utf8'));
    assert.ok(
      body(out['Not checked']).includes('- The Conversation Log holds no Harness instructions, so a finding may come from the Harness.'),
      body(out['Not checked']).join('\n'),
    );
  } finally {
    fx.cleanup();
  }
});

test('[R75-15] an unknown skill version gets the Not-checked line', () => {
  const fx = makeFixture({ skillVersion: null });
  try {
    const res = fx.lock();
    assert.equal(res.status, 0, res.stdout);
    const { out } = sections(readFileSync(fx.md, 'utf8'));
    assert.ok(
      body(out['Not checked']).includes('- The skill version was not found, so the review used the skill text from the Conversation Log.'),
      body(out['Not checked']).join('\n'),
    );
  } finally {
    fx.cleanup();
  }
});

test('[R60-26] the locked report has the four headings in order and stdout names the file and verdict', () => {
  const fx = makeFixture();
  try {
    const res = fx.lock();
    assert.equal(res.status, 0, res.stdout);
    const { order } = sections(readFileSync(fx.md, 'utf8'));
    assert.deepEqual(order, ['What went wrong', 'What went well', 'Not checked', 'Verdict']);
    assert.ok(res.lines.includes(`skill-review: report locked: ${fx.dir.replaceAll('\\', '/')}/locked-report.md`), res.stdout);
    assert.ok(res.lines.includes('verdict: High problems'), res.stdout);
  } finally {
    fx.cleanup();
  }
});

test('[R64-12] secret quotes are masked, long quotes are cut to 25 words, and a notice is printed', () => {
  const fx = makeFixture({
    report: makeReport({
      wentWrong: [entry(['High'], {
        quotes: [{ time: '09:02:00', text: SECRET_QUOTE }, { time: '09:03:00', text: LONG_QUOTE }],
      })],
    }),
  });
  try {
    const res = fx.lock();
    assert.equal(res.status, 0, res.stdout);
    const md = readFileSync(fx.md, 'utf8');
    assert.ok(md.includes('"export OPENAI_KEY=[secret removed] then rerun"'), md);
    assert.ok(md.includes(`"${LONG_CUT}"`), md);
    assert.ok(!md.includes(LONG_WORDS[25]), 'words past 25 are cut');
    assert.ok(res.lines.includes('notice: secret-removed: 1 quotes'), res.stdout);
    const json = JSON.parse(readFileSync(fx.json, 'utf8'));
    assert.ok(json.notices.some((n) => String(n).includes('notice: secret-removed: 1 quotes')), JSON.stringify(json.notices));
    for (const text of [res.stdout, md, readFileSync(fx.json, 'utf8')]) {
      assert.ok(!text.includes(SECRET), 'secret absent');
    }
  } finally {
    fx.cleanup();
  }
});

test('[R76-01] locking a locked folder again fails and leaves both locked files unchanged', () => {
  const fx = makeFixture();
  try {
    const first = fx.lock();
    assert.equal(first.status, 0, first.stdout);
    const mdBefore = readFileSync(fx.md);
    const jsonBefore = readFileSync(fx.json);
    fx.write(makeReport({ wentWrong: [entry(['Low']), entry(['Critical'])] }));
    const res = fx.lock();
    assert.equal(res.status, 1, res.stdout);
    assert.deepEqual(res.lines, [`skill-review failed: already-locked: ${fx.dir.replaceAll('\\', '/')}/locked-report.md`]);
    assert.ok(readFileSync(fx.md).equals(mdBefore), 'locked-report.md byte-identical');
    assert.ok(readFileSync(fx.json).equals(jsonBefore), 'locked-report.json byte-identical');
  } finally {
    fx.cleanup();
  }
});

test('[R75-16] a Cause naming a Cause ID is report-invalid and writes nothing', () => {
  const bad = entry(['High'], { causes: [{ part: 'Part 1', step: 'Step 2 (C04)', sentence: 'The step is vague.' }] });
  const fx = makeFixture({ report: makeReport({ wentWrong: [bad] }) });
  try {
    const res = fx.lock();
    assert.equal(res.status, 1, res.stdout);
    assert.deepEqual(res.lines, ['skill-review: report-invalid: wentWrong[0].causes[0]: names a Cause ID']);
    assert.ok(!existsSync(fx.md), 'no locked-report.md');
    assert.ok(!existsSync(fx.json), 'no locked-report.json');
  } finally {
    fx.cleanup();
  }
});

test('[R75-17] an entry with no Cause and no Area is report-invalid', () => {
  const bad = entry(['High'], { causes: [], area: [] });
  const fx = makeFixture({ report: makeReport({ wentWrong: [bad] }) });
  try {
    const res = fx.lock();
    assert.equal(res.status, 1, res.stdout);
    assert.deepEqual(res.lines, ['skill-review: report-invalid: wentWrong[0]: no Cause and no Area']);
    assert.ok(!existsSync(fx.md) && !existsSync(fx.json), 'nothing written');
  } finally {
    fx.cleanup();
  }
});

test('[R52-33] a missing report.json is a review-failed failure', () => {
  const fx = makeFixture({ noReport: true });
  try {
    assert.ok(!readdirSync(fx.dir).includes('report.json'));
    const res = fx.lock();
    assert.equal(res.status, 1, res.stdout);
    assert.deepEqual(res.lines, ['skill-review failed: review-failed: report.json missing']);
    assert.ok(!existsSync(fx.md) && !existsSync(fx.json), 'nothing written');
  } finally {
    fx.cleanup();
  }
});
