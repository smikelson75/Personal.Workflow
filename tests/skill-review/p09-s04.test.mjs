import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const HOME_REQUIRED = 'skill-review failed: home-layout-required: start the Harness with the Launch Script';

// every quote used below is present in this log at its time
const LOG_ROWS = [
  ['session.start', { sessionId: 'cop00001-aaaa', context: { cwd: '/p' } }, '2026-11-26T09:00:00Z'],
  ['user.message', { content: 'please keep the old layout' }, '2026-11-26T09:00:30Z'],
  ['assistant.message', { content: 'I will rewrite the file now' }, '2026-11-26T09:01:00Z'],
];

const REPORT = {
  wentWrong: [{
    behavior: 'The assistant rewrote the file without asking.',
    outcomes: [{ impact: 'High', outcome: 'The layout changed.', reason: 'The Developer must fix the file by hand.' }],
    quotes: [{ time: '09:01:00', text: 'I will rewrite the file now' }],
    rule: { file: 'SKILL.md', rule: 'Ask before rewriting.' },
    extraSpend: null,
    kind: 'rule adherence',
    causes: [{ part: 'incubate', step: 'Step 2', sentence: 'The step does not say to ask first.' }],
    area: [],
    change: 'Add an ask step.',
  }],
  wentWell: [{ text: 'The user request was kept.', quote: { time: '09:00:30', text: 'please keep the old layout' } }],
  notChecked: ['The subagent logs were not read.'],
  verdict: 'Verdict text.',
};

// A stored Cause with its Observations. `count` Observations all carry the Cause's Impact.
function cause(id, state, impact, over = {}) {
  const { count = 1, observationIds = null, part = 'incubate', step = 'Step 2', description = `The ${part} step ${id.slice(1)} rule is not clear.` } = over;
  return { id, state, impact, count, observationIds, part, step, description };
}

function makeRecord(specs) {
  const deep = {};
  const observations = [];
  let next = 1;
  const causes = specs.map((s) => {
    const ids = s.observationIds ?? Array.from({ length: s.count }, () => `O${String(next++).padStart(2, '0')}`);
    for (const oid of ids) {
      const conversation = `old-${oid.toLowerCase()}`;
      (deep[s.part] ??= {})[`Copilot CLI:${conversation}`] = { date: '2026-11-20', path: null };
      observations.push({
        id: oid,
        skill: s.part,
        harness: 'Copilot CLI',
        conversation,
        time: '10:00:00',
        position: 3,
        agentLog: null,
        description: 'The assistant skipped a step.',
        outcomes: [{ impact: s.impact, outcome: 'The work needed a fix.', reason: 'The Developer had to correct the result.' }],
        impact: s.impact,
        kind: 'rule adherence',
        missLabel: null,
        efficiency: null,
        side: null,
        handoff: null,
        askingSkill: null,
        area: [],
        causes: [s.id],
        recordedAt: '2026-11-20T10:30:00.000Z',
      });
    }
    const fixed = s.state === 'confirmed' || s.state === 'changed';
    return {
      id: s.id,
      part: s.part,
      step: s.step,
      description: s.description,
      state: s.state,
      impact: s.impact,
      observations: ids,
      outcome: 'part change',
      outcomeReason: null,
      fixType: fixed ? 'clarified rule' : null,
      fixReason: fixed ? 'No check can read intent.' : null,
      dismissed: null,
      answers: [],
      changeCommit: s.state === 'changed' ? 'aaaaaaa' : null,
      trackerCommitAt: null,
      confidence: null,
      chances: [],
      fixes: [],
      gapArea: null,
      follows: null,
    };
  });
  const highest = (items) => Math.max(0, ...items.map((i) => Number(i.id.slice(1))));
  return {
    format: 2,
    deep,
    handoffs: [],
    observations,
    causes,
    installs: [],
    nextObservation: highest(observations) + 1,
    nextCause: highest(causes) + 1,
  };
}

