import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = 'core/skills/pull-work/scripts/mutation-round.mjs';
const PLAN = '.workflow/plans/calc/plan.md';
const PHASE = '.workflow/plans/calc/phase-01.md';
const SUITE = 'tests/unit/total.test.mjs';
const SUITE_TEXT = "import { test } from 'node:test';\ntest('total', () => {});\n";

const payload = {
  files: ['src/total.mjs'],
  unitSuites: [SUITE],
  counts: { killed: 1, survived: 1 },
  survivors: [{ id: 'src/total.mjs:2:3:Cond', file: 'src/total.mjs', line: 2, mutator: 'Cond', status: 'survived', diff: 'n - 1' }],
  cause: null,
};

test('[R150-42] a fix round stops when the suite line and the Harness run command give no usable runner', () => {
  const repo = tempRepo();
  const ext = mkdtempSync(join(tmpdir(), 'wfcore-p38-s06-'));
  const response = join(ext, 'response.json');
  try {
    repo.write('.gitignore', 'reports/\n');
    repo.write(['AGENTS', 'md'].join('.'), '# Calc\nStack: fake-stack\n');
    repo.write('src/total.mjs', 'export function total(n) {\n  return n;\n}\n');
    repo.write(SUITE, SUITE_TEXT);
    const base = repo.commit('base');
    // The survivor line 2 is changed on a Working Branch, so it is a changed line.
    const branched = spawnSync('git', ['switch', '-c', 'workflow/calc-p01'], { cwd: repo.dir, encoding: 'utf8' });
    assert.equal(branched.status, 0, branched.stderr);
    repo.write('src/total.mjs', 'export function total(n) {\n  return n + 1;\n}\n');
    repo.write(
      PLAN,
      [
        '# Calc plan', '', '- Lane: standard', '- Next: gate P01', `- Tests locked: \`${base}\``,
        '- Oracle: `tests/acceptance`', `- Phase base: \`${base}\``, '', '## P01 slices', '',
        '| # | Slice | Status |', '|---|-------|--------|', '| S01 | Total | completed |', '',
      ].join('\n'),
    );
    repo.write(
      PHASE,
      [
        '# P01 - Totals', '',
        '- **Harness:**',
        '  - run: `npx mocha --reporter tap`; select `--grep "<ids>"`',
        '- **Gate:**',
        '  - suite: `npm test`',
        '  - mutation: fake-mut (fake-stack)', '', '## S01 - Total', '', '- **Kind:** build', '',
      ].join('\n'),
    );
    repo.write('mutation.workflow.json', '{"addon": "fake-mut"}\n');
    repo.write('.github/skills/fake-mut/SKILL.md', '# fake-mut\n\n- **Mutation stack:** fake-stack\n');
    repo.write(
      '.github/skills/fake-mut/scripts/mutation-gate.mjs',
      [
        "import { readFileSync } from 'node:fs';",
        "const spec = JSON.parse(readFileSync(process.env.GATE_RESPONSE_FILE, 'utf8'));",
        'console.log(JSON.stringify(spec.payload));',
        'process.exitCode = spec.status;',
        '',
      ].join('\n'),
    );
    repo.commit('plan');
    writeFileSync(response, JSON.stringify({ status: 2, payload }));
    const env = { ...process.env, GATE_RESPONSE_FILE: response };
    delete env.WORKFLOW_HOME;
    const read = (path) => readFileSync(join(repo.dir, path), 'utf8');
    const planBefore = read(PLAN);
    const phaseBefore = read(PHASE);
    const res = spawnSync(process.execPath, [join(repoRoot, SCRIPT), 'open', 'calc', 'P01'], {
      cwd: repo.dir,
      encoding: 'utf8',
      env,
    });
    assert.equal(res.status, 1, `${res.stdout}\n${res.stderr}`);
    assert.equal(res.stdout.trimEnd(), 'done-when: no usable runner - tap is not an option');
    assert.equal(read(PLAN), planBefore);
    assert.equal(read(PHASE), phaseBefore);
  } finally {
    repo.cleanup();
    rmSync(ext, { recursive: true, force: true });
  }
});
