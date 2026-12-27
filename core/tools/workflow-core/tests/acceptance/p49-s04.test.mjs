import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const RUN = 'core/skills/pull-work/scripts/mutation-run.mjs';
const AGENT_INSTRUCTIONS = ['AGENTS', 'md'].join('.');
const USAGE_START = /^usage: node mutation-run\.mjs <slug> <PNN>/;
const BREACH_LINE = 'Mutation stopped: gate script broke the Mutation Contract - result field killedLines is invalid';
const LOG = 'reports/acme.log';
const SOURCE = [
  'export function total(items) {',
  '  let sum = 0;',
  '  for (const item of items) {',
  '    if (item > 0) {',
  '      sum += item;',
  '    }',
  '  }',
  '  return sum;',
  '}',
  'export const limit = 10;',
  '',
].join('\n');

// A repository on `workflow/calc-p04` with the add-on `fake-mut`. Its gate script records its arguments and
// prints the canned response, both in a folder outside the repository.
function gateRepo(t) {
  const repo = tempRepo();
  const outside = mkdtempSync(join(tmpdir(), 'wfcore-p49-s04-'));
  t.after(() => {
    repo.cleanup();
    rmSync(outside, { recursive: true, force: true });
  });
  const responseFile = join(outside, 'response.json');
  const argsFile = join(outside, 'args.json');
  const git = (...args) => {
    const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
    assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
    return res.stdout;
  };

  repo.write('.gitignore', 'reports/\n');
  repo.write(AGENT_INSTRUCTIONS, '# Calc\n\nStack: fake-stack\n');
  repo.write('.workflow/language.md', '# Language\n');
  repo.write('mutation.workflow.json', `${JSON.stringify({ addon: 'fake-mut' })}\n`);
  repo.write('.github/skills/fake-mut/SKILL.md', '# fake-mut\n\n- **Mutation stack:** fake-stack\n');
  repo.write(
    '.github/skills/fake-mut/scripts/mutation-gate.mjs',
    [
      "import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';",
      `writeFileSync(${JSON.stringify(argsFile)}, JSON.stringify(process.argv.slice(2)));`,
      `const response = JSON.parse(readFileSync(${JSON.stringify(responseFile)}, 'utf8'));`,
      "mkdirSync('reports', { recursive: true });",
      `writeFileSync(${JSON.stringify(LOG)}, 'log\\n');`,
      'console.log(JSON.stringify(response.result));',
      'process.exitCode = response.status;',
      '',
    ].join('\n'),
  );
  repo.commit('docs: start main');
  git('switch', '-c', 'workflow/calc-p04');
  repo.write(
    '.workflow/plans/calc/plan.md',
    ['# plan', '', '- Next: gate P04', '- Oracle: `tests/acceptance`', ''].join('\n'),
  );
  repo.write(
    '.workflow/plans/calc/phase-04.md',
    ['# P04 - work', '', '- **Gate:**', '  - mutation: fake-mut (fake-stack)', ''].join('\n'),
  );
  repo.write('src/total.mjs', SOURCE);
  repo.write('src/format.mjs', SOURCE.replace('total', 'format'));
  repo.write(
    'tests/unit/total.test.mjs',
    [
      "import assert from 'node:assert/strict';",
      "import { test } from 'node:test';",
      "import { total } from '../../src/total.mjs';",
      "test('total adds', () => assert.equal(total([1]), 1));",
      '',
    ].join('\n'),
  );
  repo.commit('feat(calc): add total');

  return {
    repo,
    outside,
    git,
    respond(status, result) {
      writeFileSync(responseFile, JSON.stringify({ status, result }));
    },
    // The arguments of the last gate script start, or null when it did not start since the last call.
    gateArgs() {
      if (!existsSync(argsFile)) return null;
      const args = JSON.parse(readFileSync(argsFile, 'utf8'));
      rmSync(argsFile);
      return args;
    },
    run(...options) {
      const env = { ...process.env };
      delete env.WORKFLOW_HOME;
      delete env.NODE_OPTIONS;
      const res = spawnSync(process.execPath, [join(repoRoot, RUN), 'calc', 'P04', ...options], {
        cwd: repo.dir,
        encoding: 'utf8',
        env,
      });
      return { status: res.status, stdout: res.stdout, stderr: res.stderr };
    },
    mergeBase() {
      return git('merge-base', 'main', 'HEAD').trim();
    },
  };
}

function passResult(extra = {}, files = ['src/total.mjs'], counts = { killed: 41, survived: 0 }) {
  return {
    files,
    unitSuites: ['tests/unit/total.test.mjs'],
    counts,
    survivors: [],
    cause: null,
    log: LOG,
    ...extra,
  };
}

