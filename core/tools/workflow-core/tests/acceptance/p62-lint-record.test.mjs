// Acceptance tests for P62 S10: `focused-lint.mjs record` ends with the error of the system when the phase file cannot
// be read again after the lint run.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const FOCUSED_LINT = join(repoRoot, 'core/skills/pull-work/scripts/focused-lint.mjs');
const AGENT_INSTRUCTIONS = ['AGENTS', 'md'].join('.');
const PHASE_FILE = '.workflow/plans/calc/phase-04.md';

// The synthetic lint script. During its run it removes the phase file, or with `folder` puts a folder in its place,
// and then returns a clean result.
function lintScript({ folder }) {
  return `import { mkdirSync, rmSync } from 'node:fs';

const argv = process.argv.slice(2);
const files = argv.slice(argv.indexOf('--') + 1);
if (files.length > 0) {
  rmSync(${JSON.stringify(PHASE_FILE)}, { force: true });
  if (${JSON.stringify(folder)}) mkdirSync(${JSON.stringify(PHASE_FILE)});
}
console.log(JSON.stringify({ files, errors: [], unformatted: [], exceptions: [], settings: [], cause: null }));
`;
}

function cardText({ id, kind, extra = [], files = 'edit `src/total.mjs`' }) {
  return [
    `## ${id} - Card ${id}`,
    '',
    `- **Kind:** ${kind}`,
    ...extra,
    `- **Goal:** the totals of Card ${id}.`,
    '- **Depends on:** none',
    '- **Tier:** senior - one module',
    `- **Files:** ${files}`,
    '- **Do not:** add dependencies',
    '- **Done when:** `acme-test tests/total.test.mjs` exits 0',
    '- **Stop and report if:** a file outside Files must change',
  ].join('\n');
}

function phaseText(cards) {
  const head = [
    '# P04 - Totals',
    '',
    '- **Outcome:** a user can read a total',
    '- **Covers:** R1',
    '- **Invariants:** ES modules, zero dependencies.',
    '- **Harness:**',
    '  - run: `acme-test`',
    '- **Gate:**',
    '  - suite: `acme-test "tests/*.test.mjs"`',
    '  - mutation: none',
  ].join('\n');
  return `${[head, ...cards.map(cardText)].join('\n\n')}\n`;
}

// The copy layout: no WORKFLOW_HOME.
function environment() {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  for (const key of Object.keys(env)) {
    if (key.toUpperCase() === 'WORKFLOW_HOME') delete env[key];
  }
  return env;
}

function record(repo, id) {
  const args = [FOCUSED_LINT, 'record', 'calc', 'P04', id];
  const res = spawnSync(process.execPath, args, { cwd: repo.dir, env: environment(), encoding: 'utf8' });
  return {
    status: res.status,
    stdout: res.stdout,
    stderr: res.stderr,
    note: `record ${id}\nstdout: ${res.stdout}\nstderr: ${res.stderr}`,
  };
}

// A committed repository with a usable Lint Config. `cards(sha)` gets an earlier commit.
function withRepo({ cards, folder }, fn) {
  const repo = tempRepo();
  try {
    repo.write('README.md', '# calc\n');
    const sha = repo.commit('base');
    repo.write(AGENT_INSTRUCTIONS, '# Demo\n\nStack: acme-stack\n');
    repo.write('lint.workflow.json', '{"addon": "acme-lint"}\n');
    repo.write(
      '.github/skills/acme-lint/SKILL.md',
      '---\nname: acme-lint\ndescription: Synthetic lint add-on.\n---\n\n# acme-lint\n\n- **Lint stack:** acme-stack\n',
    );
    repo.write('.github/skills/acme-lint/scripts/lint-check.mjs', lintScript({ folder }));
    repo.write('.workflow/plans/calc/plan.md', '# Plan: calc\n\n- Oracle: `tests/acceptance`\n');
    repo.write(PHASE_FILE, phaseText(cards(sha)));
    repo.write('src/total.mjs', 'export const total = 1;\n');
    repo.write('tests/total.test.mjs', 'export const totalCase = 1;\n');
    repo.commit('fixture');
    fn(repo, sha);
  } finally {
    repo.cleanup();
  }
}

function assertReadError(res, code) {
  assert.match(res.stderr, new RegExp(`\\b${code}\\b`), res.note);
  assert.doesNotMatch(res.stderr, /TypeError/, res.note);
  assert.equal(res.stdout, '', res.note);
  assert.equal(res.status, 1, res.note);
}

test('[R200-16] record ends with the read error when the phase file is gone after the lint run', () => {
  const cards = () => [
    { id: 'S01', kind: 'build' },
    {
      id: 'S02',
      kind: 'test-fix',
      extra: ['- **Scope:** assertion', '- **Acceptance tests:** `tests/total.test.mjs`'],
      files: 'edit `tests/total.test.mjs`',
    },
  ];
  withRepo({ cards, folder: false }, (repo) => {
    for (const id of ['S01', 'S02']) {
      // The run before removed the phase file.
      repo.write(PHASE_FILE, phaseText(cards()));

      const res = record(repo, id);

      assertReadError(res, 'ENOENT');
      assert.equal(existsSync(join(repo.dir, PHASE_FILE)), false, `${res.note}\nno phase file is written`);
    }
  });
});

test('[R208-06] record ends with the read error when the phase file is a folder after the lint run', () => {
  const cards = (sha) => [
    {
      id: 'S11',
      kind: 'fix',
      extra: ['- **Restores:** review - quoting defect', `- **Pre-fix:** ${sha}`],
    },
  ];
  withRepo({ cards, folder: true }, (repo) => {
    const res = record(repo, 'S11');

    assertReadError(res, 'EISDIR');
    const phase = join(repo.dir, PHASE_FILE);
    assert.ok(statSync(phase).isDirectory(), res.note);
    assert.deepEqual(readdirSync(phase), [], res.note);
  });
});
