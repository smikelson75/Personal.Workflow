// Acceptance tests for P62 S10: `card-review.mjs` ends with the error of the system when a file it needs cannot be
// read. A folder that stands at the path of the file is the only fault of each run.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = join(repoRoot, 'core/skills/work-planner/scripts/card-review.mjs');
const AGENT_INSTRUCTIONS = ['AGENTS', 'md'].join('.');
const SPEC = '.workflow/specs/calc-spec.md';
const PLAN = '.workflow/plans/calc/plan.md';
const PHASE = '.workflow/plans/calc/phase-02.md';
const REPORT = 'report.txt';

const PLAN_TEXT = [
  '# calc plan',
  '',
  '## P02 slices',
  '',
  '| # | Slice | Status |',
  '|---|-------|--------|',
  '| S01 | Slice S01 | planned |',
  '| S02 | Slice S02 | planned |',
  '',
].join('\n');

function cardText(id, kind) {
  const scenarios = ['- **Scenarios:**', '  - R1-01: Given two items, when it runs, then it prints the total.'];
  return [
    `## ${id} - Slice ${id}`,
    '',
    `- **Kind:** ${kind}`,
    `- **Goal:** Slice ${id} works.`,
    '- **Depends on:** none',
    '- **Tier:** junior - pinned',
    ...(kind === 'setup' ? [] : scenarios),
    `- **Acceptance tests:** \`tests/acceptance/${id}.test.mjs\``,
    `- **Files:** edit \`src/${id}.mjs\``,
    '- **Patterns:** `src/pattern.mjs:1 - pattern line`',
    '- **Decisions:**',
    '  - Print the total.',
    '- **Do not:** add dependencies',
    '- **Done when:** written at Phase Review',
    '- **Stop and report if:** a file outside Files must change',
  ].join('\n');
}

const phaseText = (firstKind) =>
  `${[
    '# P02 - Totals',
    '',
    '- **Outcome:** The calculator prints totals.',
    '- **Covers:** R1',
    '- **Invariants:**',
    '  - ES modules, zero dependencies.',
    '- **Harness:**',
    '  - run: `acme-test run`',
    '- **Not expressible:** none',
    '- **Planning sweeps:**',
    '  - Locked tests: none',
    '  - Sibling rules: none',
    '  - Path case: none',
    '- **Modules:**',
    '  - Made private: none',
    '  - Split: none',
    '  - Wide, not split: none',
    '- **Card Check:** 2 Cards checked (S01, S02); 0 faults fixed (none); 0 unresolved',
    '- **Gate:**',
    '  - suite: `acme-test run`',
  ].join('\n')}\n\n${cardText('S01', firstKind)}\n\n${cardText('S02', 'setup')}\n`;

// The copy layout: no WORKFLOW_HOME.
function environment() {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  for (const key of Object.keys(env)) {
    if (key.toUpperCase() === 'WORKFLOW_HOME') delete env[key];
  }
  return env;
}

function run(repo, args) {
  const res = spawnSync(process.execPath, [SCRIPT, ...args], { cwd: repo.dir, env: environment(), encoding: 'utf8' });
  return {
    status: res.status,
    stdout: res.stdout,
    stderr: res.stderr,
    note: `${args.join(' ')}\nstdout: ${res.stdout}\nstderr: ${res.stderr}`,
  };
}

function withRepo(fn, { lintConfig = false, firstKind = 'build' } = {}) {
  const repo = tempRepo();
  try {
    repo.write(SPEC, '# calc spec\n\n## Requirements\n\n### R1 - totals\n\nThe total of the items is printed.\n');
    repo.write(PLAN, PLAN_TEXT);
    repo.write(PHASE, phaseText(firstKind));
    repo.write(REPORT, 'Checked: S01\nFaults: none\n');
    repo.write('src/pattern.mjs', 'export const pattern = 1;\n');
    repo.write('src/S01.mjs', 'export const s01 = 1;\n');
    repo.write('src/S02.mjs', 'export const s02 = 1;\n');
    repo.write('src/uses.mjs', "import * as one from './S01.mjs';\nimport * as two from './S02.mjs';\n");
    if (lintConfig) writeLintSetup(repo);
    repo.commit('fixture');
    fn(repo);
  } finally {
    repo.cleanup();
  }
}

