// P55 S02: every full suite run fills the Slow Test List.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { inspect } from 'node:util';
import { gateRepo } from '../../support/gate-repo.mjs';
import { files, lines, read, repoRoot } from '../../support/harness.mjs';

const PROGRAM = 'core/skills/work-planner/scripts/slow-tests.mjs';
const LIST = '.workflow/slow-tests.json';
const SKILL = 'core/skills/pull-work/SKILL.md';

// Runs slow-tests.mjs from the root of the fixture repository.
function slowTests(gate, ...args) {
  const env = { ...process.env };
  delete env.WORKFLOW_HOME;
  delete env.NODE_OPTIONS;
  const res = spawnSync(process.execPath, [join(repoRoot, PROGRAM), ...args], {
    cwd: gate.dir,
    encoding: 'utf8',
    env,
  });
  return { status: res.status, stdout: res.stdout, stderr: res.stderr };
}

const printed = (result) => result.stdout.split(/\r?\n/).filter((line) => line !== '');

const listPath = (gate) => join(gate.dir, LIST);
const listText = (gate) => readFileSync(listPath(gate), 'utf8');

const serialized = (tests) => `${JSON.stringify({ tests }, null, 2)}\n`;

// The result file of one full run as the reporter of gate-suites.mjs writes it. A case is `{ title, ms, file }`;
// without `ms` its block has no duration.
function tapText(dir, cases) {
  const results = cases.flatMap(({ title, ms, file }, index) => {
    const path = join(dir, file);
    return [
      `# Subtest: ${title}`,
      `ok ${index + 1} - ${title}`,
      '  ---',
      ...(ms === undefined ? [] : [`  duration_ms: ${ms}`]),
      "  type: 'test'",
      `  location: ${inspect(`${path}:3:1`, { breakLength: Infinity })}`,
      `  started: ${inspect(path, { breakLength: Infinity })}`,
      '  ...',
    ];
  });
  return [
    'TAP version 13',
    ...results,
    `1..${cases.length}`,
    `# tests ${cases.length}`,
    `# pass ${cases.length}`,
    '# fail 0',
    '',
  ].join('\n');
}

// Writes the test files of `cases`, commits them, and saves the results of a full run of P04 that holds them.
// `ended: false` leaves the record as a run leaves it before it ends.
function savedRun(gate, cases, { ended = true } = {}) {
  for (const file of new Set(cases.map((entry) => entry.file))) {
    gate.tests(
      file,
      cases.filter((entry) => entry.file === file).map(({ title }) => ({ title })),
    );
  }
  const head = gate.commit('test(calc): add slow cases');
  const folder = gate.results();
  mkdirSync(folder, { recursive: true });
  const suite = ended
    ? {
        head,
        command: 'node --test "tests/calc/*.test.mjs"',
        files: [...new Set(cases.map((entry) => entry.file))].sort(),
        ended: true,
        breaks: [],
        alone: [],
        unnamed: false,
      }
    : null;
  writeFileSync(join(folder, 'state.json'), `${JSON.stringify({ version: 2, mutation: null, suite, late: null })}\n`);
  writeFileSync(join(folder, 'own-1.tap'), tapText(gate.dir, cases));
}

const slowCase = (file) => ({ title: 'totals a long ledger', ms: 4000, file });

test('[R217-10] the first fill lists only the slow file, and a second fill changes nothing', () => {
  const gate = gateRepo();
  try {
    const slow = 'tests/calc/p01-s01.test.mjs';
    const fast = 'tests/calc/p01-s02.test.mjs';
    savedRun(gate, [
      { title: 'first total', ms: 3000, file: slow },
      { title: 'second total', ms: 1500, file: slow },
      ...Array.from({ length: 9 }, (_, index) => ({ title: `row ${index + 1}`, ms: 2900, file: fast })),
    ]);

    const first = slowTests(gate, 'fill', 'calc', 'P04');
    assert.deepEqual(printed(first), ['Slow tests: 1 added, 1 waiting'], first.stderr);
    assert.equal(first.status, 0, first.stderr);
    assert.deepEqual(JSON.parse(listText(gate)), { tests: [{ path: slow, state: 'waiting', seconds: 4.5 }] });

    const before = listText(gate);
    const second = slowTests(gate, 'fill', 'calc', 'P04');
    assert.equal(second.stdout, '', second.stderr);
    assert.equal(second.status, 0, second.stderr);
    assert.equal(listText(gate), before);
  } finally {
    gate.cleanup();
  }
});

