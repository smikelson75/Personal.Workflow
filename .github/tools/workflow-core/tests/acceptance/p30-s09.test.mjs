import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const DONE_WHEN = '.github/skills/pull-work/scripts/done-when.mjs';
const MUTATION_RUN = '.github/skills/pull-work/scripts/mutation-run.mjs';
const INSTRUCTIONS_FILE = ['AGENTS', 'md'].join('.');
const LS = String.fromCharCode(0x2028);

// done-when.mjs on a fresh repo; `gap` stands between the two commands' prose and between the two Oracle paths.
function fixCardCommands(gap) {
  const repo = tempRepo();
  try {
    repo.write(
      '.workflow/plans/calc/phase-05.md',
      [
        '# P05 - Totals',
        '',
        '- **Outcome:** totals are computed',
        '- **Gate:**',
        '  - suite: `node --test --test-reporter=tap "tests/**/*.test.mjs"`',
        '  - traceability: `node trace.mjs R1-01`',
        '',
        '## S08 - Kill mutation survivors',
        '',
        '- **Kind:** fix',
        '- **Goal:** the unit suites kill the listed survivors',
        '- **Depends on:** none',
        '- **Tier:** senior - survivor analysis',
        '- **Files:** edit `tests/unit/total.test.mjs`; edit `tests/unit/parser.test.mjs`',
        `- **Done when:** \`node --test tests/unit/total.test.mjs\` exits 0${gap}and \`node --test tests/unit/parser.test.mjs\` exits 0`,
        '- **Stop and report if:** a file outside Files must change',
        '',
      ].join('\n'),
    );
    repo.write(
      '.workflow/plans/calc/plan.md',
      `# calc\n\n- Next: build S08\n- Oracle: \`tests/acceptance/\`${gap}\`tests/contract/\`\n`,
    );
    repo.write('tests/acceptance/a.test.mjs', '// acceptance\n');
    repo.write('tests/contract/c.test.mjs', '// contract\n');
    repo.write('tests/unit/total.test.mjs', '// unit\n');
    repo.write('tests/unit/parser.test.mjs', '// unit\n');
    repo.commit('fixture');
    return {
      card: repo.run(DONE_WHEN, ['tap', '--card', 'calc', 'P05', 'S08']),
      review: repo.run(DONE_WHEN, ['review', 'calc', 'P05']),
    };
  } finally {
    repo.cleanup();
  }
}

test('[R150-20] done-when prints the same fix-Card and review commands when Done when and Oracle lines hold U+2028', () => {
  const card = {
    status: 0,
    stdout:
      'node --test --test-reporter=tap tests/unit/total.test.mjs\nnode --test --test-reporter=tap tests/unit/parser.test.mjs\n',
    stderr: '',
  };
  const review = {
    status: 0,
    stdout:
      'node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/acceptance/**/*.test.mjs" "tests/contract/**/*.test.mjs"\n',
    stderr: '',
  };

  const plain = fixCardCommands(' ');
  assert.deepEqual(plain.card, card);
  assert.deepEqual(plain.review, review);

  const separated = fixCardCommands(LS);
  assert.deepEqual(separated.card, card);
  assert.deepEqual(separated.review, review);
});

function writePhase(repo, mutationLine) {
  repo.write(
    '.workflow/plans/demo/phase-01.md',
    [
      '# P01 - Demo',
      '',
      '- **Outcome:** totals are computed',
      '- **Gate:**',
      '  - suite: `node --test "tests/**/*.test.mjs"`',
      '  - traceability: `node trace.mjs R1-01`',
      `  - mutation: ${mutationLine}`,
      '',
    ].join('\n'),
  );
}

function runMutation(repo) {
  const env = { ...process.env };
  delete env.WORKFLOW_HOME;
  const res = spawnSync(process.execPath, [join(repoRoot, MUTATION_RUN), 'demo', 'P01'], {
    cwd: repo.dir,
    env,
    encoding: 'utf8',
  });
  return { status: res.status, stdout: res.stdout, stderr: res.stderr };
}

test('[R127-15] mutation-run prints a skipped cause holding U+2028, and reads a Phase base line ending in it', () => {
  const skipped = tempRepo();
  try {
    const cause = `add-on repair${LS}is pending`;
    writePhase(skipped, `skipped - ${cause}`);
    skipped.commit('fixture');

    assert.deepEqual(runMutation(skipped), { status: 0, stdout: `Mutation: skipped - ${cause}\n`, stderr: '' });
  } finally {
    skipped.cleanup();
  }

  // On main the gate script diffs from the plan's `Phase base`, so that line is read too.
  const enabled = tempRepo();
  const state = mkdtempSync(join(tmpdir(), 'wfcore-state-'));
  try {
    const seen = join(state, 'argv.json');
    const result = {
      files: ['src/total.mjs'],
      unitSuites: ['tests/unit/total.test.mjs'],
      counts: { killed: 3, timeout: 0, survived: 0, noCoverage: 0 },
      survivors: [],
      cause: null,
    };
    const gate = join(state, 'gate.json');
    writeFileSync(gate, JSON.stringify({ exit: 0, stdout: JSON.stringify(result) }));

    enabled.write(INSTRUCTIONS_FILE, 'Stack: fake-stack\n');
    enabled.write('mutation.workflow.json', '{"addon": "fake-mut"}\n');
    enabled.write('.github/skills/fake-mut/SKILL.md', '# fake-mut\n\n- **Mutation stack:** fake-stack\n');
    enabled.write(
      '.github/skills/fake-mut/scripts/mutation-gate.mjs',
      [
        "import { readFileSync, writeFileSync } from 'node:fs';",
        `writeFileSync(${JSON.stringify(seen)}, JSON.stringify(process.argv.slice(2)));`,
        `const run = JSON.parse(readFileSync(${JSON.stringify(gate)}, 'utf8'));`,
        "process.stdout.write(`${run.stdout}\\n`);",
        'process.exitCode = run.exit;',
        '',
      ].join('\n'),
    );
    enabled.write('src/total.mjs', 'export const total = 0;\n');
    enabled.write('tests/unit/total.test.mjs', '// unit\n');
    const base = enabled.commit('base');

    writePhase(enabled, 'fake-mut (fake-stack)');
    enabled.write('.workflow/plans/demo/plan.md', `# demo\n\n- Next: gate P01\n- Phase base: \`${base}\`${LS}\n`);
    enabled.commit('plan');

    assert.deepEqual(runMutation(enabled), {
      status: 0,
      stdout: 'Mutation: fake-mut - 1 files, 3 killed, 0 survived, 0 no coverage, score 100.0%\n',
      stderr: '',
    });
    assert.ok(existsSync(seen), 'the gate script must have run');
    assert.deepEqual(JSON.parse(readFileSync(seen, 'utf8')), ['--since', base]);
  } finally {
    enabled.cleanup();
    rmSync(state, { recursive: true, force: true });
  }
});
