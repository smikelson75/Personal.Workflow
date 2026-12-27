import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = 'core/skills/pull-work/scripts/mutation-round.mjs';
const AGENT_INSTRUCTIONS = ['AGENTS', 'md'].join('.');
const PHASE_FILE = '.workflow/plans/demo/phase-01.md';

function runRound(repoDir, args, extraEnv) {
  const env = { ...process.env, ...extraEnv };
  delete env.WORKFLOW_HOME;
  const res = spawnSync(process.execPath, [join(repoRoot, SCRIPT), ...args], {
    cwd: repoDir,
    encoding: 'utf8',
    env,
  });
  return {
    status: res.status,
    stdout: res.stdout ?? '',
    stderr: res.stderr ?? '',
  };
}

function stdoutLines(stdout) {
  const trimmed = stdout.replace(/\r?\n$/, '');
  return trimmed === '' ? [] : trimmed.split(/\r?\n/);
}

// Splits on LF / CRLF only, so U+2028, U+2029, and a lone CR stay inside their line.
function cardSection(phaseText, id) {
  const lines = phaseText.split(/\r?\n/);
  const start = lines.findIndex((line) => line.startsWith(`## ${id} - `));
  assert.notEqual(start, -1, `missing Card section ${id}`);
  const rest = lines.slice(start + 1);
  const next = rest.findIndex((line) => line.startsWith('## '));
  return next === -1 ? lines.slice(start) : lines.slice(start, start + 1 + next);
}

// Sub-bullet lines directly under a `- **<label>:**` line, or null when the label is absent.
function subBullets(section, label) {
  const idx = section.findIndex((line) => line.startsWith(`- **${label}:**`));
  if (idx === -1) {
    return null;
  }
  const subs = [];
  for (let i = idx + 1; i < section.length && /^\s+- /.test(section[i]); i += 1) {
    subs.push(section[i]);
  }
  return subs;
}

const GATE_SCRIPT = [
  "import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';",
  "const spec = JSON.parse(readFileSync(process.env.GATE_RESPONSE_FILE, 'utf8'));",
  'if (spec.payload.log) {',
  "  mkdirSync('reports', { recursive: true });",
  "  writeFileSync(spec.payload.log, 'fake mutation log\\n');",
  '}',
  'console.log(JSON.stringify(spec.payload));',
  'process.exit(spec.status);',
  '',
].join('\n');