test('[R217-11] fill reads the results of a real gate run and lists no locked unit suite', () => {
  const acceptance = 'tests/calc/a.test.mjs';
  const unit = 'tests/calc/unit/b.test.mjs';
  const gate = gateRepo({ products: {}, suite: `node --test "${acceptance}" "${unit}"` });
  try {
    gate.tests(acceptance, [{ title: 'a totals a ledger' }]);
    gate.tests(unit, [{ title: 'b rounds a total' }]);
    gate.commit('test(calc): add a and b');
    const run = gate.run('run', 'calc', 'P04');
    assert.equal(run.status, 0, `${run.stdout}${run.stderr}`);

    const saved = join(gate.results(), 'own-1.tap');
    const text = readFileSync(saved, 'utf8');
    assert.match(text, /^ok \d+ - a totals a ledger$/m);
    assert.match(text, /^ok \d+ - b rounds a total$/m);
    writeFileSync(saved, text.replace(/duration_ms: [\d.]+/g, 'duration_ms: 3400'));

    const result = slowTests(gate, 'fill', 'calc', 'P04');
    assert.equal(result.status, 0, `${result.stdout}${result.stderr}`);
    assert.deepEqual(printed(result), ['Slow tests: 1 added, 1 waiting'], result.stderr);
    assert.deepEqual(JSON.parse(listText(gate)), { tests: [{ path: acceptance, state: 'waiting', seconds: 3.4 }] });
  } finally {
    gate.cleanup();
  }
});

test('[R217-12] results without times, or without an ended run, are reported as not measured', () => {
  const cases = [{ title: 'totals a long ledger', file: 'tests/calc/a.test.mjs' }];
  const faults = [
    {
      cases,
      options: {},
      line: 'Slow tests: not measured - the results hold no times',
    },
    {
      cases: [slowCase('tests/calc/a.test.mjs')],
      options: { ended: false },
      line: 'Slow tests: not measured - no full suite run that ended',
    },
  ];
  for (const fault of faults) {
    const gate = gateRepo();
    try {
      savedRun(gate, fault.cases, fault.options);
      const result = slowTests(gate, 'fill', 'calc', 'P04');
      assert.deepEqual(printed(result), [fault.line], result.stderr);
      assert.equal(result.status, 0, result.stderr);
      assert.equal(existsSync(listPath(gate)), false, 'no list is written');
    } finally {
      gate.cleanup();
    }
  }
});

test('[R217-13] fill leaves a list that is no JSON as it is', () => {
  const gate = gateRepo();
  try {
    const broken = '{ "tests": [\n';
    gate.write(LIST, broken);
    savedRun(gate, [slowCase('tests/calc/a.test.mjs')]);

    const result = slowTests(gate, 'fill', 'calc', 'P04');
    assert.deepEqual(printed(result), ['Slow Test List not valid - not valid JSON'], result.stderr);
    assert.equal(result.status, 2, result.stderr);
    assert.equal(listText(gate), broken);
  } finally {
    gate.cleanup();
  }
});

