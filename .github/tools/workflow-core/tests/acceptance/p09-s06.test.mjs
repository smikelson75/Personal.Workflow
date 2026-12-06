import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const GATE_SCRIPT = `import { readFileSync, writeFileSync } from 'node:fs';
const spec = JSON.parse(readFileSync(process.env.FAKE_GATE_SPEC, 'utf8'));
for (const [p, text] of Object.entries(spec.edits ?? {})) writeFileSync(p, text);
process.stdout.write(spec.stdout);
process.exit(spec.exit);
`;

const SRC = 'export const a = 1;\n';

const goodResult = () => ({
  files: ['src/a.mjs'],
  unitSuites: [],
  counts: { killed: 2, survived: 0 },
  survivors: [],
  cause: null,
  log: null,
});

const survivor = {
  id: 'm1',
  file: 'src/a.mjs',
  mutator: 'fake-op',
  line: 1,
  status: 'survived',
};

function scenario(behavior) {
  const repo = tempRepo();
  const specDir = mkdtempSync(join(tmpdir(), 'wfgate-'));
  try {
    repo.write('AGENTS.md', 'Stack: fake-stack\n');
    repo.write('src/a.mjs', SRC);
    repo.write('mutation.workflow.json', '{"addon": "fake-mut"}\n');
    repo.write('.github/skills/fake-mut/SKILL.md', '- **Mutation stack:** fake-stack\n');
    repo.write('.github/skills/fake-mut/scripts/mutation-gate.mjs', GATE_SCRIPT);
    repo.write('.workflow/plans/demo/phase-03.md', '# P03\n\n- **Gate:**\n  - mutation: fake-mut (fake-stack)\n');
    const first = repo.commit('first');
    repo.write('.workflow/plans/demo/plan.md', `# demo\n\n- Phase base: \`${first}\`\n`);
    repo.commit('plan');
    const specFile = join(specDir, 'spec.json');
    writeFileSync(specFile, JSON.stringify(behavior));
    const env = { ...process.env, FAKE_GATE_SPEC: specFile };
    delete env.WORKFLOW_HOME;
    const res = spawnSync(
      process.execPath,
      [join(repoRoot, '.github/skills/pull-work/scripts/mutation-run.mjs'), 'demo', 'P03'],
      { cwd: repo.dir, env, encoding: 'utf8' },
    );
    const git = spawnSync('git', ['status', '--porcelain'], { cwd: repo.dir, encoding: 'utf8' });
    return {
      repo,
      status: res.status,
      lines: res.stdout.replace(/\r\n/g, '\n').split('\n').filter((l) => l !== ''),
      porcelain: git.stdout.replace(/\r\n/g, '\n'),
      cleanup() {
        repo.cleanup();
        rmSync(specDir, { recursive: true, force: true });
      },
    };
  } catch (e) {
    repo.cleanup();
    rmSync(specDir, { recursive: true, force: true });
    throw e;
  }
}

const PREFIX = 'Mutation stopped: gate script broke the Mutation Contract - ';

function expectBreach(behavior, detail) {
  const s = scenario(behavior);
  try {
    assert.equal(s.status, 1);
    assert.equal(s.lines[0], PREFIX + detail);
    assert.equal(s.lines.at(-1), 'Continue: run /fake-mut in a fresh Conversation.');
  } finally {
    s.cleanup();
  }
}

test('[R126-08] exit 0 with one survivor is a contract breach', () => {
  const r = { ...goodResult(), counts: { killed: 1, survived: 1 }, survivors: [survivor] };
  expectBreach({ exit: 0, stdout: JSON.stringify(r) + '\n' }, 'exit 0 with survivors');
});

test('[R126-09] exit 2 with no survivors is a contract breach', () => {
  expectBreach({ exit: 2, stdout: JSON.stringify(goodResult()) + '\n' }, 'exit 2 with no survivors');
});

test('[R126-10] exit 1 with cause null is a contract breach', () => {
  expectBreach({ exit: 1, stdout: JSON.stringify(goodResult()) + '\n' }, 'exit 1 with no cause');
});

test('[R126-11] exit 5 with a valid result is a contract breach', () => {
  expectBreach({ exit: 5, stdout: JSON.stringify(goodResult()) + '\n' }, 'exit 5');
});

test('[R126-12] stdout of two JSON lines or not json is a contract breach', () => {
  const one = JSON.stringify(goodResult());
  expectBreach({ exit: 0, stdout: one + '\n' + one + '\n' }, 'stdout is not one JSON line');
  expectBreach({ exit: 0, stdout: 'not json\n' }, 'stdout is not one JSON line');
});

test('[R126-13] exit 0 with no counts key is a contract breach', () => {
  const r = goodResult();
  delete r.counts;
  expectBreach({ exit: 0, stdout: JSON.stringify(r) + '\n' }, 'result is invalid - counts');
});

test('[R126-14] a run that changes the working tree is reverted', () => {
  const s = scenario({
    exit: 0,
    stdout: JSON.stringify(goodResult()) + '\n',
    edits: { 'src/a.mjs': 'export const a = 2;\n', 'scratch.txt': 'junk\n' },
  });
  try {
    assert.equal(s.status, 1);
    assert.equal(s.lines[0], PREFIX + 'run changed the working tree');
    assert.equal(readFileSync(join(s.repo.dir, 'src/a.mjs'), 'utf8').replace(/\r\n/g, '\n'), SRC);
    assert.equal(existsSync(join(s.repo.dir, 'scratch.txt')), false);
    assert.equal(s.porcelain, '');
  } finally {
    s.cleanup();
  }
});
