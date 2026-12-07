import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const GATE_SCRIPT = `import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
const spec = JSON.parse(readFileSync(process.env.FAKE_GATE_SPEC, 'utf8'));
for (const [p, text] of Object.entries(spec.edits ?? {})) writeFileSync(p, text);
for (const step of spec.git ?? []) {
  const res = spawnSync('git', step.args, { cwd: step.cwd ?? '.', encoding: 'utf8' });
  if (res.status !== 0) {
    process.stderr.write('fake gate: git ' + step.args.join(' ') + ' failed: ' + res.stderr);
    process.exit(9);
  }
}
process.stdout.write(spec.stdout);
process.exit(spec.exit);
`;

const RESULT = JSON.stringify({
  files: ['src/a.mjs'],
  unitSuites: [],
  counts: { killed: 2, survived: 0 },
  survivors: [],
  cause: null,
  log: null,
});

const BREACH = 'Mutation stopped: gate script broke the Mutation Contract - run changed the working tree';

const AUTHOR = ['-c', 'user.name=t', '-c', 'user.email=t@t'];

function git(dir, ...args) {
  const res = spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
  if (res.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout.replace(/\r\n/g, '\n');
}

// A copy-layout repo with an enabled Gate line and a fake-mut gate script that applies
// `edits`, runs each git `steps` entry ({ args, cwd }) from the repo root, and prints a valid exit 0 result. `prepare(repo)` runs after the first commit,
// before plan.md is committed; `dirty(repo)` runs after every commit, before the gate.
function scenario({ edits = {}, steps = [], prepare = () => {}, dirty = () => {} }) {
  const repo = tempRepo();
  const extra = [];
  const specDir = mkdtempSync(join(tmpdir(), 'wfgate-'));
  extra.push(specDir);
  try {
    repo.write('AGENTS.md', 'Stack: fake-stack\n');
    repo.write('src/a.mjs', 'export const a = 1;\n');
    repo.write('mutation.workflow.json', '{"addon": "fake-mut"}\n');
    repo.write('.github/skills/fake-mut/SKILL.md', '- **Mutation stack:** fake-stack\n');
    repo.write('.github/skills/fake-mut/scripts/mutation-gate.mjs', GATE_SCRIPT);
    repo.write('.workflow/plans/demo/phase-03.md', '# P03\n\n- **Gate:**\n  - mutation: fake-mut (fake-stack)\n');
    const first = repo.commit('first');
    prepare(repo, extra);
    repo.write('.workflow/plans/demo/plan.md', `# demo\n\n- Phase base: \`${first}\`\n`);
    repo.commit('plan');
    dirty(repo);
    const specFile = join(specDir, 'spec.json');
    writeFileSync(specFile, JSON.stringify({ exit: 0, stdout: RESULT + '\n', edits, git: steps }));
    const env = { ...process.env, FAKE_GATE_SPEC: specFile };
    delete env.WORKFLOW_HOME;
    const res = spawnSync(
      process.execPath,
      [join(repoRoot, '.github/skills/pull-work/scripts/mutation-run.mjs'), 'demo', 'P03'],
      { cwd: repo.dir, env, encoding: 'utf8' },
    );
    return {
      repo,
      status: res.status,
      lines: res.stdout.replace(/\r\n/g, '\n').split('\n').filter((l) => l !== ''),
      cleanup() {
        repo.cleanup();
        for (const dir of extra) rmSync(dir, { recursive: true, force: true });
      },
    };
  } catch (e) {
    repo.cleanup();
    for (const dir of extra) rmSync(dir, { recursive: true, force: true });
    throw e;
  }
}

test('[R126-21] a run that changes files inside a clean submodule the parent already listed, without moving its commit, is stopped and reverted', () => {
  let ahead;
  let statusBefore;
  const s = scenario({
    edits: { 'sm/out.tmp': 'gate\n', 'sm/lib.mjs': 'export const lib = 3;\n' },
    prepare(repo, extra) {
      const lib = tempRepo();
      extra.push(lib.dir);
      lib.write('lib.mjs', 'export const lib = 1;\n');
      lib.commit('lib one');
      git(repo.dir, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', lib.dir, 'sm');
    },
    dirty(repo) {
      const sm = join(repo.dir, 'sm');
      repo.write('sm/lib.mjs', 'export const lib = 2;\n');
      git(sm, 'add', 'lib.mjs');
      git(sm, ...AUTHOR, 'commit', '-q', '-m', 'lib two');
      ahead = git(sm, 'rev-parse', 'HEAD');
      statusBefore = git(repo.dir, 'status', '--porcelain');
    },
  });
  try {
    assert.equal(statusBefore, ' M sm\n');
    assert.equal(s.status, 1);
    assert.equal(s.lines[0], BREACH);
    assert.equal(existsSync(join(s.repo.dir, 'sm/out.tmp')), false);
    assert.equal(readFileSync(join(s.repo.dir, 'sm/lib.mjs'), 'utf8').replace(/\r\n/g, '\n'), 'export const lib = 2;\n');
    assert.equal(git(join(s.repo.dir, 'sm'), 'rev-parse', 'HEAD'), ahead);
    assert.equal(git(s.repo.dir, 'status', '--porcelain'), statusBefore);
  } finally {
    s.cleanup();
  }
});