function setupFixture() {
  const repo = tempRepo();
  // Every file added after this commit holds only changed lines.
  const emptyBase = repo.commit('empty');
  const extDir = mkdtempSync(join(tmpdir(), 'wfcore-p32-s03-'));
  const responseFile = join(extDir, 'gate-response.json');

  repo.write('.gitignore', 'reports/\n');
  repo.write(AGENT_INSTRUCTIONS, '# Demo\nStack: fake-stack\n');
  // Enough lines in each file that every survivor line exists.
  const rows = (name, from, to) =>
    Array.from({ length: to - from + 1 }, (_, i) => `export const ${name}${from + i} = ${from + i};\n`).join('');
  repo.write('src/a.mjs', `export function a(n) {\n  return n > 0 ? n + 1 : 0;\n}\n${rows('k', 4, 12)}`);
  repo.write('src/report.mjs', rows('r', 1, 100));
  repo.write('src/format.mjs', rows('f', 1, 100));
  repo.write(
    'test/unit/a.test.mjs',
    'import assert from "node:assert/strict";\nimport { test } from "node:test";\nimport { a } from "../../src/a.mjs";\ntest("a", () => assert.equal(a(1), 2));\n',
  );
  const baseSha = repo.commit('base');

  repo.write(
    '.workflow/plans/demo/plan.md',
    [
      '# Demo plan',
      '',
      '- Spec: [demo-spec.md](../../specs/demo-spec.md)',
      '- Lane: standard',
      '- Next: gate P01',
      `- Tests locked: \`${baseSha}\``,
      '- Oracle: `tests/acceptance`',
      `- Phase base: \`${emptyBase}\``,
      `- Reconciled: \`${baseSha}\``,
      '',
      '## P01 slices',
      '',
      '| Slice | Goal | Status |',
      '| --- | --- | --- |',
      '| S01 | Build a | completed |',
      '| S02 | Test a | completed |',
      '',
    ].join('\n'),
  );
  repo.write(
    PHASE_FILE,
    [
      '# P01 - Demo phase',
      '',
      '- **Outcome:** Demo works',
      '- **Covers:** R1',
      '- **Invariants:** none',
      '- **Harness:**',
      '  - run: `node --test "tests/acceptance/*.test.mjs"`',
      '  - tag: `[R1-01]`',
      '  - count: `# pass N`',
      '  - assert: `^\\s*assert|\\btest\\(`',
      '- **Gate:**',
      '  - suite: `node --test "test/unit/*.test.mjs"`',
      '  - traceability: `node trace.mjs R1`',
      `  - lock: \`git diff --exit-code ${baseSha} -- tests/acceptance\``,
      '  - mutation: fake-mut (fake-stack)',
      '',
      '## S01 - Build a',
      '',
      '- **Kind:** build',
      '- **Goal:** Build `src/a.mjs`',
      '- **Depends on:** none',
      '- **Tier:** junior',
      '- **Review:** none',
      '- **Scenarios:** none',
      '- **Acceptance tests:** none',
      '- **Files:** create `src/a.mjs`',
      '- **Patterns:** none',
      '- **Decisions:** none',
      '- **Do not:** edit outside Files',
      '- **Done when:** `node --test "test/unit/*.test.mjs"` exits 0',
      '- **Stop and report if:** blocked',
      '',
      '## S02 - Test a',
      '',
      '- **Kind:** build',
      '- **Goal:** Test `src/a.mjs`',
      '- **Depends on:** S01',
      '- **Tier:** junior',
      '- **Review:** none',
      '- **Scenarios:** none',
      '- **Acceptance tests:** none',
      '- **Files:** create `test/unit/a.test.mjs`',
      '- **Patterns:** none',
      '- **Decisions:** none',
      '- **Do not:** edit outside Files',
      '- **Done when:** `node --test "test/unit/*.test.mjs"` exits 0',
      '- **Stop and report if:** blocked',
      '',
    ].join('\n'),
  );
  repo.write('mutation.workflow.json', '{"addon": "fake-mut"}\n');
  repo.write('.github/skills/fake-mut/SKILL.md', '# fake-mut\n\n- **Mutation stack:** fake-stack\n');
  repo.write('.github/skills/fake-mut/scripts/mutation-gate.mjs', GATE_SCRIPT);
  repo.commit('phase setup');

  const env = { GATE_RESPONSE_FILE: responseFile };

  function setGate(status, payload) {
    writeFileSync(responseFile, JSON.stringify({ status, payload }));
  }

  function cleanup() {
    repo.cleanup();
    rmSync(extDir, { recursive: true, force: true });
  }

  return { repo, env, setGate, cleanup };
}

function survived(id, line, diff, mutator = 'Cond') {
  return { id, file: 'src/a.mjs', line, mutator, status: 'survived', diff };
}

function noCov(file, line, n) {
  return {
    id: `${file}:${line}:${n}:NoCov`,
    file,
    line,
    mutator: 'Cond',
    status: 'no-coverage',
    diff: `0 + ${n}`,
  };
}

function resultOf(survivors) {
  const nc = survivors.filter((s) => s.status === 'no-coverage').length;
  const files = [...new Set(survivors.map((s) => s.file))];
  return {
    files,
    unitSuites: ['test/unit/**/*.test.mjs'],
    counts: { killed: 0, survived: survivors.length - nc, noCoverage: nc },
    survivors,
    cause: null,
    log: 'reports/m.log',
  };
}

function openCard(survivors) {
  const { repo, env, setGate, cleanup } = setupFixture();
  try {
    setGate(2, resultOf(survivors));
    const res = runRound(repo.dir, ['open', 'demo', 'P01'], env);
    assert.equal(res.status, 3, `open failed: ${res.stdout}${res.stderr}`);
    assert.deepEqual(stdoutLines(res.stdout), ['Dispatch: S03']);
    return cardSection(readFileSync(join(repo.dir, PHASE_FILE), 'utf8'), 'S03');
  } finally {
    cleanup();
  }
}

