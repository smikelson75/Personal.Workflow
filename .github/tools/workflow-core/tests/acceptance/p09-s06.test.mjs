import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = '.github/skills/pull-work/scripts/mutation-run.mjs';
const AGENTS_FILE = ['AGENTS', 'md'].join('.');

const SPEC = `# Behavior Spec - calc

## Requirements

### R1 - a
- Rules:
  - v1
`;

function planText(baseCommit) {
  return `# calc plan

- Spec: [calc-spec.md](../../specs/calc-spec.md)
- Lane: standard
- Next: gate P01
- Tests locked: \`${baseCommit}\`
- Oracle: \`tests/acceptance\`
- Phase base: \`${baseCommit}\`
- Reconciled: \`${baseCommit}\`

## Current state
- stack: fake-stack
- harness: node --test - drives CLI; runs
- suite baseline: green
- mutation: fake-mut (fake-stack)
- in place: R1
- gap to spec: none

## Phases

| # | Phase | Status | Covers | Detail |
|---|-------|--------|--------|--------|
| P01 | init | gating | R1 | [phase-01](phase-01.md) |
`;
}

function phaseText(mutationLine) {
  const gateLines = [
    '  - suite: `node --test`',
    '  - traceability: `node trace.mjs R1`',
    '  - lock: `git diff --exit-code HEAD -- tests/acceptance`',
  ];
  if (mutationLine !== null) {
    gateLines.push(`  - ${mutationLine}`);
  }
  return `# P01 - init

- **Outcome:** calc works
- **Covers:** R1
- **Invariants:** none
- **Harness:**
  - run: \`node --test\`
  - tag: \`[R1-01]\`
  - count: \`# pass N\`
  - assert: \`^\\s*assert|\\btest\\(\`
- **Gate:**
${gateLines.join('\n')}
`;
}

function setupRepo({ mutationLine = 'mutation: none', config = null, installAddon = false } = {}) {
  const repo = tempRepo();
  repo.write('.workflow/language.md', '# Language\n\n- `Session` - a unit of work\n');
  repo.write('.workflow/specs/calc-spec.md', SPEC);
  repo.write(AGENTS_FILE, 'Stack: fake-stack\n');
  const baseCommit = repo.commit('docs(calc): spec');
  repo.write('.workflow/plans/calc/plan.md', planText(baseCommit));
  repo.write('.workflow/plans/calc/phase-01.md', phaseText(mutationLine));
  if (config !== null) {
    repo.write('mutation.workflow.json', `${JSON.stringify(config)}\n`);
  }
  if (installAddon) {
    repo.write('.github/skills/fake-mut/SKILL.md', '# fake-mut\n\n- **Mutation stack:** fake-stack\n');
    repo.write(
      '.github/skills/fake-mut/scripts/mutation-gate.mjs',
      [
        "import { writeFileSync } from 'node:fs';",
        'const marker = process.env.FAKE_GATE_MARKER;',
        "if (marker) writeFileSync(marker, 'ran\\n');",
        "console.log(JSON.stringify({ files: [], unitSuites: [], counts: { killed: 0, survived: 0 }, survivors: [], cause: null }));",
        '',
      ].join('\n'),
    );
  }
  repo.commit('docs(calc): plan');
  return repo;
}

function runMutationRun(repoDir, args, extraEnv = {}) {
  const env = { ...process.env, ...extraEnv };
  delete env.WORKFLOW_HOME;
  const res = spawnSync(process.execPath, [join(repoRoot, SCRIPT), ...args], {
    cwd: repoDir,
    encoding: 'utf8',
    env,
  });
  return { status: res.status, stdout: res.stdout, stderr: res.stderr };
}

test('[R127-01] mutation: none prints Mutation: none, exits 0, and runs no gate script', () => {
  const repo = setupRepo({
    mutationLine: 'mutation: none',
    config: { addon: 'fake-mut' },
    installAddon: true,
  });
  const markerDir = mkdtempSync(join(tmpdir(), 'wfcore-marker-'));
  const markerPath = join(markerDir, 'gate-ran.txt');
  try {
    const res = runMutationRun(repo.dir, ['calc', 'P01'], { FAKE_GATE_MARKER: markerPath });
    assert.equal(res.status, 0, res.stderr);
    assert.equal(res.stderr, '');
    assert.equal(res.stdout.trimEnd(), 'Mutation: none');
    assert.equal(existsSync(markerPath), false);
  } finally {
    rmSync(markerDir, { recursive: true, force: true });
    repo.cleanup();
  }
});

