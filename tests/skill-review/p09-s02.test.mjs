import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const ARTIFACT = '.workflow/sessions/context-1.md';
const HANDOFF = { writingSkill: 'brain-storm', usingSkill: 'behavior-spec', artifact: ARTIFACT };
const AREAS = `## ${ARTIFACT}\n\n- 5: inputs\n`;

// `<BS>`: a behavior-spec Conversation that read one brain-storm Session
const BS = {
  skill: 'behavior-spec',
  handoffs: [{ writingSkill: 'brain-storm', artifact: ARTIFACT, commit: '0123456789abcdef0123456789abcdef01234567' }],
};

// every quote used below is present in this log at its time
const LOG_ROWS = [
  ['session.start', { sessionId: 'cop00001-aaaa', context: { cwd: '/p' } }, '2026-11-26T09:00:00Z'],
  ['user.message', { content: 'please keep the old layout' }, '2026-11-26T09:00:30Z'],
  ['assistant.message', { content: 'I will rewrite the file now' }, '2026-11-26T09:01:00Z'],
];

function makeFixture({ meta = {}, entry, areas } = {}) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p09s02-')));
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
    harness: 'Copilot CLI',
    conversation: 'cop00001-aaaa',
    projectRoot: proj,
    start: '2026-11-26T09:00:00Z',
    skillVersion: 'c1c1c1c',
    logFiles: [log],
    handoffs: [],
    ...meta,
  }, null, 2)}\n`);
  writeFileSync(join(dir, 'transcript.md'), '# Conversation\n');
  if (areas !== undefined) writeFileSync(join(dir, 'areas.md'), areas);
  writeFileSync(join(dir, 'report.json'), `${JSON.stringify({
    wentWrong: [entry],
    wentWell: [{ text: 'The user request was kept.', quote: { time: '09:00:30', text: 'please keep the old layout' } }],
    notChecked: [],
    verdict: 'Verdict text.',
  }, null, 2)}\n`);
  const env = { ...process.env, TZ: 'UTC' };
  delete env.WORKFLOW_HOME;
  delete env.SKILL_REVIEW_NOW;
  const md = join(dir, 'locked-report.md');
  const json = join(dir, 'locked-report.json');
  return {
    dir,
    md,
    json,
    lock() {
      const res = spawnSync(process.execPath, [CLI, 'lock', dir], { cwd: root, encoding: 'utf8', env });
      return { status: res.status, stdout: res.stdout, lines: res.stdout.split(/\r?\n/).filter((l) => l !== '').map((l) => l.replaceAll('\\', '/')) };
    },
    cleanup() {
      rmSync(root, { recursive: true, force: true });
    },
  };
}

// A What-went-wrong entry without a classifier; each test adds the one its scenario names.
function entry(over = {}) {
  return {
    behavior: 'The skill left a settled point out.',
    outcomes: [{ impact: 'High', outcome: 'The Developer redid the work.', reason: 'The point was lost.' }],
    quotes: [{ time: '09:01:00', text: 'I will rewrite the file now' }],
    rule: { file: 'SKILL.md', rule: 'Keep every settled point.' },
    extraSpend: null,
    causes: [],
    area: [],
    change: 'Add a check step.',
    ...over,
  };
}

const cause = (part) => ({ part, step: 'Step 2', sentence: 'The step does not say to check each point.' });

// An entry found at the brain-storm Handoff, traced to one Cause per named part.
function handoffEntry(parts, over = {}) {
  return entry({ handoff: ARTIFACT, causes: parts.map(cause), ...over });
}

function lockedRun(options, check) {
  const fx = makeFixture(options);
  try {
    const res = fx.lock();
    assert.equal(res.status, 0, res.stdout);
    assert.ok(res.lines.includes(`skill-review: report locked: ${fx.dir.replaceAll('\\', '/')}/locked-report.md`), res.stdout);
    const mdLines = readFileSync(fx.md, 'utf8').split(/\r?\n/);
    const observations = JSON.parse(readFileSync(fx.json, 'utf8')).observations;
    assert.equal(observations.length, 1);
    check({ mdLines, observation: observations[0] });
  } finally {
    fx.cleanup();
  }
}

function failedRun(options, problem) {
  const fx = makeFixture(options);
  try {
    const before = readdirSync(fx.dir).sort();
    const res = fx.lock();
    assert.equal(res.status, 1, res.stdout);
    assert.deepEqual(res.lines, [`skill-review: report-invalid: ${problem}`]);
    assert.ok(!existsSync(fx.md), 'no locked-report.md');
    assert.ok(!existsSync(fx.json), 'no locked-report.json');
    assert.deepEqual(readdirSync(fx.dir).sort(), before, 'no file written');
  } finally {
    fx.cleanup();
  }
}

// The line directly before `- Change to consider:`.
function lineBeforeChange(mdLines) {
  const at = mdLines.findIndex((l) => l.startsWith('- Change to consider:'));
  assert.ok(at > 0, mdLines.join('\n'));
  return mdLines[at - 1];
}

test('[R55-44] a translation miss locks on the using side with its Handoff and shows the Miss Label', () => {
  lockedRun(
    { meta: BS, entry: handoffEntry(['behavior-spec'], { missLabel: 'translation miss' }) },
    ({ mdLines, observation }) => {
      assert.equal(lineBeforeChange(mdLines), '- Miss Label: translation miss');
      assert.equal(observation.side, 'using');
      assert.deepEqual(observation.handoff, HANDOFF);
      assert.equal(observation.missLabel, 'translation miss');
      assert.equal(observation.kind, null);
      assert.equal(observation.efficiency, null);
    },
  );
});

test('[R55-45] a capture miss traced to the using skill is report-invalid', () => {
  failedRun(
    { meta: BS, entry: handoffEntry(['behavior-spec'], { missLabel: 'capture miss' }) },
    'wentWrong[0].causes: side writing needs Cause parts brain-storm',
  );
});

test('[R55-46] section never used locks on the writing side and shows the efficiency kind', () => {
  lockedRun(
    { meta: BS, entry: handoffEntry(['brain-storm'], { efficiency: 'section never used' }) },
    ({ mdLines, observation }) => {
      assert.equal(lineBeforeChange(mdLines), '- Efficiency: section never used');
      assert.equal(observation.side, 'writing');
      assert.equal(observation.efficiency, 'section never used');
      assert.equal(observation.kind, null);
      assert.equal(observation.missLabel, null);
      assert.deepEqual(observation.handoff, HANDOFF);
    },
  );
});

test('[R55-47] side both with one Cause in each skill locks as both', () => {
  lockedRun(
    { meta: BS, entry: handoffEntry(['brain-storm', 'behavior-spec'], { missLabel: 'decomposition miss', side: 'both' }) },
    ({ mdLines, observation }) => {
      assert.equal(lineBeforeChange(mdLines), '- Miss Label: decomposition miss');
      assert.equal(observation.side, 'both');
      assert.equal(observation.missLabel, 'decomposition miss');
      assert.deepEqual(observation.handoff, HANDOFF);
    },
  );
});

test('[R55-48] side both with only a writing-skill Cause is report-invalid', () => {
  failedRun(
    { meta: BS, entry: handoffEntry(['brain-storm'], { missLabel: 'decomposition miss', side: 'both' }) },
    'wentWrong[0].causes: side both needs Cause parts brain-storm, behavior-spec',
  );
});

test('[R55-49] a handoff that names no Handoff of the Conversation is report-invalid', () => {
  failedRun(
    {
      meta: BS,
      entry: handoffEntry(['behavior-spec'], { missLabel: 'translation miss', handoff: '.workflow/sessions/other.md' }),
    },
    'wentWrong[0].handoff: unknown Handoff',
  );
});

test('[R57-06] a health kind is kept in the JSON observation and gets no Kind line', () => {
  lockedRun(
    { entry: entry({ kind: 'Developer contribution', causes: [cause('incubate')] }) },
    ({ mdLines, observation }) => {
      assert.equal(observation.kind, 'Developer contribution');
      assert.equal(observation.missLabel, null);
      assert.equal(observation.efficiency, null);
      assert.equal(observation.handoff, null);
      assert.equal(observation.side, null);
      assert.deepEqual(mdLines.filter((l) => /^- Kind\b/.test(l)), []);
    },
  );
});

test('[R57-07] an entry with no classifier is report-invalid', () => {
  failedRun(
    { entry: entry({ causes: [cause('incubate')] }) },
    'wentWrong[0]: needs one of kind, missLabel, efficiency',
  );
});

test('[R57-08] an entry with both a kind and a Miss Label is report-invalid', () => {
  failedRun(
    { meta: BS, entry: handoffEntry(['behavior-spec'], { kind: 'rule adherence', missLabel: 'translation miss' }) },
    'wentWrong[0]: needs one of kind, missLabel, efficiency',
  );
});

test('[R57-09] an unlisted health kind is report-invalid', () => {
  failedRun(
    { entry: entry({ kind: 'speed', causes: [cause('incubate')] }) },
    'wentWrong[0].kind: unknown',
  );
});

test('[R83-01] a requirements miss locks with its Area and no side', () => {
  lockedRun(
    { meta: BS, areas: AREAS, entry: handoffEntry([], { missLabel: 'requirements miss', area: ['5: inputs'] }) },
    ({ mdLines, observation }) => {
      assert.ok(mdLines.includes('- Area: 5: inputs'), mdLines.join('\n'));
      assert.equal(lineBeforeChange(mdLines), '- Miss Label: requirements miss');
      assert.equal(observation.side, null);
      assert.equal(observation.missLabel, 'requirements miss');
      assert.deepEqual(observation.area, ['5: inputs']);
      assert.deepEqual(observation.causes, []);
      assert.deepEqual(observation.handoff, HANDOFF);
    },
  );
});

test('[R83-02] an Area not listed in areas.md is report-invalid', () => {
  failedRun(
    { meta: BS, areas: AREAS, entry: handoffEntry([], { missLabel: 'requirements miss', area: ['5: speed'] }) },
    'wentWrong[0].area: unknown Area 5: speed',
  );
});

test('[R83-03] a requirements miss with a Cause is report-invalid', () => {
  failedRun(
    { meta: BS, areas: AREAS, entry: handoffEntry(['brain-storm'], { missLabel: 'requirements miss', area: ['5: inputs'] }) },
    'wentWrong[0].causes: a requirements miss has no Cause',
  );
});

test('[R83-04] a health entry that names an Area is report-invalid', () => {
  failedRun(
    { meta: BS, areas: AREAS, entry: entry({ kind: 'rule adherence', causes: [cause('behavior-spec')], area: ['5: inputs'] }) },
    'wentWrong[0].area: only a requirements miss names an Area',
  );
});