const times = (count, line) => Array.from({ length: count }, () => line);

test('[R126-21] a killedLines that breaks its rules stops the mutation step', (t) => {
  const gate = gateRepo(t);
  const files = ['src/total.mjs', 'src/format.mjs'];
  const faults = [
    ['40 entries for 41 kills', { 'src/total.mjs': times(40, 3) }],
    ['a key that is not in files', { 'src/total.mjs': times(40, 3), 'src/other.mjs': [3] }],
    ['a line 0', { 'src/total.mjs': [...times(40, 3), 0] }],
    ['a value that is no array', { 'src/total.mjs': times(41, 3), 'src/format.mjs': 3 }],
  ];
  for (const [name, killedLines] of faults) {
    gate.respond(0, passResult({ killedLines }, files));
    const res = gate.run();
    assert.equal(res.status, 1, `${name}: ${res.stdout}${res.stderr}`);
    assert.equal(res.stdout.split(/\r?\n/)[0], BREACH_LINE, name);
  }
});

test('[R126-22] a valid killedLines with repeated lines leaves the output unchanged', (t) => {
  const gate = gateRepo(t);
  const counts = { killed: 2, timeout: 1, survived: 0 };
  gate.respond(0, passResult({}, ['src/total.mjs'], counts));
  const without = gate.run();
  assert.equal(without.status, 0, `${without.stdout}${without.stderr}`);

  gate.respond(0, passResult({ killedLines: { 'src/total.mjs': [3, 3, 9] } }, ['src/total.mjs'], counts));
  const res = gate.run();
  assert.equal(res.status, 0, `${res.stdout}${res.stderr}`);
  assert.equal(res.stdout, without.stdout);
});

test('[R137-13] --since names the commit that the gate script diffs from', (t) => {
  const gate = gateRepo(t);
  gate.repo.write('src/total.mjs', `${SOURCE}export const step = 1;\n`);
  const commit = gate.repo.commit('feat(calc): add step');
  gate.repo.write('src/total.mjs', `${SOURCE}export const step = 2;\n`);
  gate.repo.commit('fix(calc): change step');
  gate.respond(0, passResult());

  const short = gate.git('rev-parse', '--short', commit).trim();
  const given = gate.run('--since', short);
  assert.equal(given.status, 0, `${given.stdout}${given.stderr}`);
  assert.deepEqual(gate.gateArgs(), ['--since', commit]);

  const plain = gate.run();
  assert.equal(plain.status, 0, `${plain.stdout}${plain.stderr}`);
  assert.deepEqual(gate.gateArgs(), ['--since', gate.mergeBase()]);

  const unknown = gate.run('--since', 'acme-no-such-commit');
  assert.equal(unknown.status, 2, `${unknown.stdout}${unknown.stderr}`);
  assert.match(unknown.stderr, USAGE_START);
  assert.equal(unknown.stdout, '');
  assert.equal(gate.gateArgs(), null);
});

test('[R127-32] --facts writes the whole gate result and the waived survivor ids', (t) => {
  const gate = gateRepo(t);
  const survivor = (line, diff) => ({
    id: `src/total.mjs:${line}:5:Cond`,
    file: 'src/total.mjs',
    line,
    mutator: 'Cond',
    status: 'survived',
    diff,
  });
  const survivors = [survivor(4, 'if (true) {'), survivor(5, 'sum -= item;'), survivor(8, 'return 0;')];
  const waiver = {
    file: 'src/total.mjs',
    mutator: 'Cond',
    source: SOURCE.split('\n')[4],
    diff: 'sum -= item;',
    occurrences: [1],
    reason: 'no input tells them apart',
    approvedBy: 'mutation-reviewer',
  };
  gate.repo.write('.workflow/mutation-waivers.json', `${JSON.stringify({ waivers: [waiver] }, null, 2)}\n`);
  gate.repo.commit('chore(calc): waive one mutant');
  const result = { ...passResult({}, ['src/total.mjs'], { killed: 41, survived: 3 }), survivors };
  gate.respond(2, result);

  const without = gate.run();
  assert.equal(without.status, 2, `${without.stdout}${without.stderr}`);

  const factsFile = join(gate.outside, 'facts.json');
  const res = gate.run('--facts', factsFile);
  assert.equal(res.status, 2, `${res.stdout}${res.stderr}`);
  assert.equal(res.stdout, without.stdout);
  assert.deepEqual(JSON.parse(readFileSync(factsFile, 'utf8')), {
    addon: 'fake-mut',
    since: gate.mergeBase(),
    status: 2,
    result,
    waived: ['src/total.mjs:5:5:Cond'],
  });
  assert.equal(gate.git('status', '--porcelain'), '');
});