test('[R127-02] mutation: skipped prints Mutation: skipped and exits 0', () => {
  const repo = setupRepo({
    mutationLine: 'mutation: skipped - no Mutation Config at mutation.workflow.json',
  });
  try {
    const res = runMutationRun(repo.dir, ['calc', 'P01']);
    assert.equal(res.status, 0, res.stderr);
    assert.equal(res.stderr, '');
    assert.equal(res.stdout.trimEnd(), 'Mutation: skipped - no Mutation Config at mutation.workflow.json');
  } finally {
    repo.cleanup();
  }
});

test('[R127-03] legacy unsupported line prints Mutation: skipped - unsupported for node, exits 0, and runs no gate script', () => {
  const repo = setupRepo({
    mutationLine: 'mutation: unsupported for node - no mutation Language Add-on installed',
    config: { addon: 'fake-mut' },
    installAddon: true,
  });
  const markerDir = mkdtempSync(join(tmpdir(), 'wfcore-marker-'));
  const markerPath = join(markerDir, 'gate-ran.txt');
  try {
    const res = runMutationRun(repo.dir, ['calc', 'P01'], { FAKE_GATE_MARKER: markerPath });
    assert.equal(res.status, 0, res.stderr);
    assert.equal(res.stderr, '');
    assert.ok(
      res.stdout.startsWith('Mutation: skipped - unsupported for node'),
      `expected stdout to start with "Mutation: skipped - unsupported for node", got: ${res.stdout}`,
    );
    assert.equal(existsSync(markerPath), false);
  } finally {
    rmSync(markerDir, { recursive: true, force: true });
    repo.cleanup();
  }
});

test('[R127-04] enabled line with Mutation Config none prints Mutation: skipped - Mutation Config is none, exits 0, and runs no gate script', () => {
  const repo = setupRepo({
    mutationLine: 'mutation: fake-mut (fake-stack)',
    config: { addon: 'none' },
    installAddon: true,
  });
  const markerDir = mkdtempSync(join(tmpdir(), 'wfcore-marker-'));
  const markerPath = join(markerDir, 'gate-ran.txt');
  try {
    const res = runMutationRun(repo.dir, ['calc', 'P01'], { FAKE_GATE_MARKER: markerPath });
    assert.equal(res.status, 0, res.stderr);
    assert.equal(res.stderr, '');
    assert.equal(res.stdout.trimEnd(), 'Mutation: skipped - Mutation Config is none');
    assert.equal(existsSync(markerPath), false);
  } finally {
    rmSync(markerDir, { recursive: true, force: true });
    repo.cleanup();
  }
});

test('[R127-05] missing argument, unknown slug, or missing Gate mutation line prints error to stderr, empty stdout, and exits 2', () => {
  const repo = setupRepo({ mutationLine: 'mutation: none' });
  try {
    for (const args of [[], ['calc']]) {
      const res = runMutationRun(repo.dir, args);
      assert.equal(res.status, 2);
      assert.equal(res.stdout, '');
      assert.ok(
        res.stderr.includes('usage: node mutation-run.mjs <slug> <PNN>'),
        `expected usage on stderr for args ${JSON.stringify(args)}, got: ${res.stderr}`,
      );
    }

    const missingSlug = runMutationRun(repo.dir, ['unknown-slug', 'P01']);
    assert.equal(missingSlug.status, 2);
    assert.equal(missingSlug.stdout, '');
    assert.match(missingSlug.stderr, /unknown-slug|phase-01\.md/i);
  } finally {
    repo.cleanup();
  }

  const noMutationLineRepo = setupRepo({ mutationLine: null });
  try {
    const res = runMutationRun(noMutationLineRepo.dir, ['calc', 'P01']);
    assert.equal(res.status, 2);
    assert.equal(res.stdout, '');
    assert.match(res.stderr, /mutation/i);
  } finally {
    noMutationLineRepo.cleanup();
  }
});