function makeFixture(specs) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p09s04-')));
  const proj = join(root, 'proj');
  const home = join(root, 'home');
  const dir = join(root, 'input');
  mkdirSync(proj, { recursive: true });
  mkdirSync(join(home, 'skill-review'), { recursive: true });
  mkdirSync(dir, { recursive: true });
  const recordFile = join(home, 'skill-review', 'review-record.json');
  writeFileSync(recordFile, `${JSON.stringify(makeRecord(specs), null, 2)}\n`);
  const recordBytes = readFileSync(recordFile);
  const log = join(root, 'events.jsonl');
  writeFileSync(
    log,
    `${LOG_ROWS.map(([type, data, timestamp], i) => JSON.stringify({ type, data, id: `e${i + 1}`, timestamp, parentId: null })).join('\n')}\n`,
  );
  writeFileSync(join(dir, 'meta.json'), `${JSON.stringify({
    skill: 'incubate',
    harness: 'Copilot CLI',
    conversation: 'cop00001-aaaa',
    projectRoot: proj,
    start: '2026-11-26T09:00:00Z',
    skillVersion: 'c1c1c1c',
    logFiles: [log],
    handoffs: [],
  }, null, 2)}\n`);
  writeFileSync(join(dir, 'transcript.md'), '# Conversation\n');
  writeFileSync(join(dir, 'report.json'), `${JSON.stringify(REPORT, null, 2)}\n`);

  const run = (command, { workflowHome = true } = {}) => {
    const env = { ...process.env, TZ: 'UTC' };
    delete env.WORKFLOW_HOME;
    delete env.SKILL_REVIEW_NOW;
    if (workflowHome) env.WORKFLOW_HOME = home;
    const res = spawnSync(process.execPath, [CLI, command, dir], { cwd: root, encoding: 'utf8', env });
    return { status: res.status, stdout: res.stdout, lines: res.stdout.split(/\r?\n/).filter((l) => l !== '').map((l) => l.replaceAll('\\', '/')) };
  };

  return {
    dir,
    shownDir: dir.replaceAll('\\', '/'),
    questionsMd: join(dir, 'recheck-questions.md'),
    questionsJson: join(dir, 'recheck-questions.json'),
    run,
    lock(options) {
      const res = run('lock', options);
      assert.equal(res.status, 0, res.stdout);
      return res;
    },
    snapshot() {
      return Object.fromEntries(readdirSync(dir).sort().map((name) => [name, readFileSync(join(dir, name), 'utf8')]));
    },
    assertRecordUnchanged() {
      assert.ok(readFileSync(recordFile).equals(recordBytes), 'Review Record byte-identical');
    },
    cleanup() {
      rmSync(root, { recursive: true, force: true });
    },
  };
}

const nonBlank = (text) => text.split(/\r?\n/).filter((l) => l.trim() !== '');

