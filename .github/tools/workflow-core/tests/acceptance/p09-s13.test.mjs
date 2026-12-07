import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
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

test('[R126-19] a run that unstages a nested repository staged before the run leaves it and its commit on disk', () => {
  let commit;
  const s = scenario({
    steps: [{ args: ['rm', '-q', '--cached', '-f', 'lib'] }],
    dirty(repo) {
      git(repo.dir, 'init', '-q', '-b', 'main', 'lib');
      repo.write('lib/l.txt', 'lib\n');
      const lib = join(repo.dir, 'lib');
      git(lib, 'add', 'l.txt');
      git(lib, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'lib');
      commit = git(lib, 'rev-parse', 'HEAD');
      git(repo.dir, 'add', 'lib');
    },
  });
  try {
    assert.equal(s.status, 1);
    assert.equal(s.lines[0], BREACH);
    assert.equal(existsSync(join(s.repo.dir, 'lib/l.txt')), true);
    assert.equal(existsSync(join(s.repo.dir, 'lib/.git')), true);
    assert.equal(git(join(s.repo.dir, 'lib'), 'rev-parse', 'HEAD'), commit);
  } finally {
    s.cleanup();
  }
});