test('[R153-03] the Card lists 12 Targets lines and 2 No coverage lines, format first, with no no-coverage id', () => {
  const survivors = [];
  for (let i = 1; i <= 12; i += 1) {
    survivors.push(survived(`src/a.mjs:${i}:1:Cond`, i, `n >= ${i}`));
  }
  for (let i = 1; i <= 100; i += 1) {
    survivors.push(noCov('src/report.mjs', i, i));
  }
  for (let i = 1; i <= 100; i += 1) {
    survivors.push(noCov('src/format.mjs', i, i));
  }
  const card = openCard(survivors);
  assert.deepEqual(
    subBullets(card, 'Targets'),
    survivors.slice(0, 12).map((s) => `  - \`${s.id}\` - \`src/a.mjs:${s.line}\` Cond -> \`${s.diff}\``),
  );
  assert.deepEqual(subBullets(card, 'No coverage'), [
    '  - `src/format.mjs` - 100 no-coverage mutants on lines 1-100',
    '  - `src/report.mjs` - 100 no-coverage mutants on lines 1-100',
  ]);
  assert.equal(card.some((line) => line.includes(':NoCov')), false);
});

test('[R153-04] No coverage merges consecutive lines into ranges and counts every survivor', () => {
  const lines = [41, 10, 12, 31, 11, 40];
  const base = [survived('src/a.mjs:2:10:Cond', 2, 'true')];
  const first = [...base, ...lines.map((line, i) => noCov('src/report.mjs', line, i))];
  assert.deepEqual(subBullets(openCard(first), 'No coverage'), [
    '  - `src/report.mjs` - 6 no-coverage mutants on lines 10-12, 31, 40-41',
  ]);
  const second = [...first, noCov('src/report.mjs', 31, 7), noCov('src/report.mjs', 31, 8)];
  assert.deepEqual(subBullets(openCard(second), 'No coverage'), [
    '  - `src/report.mjs` - 8 no-coverage mutants on lines 10-12, 31, 40-41',
  ]);
});

test('[R153-05] each Targets line fences the exact diff, or a JSON string when it holds a line break or outer spaces', () => {
  const diffs = ['n >= 0', '`a${n}`', '{\n}', ' x '];
  const survivors = diffs.map((diff, i) => survived(`src/a.mjs:2:${i + 1}:Cond`, 2, diff));
  const card = openCard(survivors);
  const prefix = (i) => `  - \`${survivors[i].id}\` - \`src/a.mjs:2\` Cond -> `;
  assert.deepEqual(subBullets(card, 'Targets'), [
    `${prefix(0)}\`n >= 0\``,
    `${prefix(1)}\`\` \`a\${n}\` \`\``,
    `${prefix(2)}\`"{\\n}"\` (JSON string)`,
    `${prefix(3)}\`" x "\` (JSON string)`,
  ]);
});

test('[R153-06] all survived lists every survivor under Targets with no No coverage label; all no-coverage gives Targets none', () => {
  const all = [
    survived('src/a.mjs:2:1:Cond', 2, 'true'),
    survived('src/a.mjs:2:2:Arith', 2, 'n - 1', 'Arith'),
    survived('src/a.mjs:3:1:Cond', 3, 'false'),
  ];
  const card = openCard(all);
  assert.deepEqual(subBullets(card, 'Targets'), [
    '  - `src/a.mjs:2:1:Cond` - `src/a.mjs:2` Cond -> `true`',
    '  - `src/a.mjs:2:2:Arith` - `src/a.mjs:2` Arith -> `n - 1`',
    '  - `src/a.mjs:3:1:Cond` - `src/a.mjs:3` Cond -> `false`',
  ]);
  assert.equal(card.some((line) => line.startsWith('- **No coverage:**')), false);

  const none = openCard([noCov('src/a.mjs', 2, 1), noCov('src/a.mjs', 3, 2)]);
  assert.equal(none.includes('- **Targets:** none'), true);
  assert.deepEqual(subBullets(none, 'No coverage'), [
    '  - `src/a.mjs` - 2 no-coverage mutants on lines 2-3',
  ]);
});