// Commits the list alone and checks the commit, the staged file, and that a second run makes no commit.
function assertCommitsListOnly(gate) {
  gate.write('notes.txt', 'staged change\n');
  gate.git('add', 'notes.txt');
  const before = gate.git('rev-parse', 'HEAD');
  const text = listText(gate);

  const first = slowTests(gate, 'commit', 'calc');
  assert.deepEqual(printed(first), ['Slow Test List committed'], first.stderr);
  assert.equal(first.status, 0, first.stderr);
  assert.equal(gate.git('log', '-1', '--format=%s'), 'docs(calc): update slow test list');
  assert.equal(gate.git('rev-parse', 'HEAD~1'), before);
  assert.equal(gate.git('show', '--name-only', '--format=', 'HEAD'), LIST);
  assert.equal(gate.git('diff', '--cached', '--name-only'), 'notes.txt');
  assert.equal(listText(gate), text);

  const head = gate.git('rev-parse', 'HEAD');
  const second = slowTests(gate, 'commit', 'calc');
  assert.equal(second.stdout, '', second.stderr);
  assert.equal(second.status, 0, second.stderr);
  assert.equal(gate.git('rev-parse', 'HEAD'), head);
  assert.equal(gate.git('diff', '--cached', '--name-only'), 'notes.txt');
}

test('[R217-14] commit commits the changed list alone and keeps other staged files staged', () => {
  const entry = { path: 'tests/calc/sum.test.mjs', state: 'waiting', seconds: 4.5 };
  // A list that HEAD holds, and the list that the first fill creates.
  for (const tracked of [true, false]) {
    const gate = gateRepo();
    try {
      gate.git('config', 'user.name', 't');
      gate.git('config', 'user.email', 't@t');
      if (tracked) {
        gate.write(LIST, serialized([entry]));
        gate.commit('docs(calc): add the list');
      }
      gate.write(LIST, serialized([{ ...entry, seconds: 5.2 }]));
      assertCommitsListOnly(gate);
    } finally {
      gate.cleanup();
    }
  }
});

// The lines from the heading that starts with `heading` to the next `## ` heading outside a fence.
function section(path, heading) {
  const all = lines(path);
  const start = all.findIndex((line) => line.startsWith(heading));
  assert.notEqual(start, -1, `expected a line starting \`${heading}\` in ${path}`);
  let fenced = false;
  const end = all.findIndex((line, i) => {
    if (i <= start) return false;
    if (line.startsWith('```')) fenced = !fenced;
    return !fenced && line.startsWith('## ');
  });
  return all.slice(start, end === -1 ? all.length : end);
}

test('[R217-17] pull-work runs fill and commit after every full suite run', () => {
  const hits = section(SKILL, '## Gate').filter((line) => line.startsWith('- Slow tests:'));
  assert.equal(hits.length, 1, 'expected exactly one line starting `- Slow tests:` under `## Gate`');
  const markers = [
    'slow-tests.mjs fill <slug> <PNN>',
    'slow-tests.mjs commit <slug>',
    'gate-suites.mjs run',
    'gate-suites.mjs rerun',
    'Branch Landing',
    'completion commit',
    'Late Fix',
    'small',
    'Brief',
  ];
  for (const marker of markers) {
    assert.ok(hits[0].includes(marker), `expected the \`- Slow tests:\` line to contain \`${marker}\``);
  }
  const rows = section(SKILL, '## Commits').filter((line) => line.startsWith('|'));
  assert.ok(
    rows.some((row) => row.includes('docs(<slug>): update slow test list')),
    'expected a row of the `## Commits` table with `docs(<slug>): update slow test list`',
  );
  const step = section(SKILL, '## Branch Landing').find((line) => line.startsWith('1. '));
  assert.ok(step?.includes('- Slow tests:'), 'expected step 1 of `## Branch Landing` to name `- Slow tests:`');
});

test('[Q-records-cost-no-context] no skill, reference, or agent names the list file', () => {
  const skills = files('core/skills').filter(
    (path) => path.endsWith('/SKILL.md') || /^core\/skills\/[^/]+\/references\//.test(path),
  );
  const agents = readdirSync(join(repoRoot, 'core/agents'))
    .filter((name) => name.endsWith('.agent.md'))
    .map((name) => `core/agents/${name}`);
  assert.ok(skills.includes(SKILL) && agents.length > 0, 'expected the skills and agents to be found');
  const naming = [...skills, ...agents].filter((path) => read(path).includes('slow-tests.json'));
  assert.deepEqual(naming, []);
  assert.ok(read(SKILL).includes('slow-tests.mjs'), 'expected pull-work to name `slow-tests.mjs`');
});