function sectionBody(md, name) {
  const part = md.split(/^## /m).slice(1).find((p) => p.slice(0, p.indexOf('\n')).trim() === name);
  assert.ok(part, `section ${name} present`);
  return nonBlank(part.slice(part.indexOf('\n') + 1));
}

test('[R76-06] recheck asks about the watching Causes of the skill and not the confirmed one', () => {
  const c10 = { step: 'Step 2', description: 'The step does not say to ask first.' };
  const c12 = { step: 'Step 4', description: 'The step does not say to keep the layout.' };
  const fx = makeFixture([
    cause('C10', 'watching', 'High', c10),
    cause('C11', 'confirmed', 'Critical', { step: 'Step 3', description: 'The step lets the skill pass its own stop.' }),
    cause('C12', 'watching', 'Medium', c12),
    cause('C13', 'watching', 'High', { part: 'brain-storm', step: 'Step 1', description: 'The branch list is read twice.' }),
  ]);
  try {
    fx.lock();
    const res = fx.run('recheck');
    assert.equal(res.status, 0, res.stdout);
    assert.deepEqual(res.lines, [
      `skill-review: recheck questions: ${fx.shownDir}/recheck-questions.md`,
      'asked: C10, C12',
    ]);
    const md = readFileSync(fx.questionsMd, 'utf8');
    assert.deepEqual(nonBlank(md), [
      '# Recheck',
      'Did this Conversation show each Cause below? Answer each one as its own item.',
      '## C10',
      'Part: incubate',
      `Step: ${c10.step}`,
      c10.description,
      '## C12',
      'Part: incubate',
      `Step: ${c12.step}`,
      c12.description,
    ]);
    assert.ok(!md.includes('C11'), md);
    assert.deepEqual(JSON.parse(readFileSync(fx.questionsJson, 'utf8')), {
      skill: 'incubate',
      asked: [
        { id: 'C10', part: 'incubate', ...c10 },
        { id: 'C12', part: 'incubate', ...c12 },
      ],
      notAsked: [],
    });
    fx.assertRecordUnchanged();
  } finally {
    fx.cleanup();
  }
});

test('[R76-07] recheck asks 10 Causes, changed first, then by Impact, Observation count, and ID', () => {
  // stored out of rank order, so the record order cannot give the answer
  const fx = makeFixture([
    ...['C28', 'C27', 'C26', 'C25', 'C24', 'C23', 'C22', 'C21'].map((id) => cause(id, 'watching', 'Low')),
    cause('C20', 'watching', 'High'),
    cause('C40', 'changed', 'Low', { count: 2 }),
    cause('C41', 'changed', 'Low', { count: 3 }),
    cause('C42', 'changed', 'High', { count: 2 }),
  ]);
  try {
    fx.lock();
    const res = fx.run('recheck');
    assert.equal(res.status, 0, res.stdout);
    assert.deepEqual(res.lines, [
      `skill-review: recheck questions: ${fx.shownDir}/recheck-questions.md`,
      'asked: C42, C41, C40, C20, C21, C22, C23, C24, C25, C26',
      'not asked: C27, C28',
    ]);
    const asked = ['C42', 'C41', 'C40', 'C20', 'C21', 'C22', 'C23', 'C24', 'C25', 'C26'];
    const md = readFileSync(fx.questionsMd, 'utf8');
    assert.deepEqual(nonBlank(md).filter((l) => l.startsWith('## ')), asked.map((id) => `## ${id}`));
    const json = JSON.parse(readFileSync(fx.questionsJson, 'utf8'));
    assert.deepEqual(json.asked.map((c) => c.id), asked);
    assert.deepEqual(json.notAsked, ['C27', 'C28']);
    fx.assertRecordUnchanged();
  } finally {
    fx.cleanup();
  }
});

test('[R76-08] with only a confirmed Cause there is no Cause to recheck', () => {
  const fx = makeFixture([cause('C11', 'confirmed', 'Critical')]);
  try {
    fx.lock();
    const res = fx.run('recheck');
    assert.equal(res.status, 0, res.stdout);
    assert.deepEqual(res.lines, ['skill-review: no Cause to recheck']);
    assert.deepEqual(JSON.parse(readFileSync(fx.questionsJson, 'utf8')).asked, []);
    assert.ok(!existsSync(fx.questionsMd), 'no recheck-questions.md');
    fx.assertRecordUnchanged();
  } finally {
    fx.cleanup();
  }
});

test('[R76-09] recheck on an unlocked folder is not-locked and writes nothing', () => {
  const fx = makeFixture([cause('C10', 'watching', 'High')]);
  try {
    const before = fx.snapshot();
    const res = fx.run('recheck');
    assert.equal(res.status, 1, res.stdout);
    assert.deepEqual(res.lines, [`skill-review failed: not-locked: ${fx.shownDir}`]);
    assert.deepEqual(fx.snapshot(), before);
    fx.assertRecordUnchanged();
  } finally {
    fx.cleanup();
  }
});

test('[R76-10] lock names the Causes past the Recheck cap under Not checked', () => {
  const ids = Array.from({ length: 11 }, (_, i) => `C${20 - i}`); // C20 down to C10
  const fx = makeFixture(ids.map((id) => cause(id, 'watching', 'Low')));
  try {
    fx.lock({ workflowHome: true });
    const md = readFileSync(join(fx.dir, 'locked-report.md'), 'utf8');
    assert.deepEqual(sectionBody(md, 'Not checked'), [
      '- The subagent logs were not read.',
      '- Not asked at the Recheck: C20.',
    ]);
    const json = JSON.parse(readFileSync(join(fx.dir, 'locked-report.json'), 'utf8'));
    assert.deepEqual(json.notChecked, ['The subagent logs were not read.', 'Not asked at the Recheck: C20.']);
    fx.assertRecordUnchanged();
  } finally {
    fx.cleanup();
  }
});

test('[R76-11] the questions file shows no state, Observation ID, or Impact', () => {
  const fx = makeFixture([
    cause('C10', 'watching', 'High', { observationIds: ['O13'], description: 'The step does not say to ask first.' }),
  ]);
  try {
    fx.lock();
    const res = fx.run('recheck');
    assert.equal(res.status, 0, res.stdout);
    const md = readFileSync(fx.questionsMd, 'utf8');
    assert.ok(md.includes('## C10'), md);
    assert.ok(md.includes('The step does not say to ask first.'), md);
    assert.ok(!/watching/i.test(md), md);
    assert.ok(!md.includes('O13'), md);
    assert.ok(!/\bhigh\b/i.test(md), md);
    fx.assertRecordUnchanged();
  } finally {
    fx.cleanup();
  }
});

test('[R67-10] recheck without WORKFLOW_HOME needs the Home layout and writes nothing', () => {
  const fx = makeFixture([cause('C10', 'watching', 'High')]);
  try {
    fx.lock();
    const before = fx.snapshot();
    const res = fx.run('recheck', { workflowHome: false });
    assert.equal(res.status, 1, res.stdout);
    assert.deepEqual(res.lines, [HOME_REQUIRED]);
    assert.deepEqual(fx.snapshot(), before);
    fx.assertRecordUnchanged();
  } finally {
    fx.cleanup();
  }
});