// A usable Lint Config whose synthetic lint script finds nothing.
function writeLintSetup(repo) {
  repo.write(AGENT_INSTRUCTIONS, '# Demo\n\nStack: acme-stack\n');
  repo.write('lint.workflow.json', '{"addon": "acme-lint"}\n');
  repo.write(
    '.github/skills/acme-lint/SKILL.md',
    '---\nname: acme-lint\ndescription: Synthetic lint add-on.\n---\n\n# acme-lint\n\n- **Lint stack:** acme-stack\n',
  );
  repo.write(
    '.github/skills/acme-lint/scripts/lint-check.mjs',
    `const argv = process.argv.slice(2);
const files = argv.slice(argv.indexOf('--') + 1);
console.log(JSON.stringify({ files, errors: [], unformatted: [], exceptions: [], settings: [], cause: null }));
`,
  );
}

// Runs `fn` while an empty folder stands at the path of the file.
function asFolder(repo, path, fn) {
  const file = join(repo.dir, path);
  const text = readFileSync(file, 'utf8');
  rmSync(file);
  mkdirSync(file);
  try {
    fn();
  } finally {
    rmdirSync(file);
    repo.write(path, text);
  }
}

function assertReadError(res, label = '') {
  const note = `${label}\n${res.note}`;
  assert.match(res.stderr, /\bEISDIR\b/, note);
  assert.doesNotMatch(res.stderr, /TypeError/, note);
  assert.equal(res.stdout, '', note);
  assert.equal(res.status, 1, note);
}

// `verb calc P02`, without and with `--setup`, once for the plan and once for the phase file as a folder.
function assertPlanAndPhaseReads(repo, verb) {
  for (const path of [PLAN, PHASE]) {
    asFolder(repo, path, () => {
      for (const extra of [[], ['--setup']]) {
        assertReadError(run(repo, [verb, 'calc', 'P02', ...extra]), `${path} is a folder`);
      }
    });
  }
}

test('[R174-28] report ends with the read error when the report file is a folder', () => {
  withRepo((repo) => {
    mkdirSync(join(repo.dir, 'report-folder'));
    for (const extra of [[], ['--recheck']]) {
      assertReadError(run(repo, ['report', 'calc', 'P02', 'report-folder', 'S01', ...extra]));
    }
  });
});

test('[R174-29] report ends with the read error when the spec is a folder', () => {
  withRepo((repo) => {
    asFolder(repo, SPEC, () => {
      assertReadError(run(repo, ['report', 'calc', 'P02', REPORT, 'S01']));
    });
  });
});

test('[R174-30] report ends with the read error when the phase file is a folder', () => {
  withRepo((repo) => {
    asFolder(repo, PHASE, () => {
      assertReadError(run(repo, ['report', 'calc', 'P02', REPORT, 'S01']));
    });
  });
});

test('[R174-31] record ends with the read error when the phase file is a folder', () => {
  withRepo((repo) => {
    // `record` needs a usable report, so that the phase file is its only fault.
    const saved = run(repo, ['report', 'calc', 'P02', REPORT, 'S01']);
    assert.equal(saved.status, 0, saved.note);

    asFolder(repo, PHASE, () => {
      assertReadError(run(repo, ['record', 'calc', 'P02', 'S01']));
    });
  });
});

test('[R174-32] due ends with the read error when the plan or the phase file is a folder', () => {
  withRepo((repo) => assertPlanAndPhaseReads(repo, 'due'));
});

test('[R178-12] ready ends with the read error when the plan or the phase file is a folder', () => {
  // Both Cards are setup Cards, so that one `Card Check` line fits the runs with and without `--setup`.
  withRepo(
    (repo) => {
      repo.write(REPORT, 'Checked: S01, S02\nFaults: none\n');
      const saved = run(repo, ['report', 'calc', 'P02', REPORT, 'S01', 'S02']);
      assert.equal(saved.status, 0, saved.note);

      assertPlanAndPhaseReads(repo, 'ready');
    },
    { firstKind: 'setup' },
  );
});

test('[R195-24] old ends with the read error when the plan or the phase file is a folder', () => {
  withRepo((repo) => assertPlanAndPhaseReads(repo, 'old'), { lintConfig: true });
});
