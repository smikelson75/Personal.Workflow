import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = '.github/skills/pull-work/scripts/mutation-run.mjs';
const BREACH = 'Mutation stopped: gate script broke the Mutation Contract - ';
const OTHER = 'If another session made these changes, commit or move them, then rerun /pull-work calc.';
const CONTINUE = 'Continue: run /fake-mut in a fresh Conversation.';
const PASS = { files: [], unitSuites: [], counts: { killed: 0, survived: 0 }, survivors: [], cause: null };

const git = (dir, ...args) => {
  const res = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: dir, encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr);
  return res.stdout;
};

// Runs mutation-run.mjs with a gate script that runs `effect` and then prints `result` and exits `status`.
function withGate({ effect, result = PASS, status = 0 }, fn) {
  const repo = tempRepo();
  try {
    repo.write('.gitignore', 'reports/\n');
    repo.write(['AGENTS', 'md'].join('.'), '# Calc\nStack: fake-stack\n');
    repo.write('README.md', 'calc\n');
    repo.write('old.txt', 'a file long enough to be seen as renamed\n');
    const base = repo.commit('base');
    repo.write('.workflow/plans/calc/plan.md', `# Calc plan\n\n- Next: gate P01\n- Phase base: \`${base}\`\n`);
    repo.write('.workflow/plans/calc/phase-01.md', '# P01 - Core\n\n- **Gate:**\n  - mutation: fake-mut (fake-stack)\n');
    repo.write('mutation.workflow.json', '{"addon": "fake-mut"}\n');
    repo.write('.github/skills/fake-mut/SKILL.md', '# fake-mut\n\n- **Mutation stack:** fake-stack\n');
    repo.write(
      '.github/skills/fake-mut/scripts/mutation-gate.mjs',
      [
        "import { mkdirSync, writeFileSync } from 'node:fs';",
        "import { execFileSync } from 'node:child_process';",
        "const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { stdio: 'ignore' });",
        effect,
        `console.log(${JSON.stringify(JSON.stringify(result))});`,
        `process.exitCode = ${status};`,
        '',
      ].join('\n'),
    );
    repo.commit('plan');
    const env = { ...process.env };
    delete env.WORKFLOW_HOME;
    const res = spawnSync(process.execPath, [join(repoRoot, SCRIPT), 'calc', 'P01'], { cwd: repo.dir, encoding: 'utf8', env });
    fn(repo, { status: res.status, lines: res.stdout.trimEnd().split(/\r?\n/), stderr: res.stderr });
  } finally {
    repo.cleanup();
  }
}

test('[R126-18] files changed and created during a gate run stop the Gate, are named in path order, and keep their content', () => {
  const effect = "writeFileSync('notes.md', 'new\\n'); writeFileSync('README.md', 'edited\\n');";
  withGate({ effect }, (repo, res) => {
    assert.equal(res.status, 1, res.stderr);
    assert.deepEqual(res.lines, [
      `${BREACH}run changed the working tree`,
      'Changed during the mutation run: README.md',
      'Changed during the mutation run: notes.md',
      OTHER,
      CONTINUE,
    ]);
    assert.equal(readFileSync(join(repo.dir, 'README.md'), 'utf8'), 'edited\n');
    assert.equal(readFileSync(join(repo.dir, 'notes.md'), 'utf8'), 'new\n');
    assert.equal(git(repo.dir, 'status', '--porcelain'), ' M README.md\n?? notes.md\n');
  });
});

test('[R126-19] a nested Git repository created during a gate run is named once and left whole', () => {
  const effect = [
    "mkdirSync('.worktrees/fix', { recursive: true });",
    "writeFileSync('.worktrees/fix/a.txt', 'work\\n');",
    "git('init', '-q', '.worktrees/fix');",
    "git('-C', '.worktrees/fix', 'add', '-A');",
    "git('-C', '.worktrees/fix', 'commit', '-q', '-m', 'work');",
  ].join('\n');
  withGate({ effect }, (repo, res) => {
    assert.equal(res.status, 1, res.stderr);
    assert.deepEqual(res.lines, [
      `${BREACH}run changed the working tree`,
      'Changed during the mutation run: .worktrees/fix/',
      OTHER,
      CONTINUE,
    ]);
    assert.equal(readFileSync(join(repo.dir, '.worktrees/fix/a.txt'), 'utf8'), 'work\n');
    assert.equal(git(join(repo.dir, '.worktrees/fix'), 'log', '--format=%s'), 'work\n');
  });
});

test('[R126-20] another breach keeps its own cause, and a staged rename is named by both paths and stays staged', () => {
  withGate({ effect: "git('mv', 'old.txt', 'new.txt');", status: 3 }, (repo, res) => {
    assert.equal(res.status, 1, res.stderr);
    assert.deepEqual(res.lines, [
      `${BREACH}exit code 3`,
      'Changed during the mutation run: new.txt',
      'Changed during the mutation run: old.txt',
      OTHER,
      CONTINUE,
    ]);
    assert.equal(existsSync(join(repo.dir, 'old.txt')), false);
    assert.equal(git(repo.dir, 'status', '--porcelain'), 'R  old.txt -> new.txt\n');
  });
});
