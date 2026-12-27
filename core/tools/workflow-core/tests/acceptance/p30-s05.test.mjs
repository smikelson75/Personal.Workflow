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
const SCOPED_DONE = '- **Done when:** `node --test --test-reporter=tap tests/unit/total.test.mjs` exits 0';

const GATE_BODY = `
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const cfg = JSON.parse(readFileSync(process.env.FAKE_GATE_CFG, 'utf8'));
mkdirSync('reports', { recursive: true });
writeFileSync(cfg.payload.log, 'native gate log\\n');
console.log(JSON.stringify(cfg.payload));
process.exit(cfg.exitCode);
`;

const PAYLOAD = {
  files: ['src/a.mjs'],
  unitSuites: ['tests/unit/total.test.mjs'],
  counts: { killed: 3, survived: 2 },
  survivors: [
    { id: 'src/a.mjs:2:10:Arith', file: 'src/a.mjs', line: 2, mutator: 'Arith', status: 'survived', diff: 'a + b -> a - b' },
    { id: 'src/a.mjs:2:3:Return', file: 'src/a.mjs', line: 2, mutator: 'Return', status: 'survived', diff: 'return a + b; -> return;' },
  ],
  cause: null,
  log: 'reports/m.log',
};

function runRound(repoDir, args, extraEnv) {
  const env = { ...process.env, ...extraEnv };
  delete env.WORKFLOW_HOME;
  return spawnSync(process.execPath, [join(repoRoot, SCRIPT), ...args], { cwd: repoDir, encoding: 'utf8', env });
}

function unitSuite(name) {
  return `import assert from "node:assert/strict";\nimport { test } from "node:test";\nimport { add } from "../../src/a.mjs";\ntest("${name}", () => { assert.equal(add(1, 2), 3); });\n`;
}

function phaseText(baseSha, suiteLine) {
  const card = (id, title, dependsOn, files) => [
    `## ${id} - ${title}`,
    '',
    '- **Kind:** build',
    `- **Goal:** ${title}`,
    `- **Depends on:** ${dependsOn}`,
    '- **Tier:** junior',
    '- **Review:** none',
    `- **Files:** edit \`${files}\``,
    '- **Done when:** `node --test --test-reporter=tap "tests/unit/*.test.mjs"` exits 0',
    '',
  ];
  return [
    '# P01 - Core',
    '',
    '- **Outcome:** Demo works',
    '- **Covers:** R1',
    '- **Invariants:** none',
    '- **Harness:**',
    '  - run: `node --test`',
    '  - tag: `[R1-01]`',
    '  - count: `pass`',
    '  - assert: `assert`',
    '- **Gate:**',
    suiteLine,
    '  - traceability: `node trace.mjs R1`',
    `  - lock: \`git diff --exit-code ${baseSha} -- tests/acceptance\``,
    '  - mutation: fake-mut (fake-stack)',
    '',
    ...card('S01', 'First slice', 'none', 'src/a.mjs'),
    ...card('S02', 'Second slice', 'S01', 'tests/unit/total.test.mjs'),
  ].join('\n');
}

// Names a value with every non-ASCII character spelled as U+<code>, so a failure shows the separator.
const show = (value) => JSON.stringify(value).replace(/[^ -~]/g, (c) => `U+${c.charCodeAt(0).toString(16).toUpperCase()}`);

// Opens round 1 on a fake-mut fixture whose Gate suite line ends in the given prose, and returns the Done when line.
function openWithProse(prose) {
  const repo = tempRepo();
  // Every file added after this commit holds only changed lines.
  const emptyBase = repo.commit('empty');
  const extDir = mkdtempSync(join(tmpdir(), 'wfcore-gate-'));
  try {
    const cfgPath = join(extDir, 'gate.json');
    writeFileSync(cfgPath, JSON.stringify({ exitCode: 2, payload: PAYLOAD }));

    repo.write('.gitignore', 'reports/\n');
    repo.write(AGENT_INSTRUCTIONS, '# Demo\nStack: fake-stack\n');
    repo.write('src/a.mjs', 'export function add(a, b) {\n  return a + b;\n}\n');
    repo.write('tests/unit/total.test.mjs', unitSuite('total'));
    repo.write('mutation.workflow.json', '{"addon": "fake-mut"}\n');
    repo.write('.github/skills/fake-mut/SKILL.md', '# fake-mut\n\n- **Mutation stack:** fake-stack\n');
    repo.write('.github/skills/fake-mut/scripts/mutation-gate.mjs', GATE_BODY);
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
        '| Card | Title | Status |',
        '| --- | --- | --- |',
        '| S01 | First slice | completed |',
        '| S02 | Second slice | completed |',
        '',
      ].join('\n'),
    );
    repo.write(PHASE_FILE, phaseText(baseSha, `  - suite: \`node --test "tests/unit/*.test.mjs"\`${prose}`));
    repo.commit('phase setup');

    const res = runRound(repo.dir, ['open', 'demo', 'P01'], { FAKE_GATE_CFG: cfgPath });
    const label = `prose ${show(prose)}`;
    assert.equal(res.status, 3, `${label}: exit ${res.status}, stderr: ${res.stderr}`);
    assert.equal(res.stdout.replace(/\r?\n$/, ''), 'Dispatch: S03', label);

    const lines = readFileSync(join(repo.dir, PHASE_FILE), 'utf8').split(/\r?\n/);
    const start = lines.findIndex((line) => line.startsWith('## S03 - '));
    assert.notEqual(start, -1, `${label}: S03 section must exist`);
    return lines.slice(start).find((line) => line.startsWith('- **Done when:**'));
  } finally {
    repo.cleanup();
    rmSync(extDir, { recursive: true, force: true });
  }
}

test('[R150-19] mutation-round open reads a Gate suite line holding U+2028, U+2029, or a lone CR', () => {
  const plain = openWithProse(', excluding `Known failures`');
  assert.equal(plain, SCOPED_DONE);
  for (const separator of ['\u2028', '\u2029', '\r']) {
    assert.equal(openWithProse(`, excluding${separator}\`Known failures\``), plain, `separator ${show(separator)}`);
  }
});
