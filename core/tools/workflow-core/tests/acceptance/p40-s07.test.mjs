import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { read, repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPTS = join(repoRoot, 'core/skills/pull-work/scripts');
const GUARD = join(repoRoot, 'core/hooks/scripts/guard-locked-tests.mjs');
const SELF = 'core/tools/workflow-core/tests/acceptance/p40-s07.test.mjs';
const OLD_TESTS = ['.github/tools/workflow-check/tests', '.github/tools/workflow-core/tests'];
const AGENT_INSTRUCTIONS = ['AGENTS', 'md'].join('.');
const WAIVER_FILE = '.workflow/mutation-waivers.json';
const MAX = 2 ** 30;

function git(args) {
  const res = spawnSync('git', args, { cwd: repoRoot, encoding: 'utf8', maxBuffer: MAX });
  assert.equal(res.status, 0, `git ${args.slice(0, 2).join(' ')}: ${res.stderr}`);
  return res.stdout;
}

function node(script, args, cwd, extra) {
  const env = { ...process.env, ...extra };
  delete env.WORKFLOW_HOME;
  return spawnSync(process.execPath, [script, ...args], { cwd, env, encoding: 'utf8' });
}

const outLines = (res) => res.stdout.split(/\r?\n/).filter(Boolean);

// A Gate repository in the copy layout, with the fake add-on under `addonRoot` and one mutated file `source`.
function gateRepo({ addonRoot, source, files }) {
  const repo = tempRepo();
  // Every file added after this commit holds only changed lines.
  const emptyBase = repo.commit('empty');
  repo.write('.gitignore', 'reports/\n');
  repo.write(AGENT_INSTRUCTIONS, '# Demo\nStack: fake-stack\n');
  repo.write(source, 'export function a(n) {\n  return n > 0;\n}\n');
  repo.write('test/unit/a.test.mjs', 'import { test } from "node:test";\ntest("a", () => {});\n');
  for (const [path, text] of Object.entries(files)) repo.write(path, text);
  const sha = repo.commit('base');
  repo.write(
    '.workflow/plans/demo/plan.md',
    [
      '# Demo plan',
      '',
      '- Spec: [demo-spec.md](../../specs/demo-spec.md)',
      '- Lane: standard',
      '- Next: gate P01',
      `- Tests locked: \`${sha}\``,
      '- Oracle: `tests/acceptance`',
      `- Phase base: \`${emptyBase}\``,
      `- Reconciled: \`${sha}\``,
      '',
      '## P01 slices',
      '',
      '| Slice | Goal | Status |',
      '| --- | --- | --- |',
      '| S01 | Build a | completed |',
      '',
    ].join('\n'),
  );
  repo.write(
    '.workflow/plans/demo/phase-01.md',
    [
      '# P01 - Demo phase',
      '',
      '- **Outcome:** Demo works',
      '- **Covers:** R1',
      '- **Invariants:** none',
      '- **Harness:**',
      '  - run: `node --test`',
      '  - tag: `[R1-01]`',
      '  - count: `# pass N`',
      '  - assert: `^\\s*assert|\\btest\\(`',
      '- **Gate:**',
      '  - suite: `node --test "test/unit/*.test.mjs"`',
      '  - traceability: `node trace.mjs R1`',
      `  - lock: \`git diff --exit-code ${sha} -- tests/acceptance\``,
      '  - mutation: fake-mut (fake-stack)',
      '',
      '## S01 - Build a',
      '',
      '- **Kind:** build',
      '- **Goal:** Build a',
      '- **Depends on:** none',
      '- **Tier:** junior',
      '- **Scenarios:** none',
      '- **Acceptance tests:** none',
      `- **Files:** create \`${source}\``,
      '- **Patterns:** none',
      '- **Decisions:** none',
      '- **Do not:** edit outside Files',
      '- **Done when:** `node --test "test/unit/*.test.mjs"` exits 0',
      '- **Stop and report if:** blocked',
      '',
    ].join('\n'),
  );
  repo.write('mutation.workflow.json', '{"addon": "fake-mut"}\n');
  repo.write(`${addonRoot}/fake-mut/SKILL.md`, '# fake-mut\n\n- **Mutation stack:** fake-stack\n');
  repo.write(
    `${addonRoot}/fake-mut/scripts/mutation-gate.mjs`,
    [
      "import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';",
      "appendFileSync(process.env.GATE_RUN_LOG, 'ran\\n');",
      "const spec = JSON.parse(readFileSync(process.env.GATE_RESPONSE_FILE, 'utf8'));",
      "mkdirSync('reports', { recursive: true });",
      "writeFileSync(spec.payload.log, 'fake mutation log\\n');",
      'console.log(JSON.stringify(spec.payload));',
      'process.exit(spec.status);',
      '',
    ].join('\n'),
  );
  repo.commit('phase setup');

  const outside = mkdtempSync(join(tmpdir(), 'wfcore-p40-s07-'));
  const env = { GATE_RESPONSE_FILE: join(outside, 'response.json'), GATE_RUN_LOG: join(outside, 'runs.log') };
  return {
    repo,
    env,
    ran: () => existsSync(env.GATE_RUN_LOG),
    cleanup() {
      repo.cleanup();
      rmSync(outside, { recursive: true, force: true });
    },
  };
}

test('[R183-11] an add-on that exists only under core/skills/ of a Workflow source is not installed (failure)', () => {
  const fx = gateRepo({
    addonRoot: 'core/skills',
    source: 'src/a.mjs',
    files: { 'core/skills/pull-work/SKILL.md': '# pull-work\n', 'language-addons/README.md': '# Add-ons\n' },
  });
  try {
    const res = node(join(SCRIPTS, 'mutation-run.mjs'), ['demo', 'P01'], fx.repo.dir, fx.env);
    assert.equal(res.status, 1, res.stderr);
    assert.equal(outLines(res)[0], "Mutation stopped: add-on 'fake-mut' is not installed");
    assert.equal(fx.ran(), false, 'the gate script did not run');
  } finally {
    fx.cleanup();
  }
});

function oracleOf(planText) {
  const line = planText.split(/\r?\n/).find((text) => text.startsWith('- Oracle:')) ?? '';
  return [...line.matchAll(/`([^`]+)`/g)].map((match) => match[1]);
}

const present = (pathspecs) =>
  git(['ls-files', '--cached', '--others', '--exclude-standard', '--', ...pathspecs])
    .split('\n')
    .filter((path) => path !== '' && existsSync(join(repoRoot, path)));

// Oracle paths that are outside core/ or hold no test file.
function badOracles(planText) {
  const paths = oracleOf(planText);
  assert.ok(paths.length > 0, 'the plan names an Oracle path');
  return paths.filter(
    (path) => !path.startsWith('core/') || !present([path]).some((file) => file.endsWith('.test.mjs')),
  );
}

test('[R184-04] both plan headers name their moved suites, and no suite is left in the old folders (failure)', () => {
  for (const slug of ['workflow-check', 'workflow-core']) {
    assert.deepEqual(badOracles(read(`.workflow/plans/${slug}/plan.md`)), [], slug);
  }
  assert.deepEqual(present(OLD_TESTS), []);

  assert.deepEqual(badOracles(`# p\n\n- Oracle: \`${OLD_TESTS[0]}\`\n`), [OLD_TESTS[0]]);
});

test('[R184-05] the guard denies an edit of a suite locked at its new path (failure)', () => {
  const locked = 'core/tools/workflow-check/tests/acceptance/p01.test.mjs';
  const product = 'core/tools/workflow-check/src/run.mjs';
  const text = "test('a', () => {});\n";
  const planFile = '.workflow/plans/workflow-check/plan.md';
  const repo = tempRepo();
  try {
    repo.write(locked, text);
    repo.write(product, 'export {};\n');
    const sha = repo.commit('tests');
    const oracle = read(planFile).split(/\r?\n/).find((line) => line.startsWith('- Oracle:'));
    repo.write(planFile, `# plan\n\n- Next: done\n- Tests locked: \`${sha}\`\n${oracle}\n`);
    repo.commit('plan');

    const guard = (rel) => {
      const input = JSON.stringify({
        tool_name: 'Edit',
        tool_input: { file_path: join(repo.dir, rel) },
        cwd: repo.dir,
      });
      const res = spawnSync(process.execPath, [GUARD], { cwd: repo.dir, input, encoding: 'utf8' });
      assert.equal(res.status, 0, res.stderr);
      return JSON.parse(res.stdout);
    };
    const denied = guard(locked);
    assert.equal(denied.permissionDecision, 'deny');
    assert.equal(denied.hookSpecificOutput.permissionDecision, 'deny');
    assert.equal(readFileSync(join(repo.dir, locked), 'utf8'), text);
    assert.deepEqual(guard(product), {});
  } finally {
    repo.cleanup();
  }
});

test('[R184-06] a Waiver for the old path of a moved file no longer matches and the next write drops it', () => {
  const was = '.github/skills/demo/a.mjs';
  const now = 'core/skills/demo/a.mjs';
  const waiver = (file, reason) => ({
    file,
    mutator: 'Cond',
    source: '  return n > 0;',
    diff: 'true',
    occurrences: [1],
    reason,
    approvedBy: 'mutation-reviewer',
  });
  const fx = gateRepo({
    addonRoot: '.github/skills',
    source: now,
    files: { [WAIVER_FILE]: `${JSON.stringify({ waivers: [waiver(was, 'old path')] }, null, 2)}\n` },
  });
  const id = `${now}:2:1:Cond`;
  const payload = {
    files: [now],
    unitSuites: ['test/unit/**/*.test.mjs'],
    counts: { killed: 0, survived: 1, noCoverage: 0 },
    survivors: [{ id, file: now, line: 2, mutator: 'Cond', status: 'survived', diff: 'true' }],
    cause: null,
    log: 'reports/m.log',
  };
  const round = (...args) => node(join(SCRIPTS, 'mutation-round.mjs'), args, fx.repo.dir, fx.env);
  try {
    writeFileSync(fx.env.GATE_RESPONSE_FILE, JSON.stringify({ status: 2, payload }));
    const opened = round('open', 'demo', 'P01');
    assert.equal(opened.status, 3, `${opened.stdout}${opened.stderr}`);
    const phase = readFileSync(join(fx.repo.dir, '.workflow/plans/demo/phase-01.md'), 'utf8');
    assert.ok(phase.includes(id), 'the survivor is a target of the fix Card');
    assert.ok(!/^- \*\*Waived:\*\*/m.test(phase), 'no survivor was waived');

    fx.repo.write(
      'test/unit/a.test.mjs',
      'import { test } from "node:test";\ntest("a", () => {});\n// round 1 edit\n',
    );
    const checked = round('check', 'demo', 'P01', '--claim', `${id}=same branch`);
    assert.equal(checked.status, 4, `${checked.stdout}${checked.stderr}`);
    const approved = round('verdict', 'demo', 'P01', '--confirmed', `${id}=same branch`);
    assert.equal(approved.status, 0, `${approved.stdout}${approved.stderr}`);
    const written = JSON.parse(readFileSync(join(fx.repo.dir, WAIVER_FILE), 'utf8'));
    assert.deepEqual(written, { waivers: [waiver(now, 'same branch')] });
  } finally {
    fx.cleanup();
  }
});

const TITLE = /\btest\(\s*(['"`])((?:\\[\s\S]|(?!\1)[\s\S])*?)\1/g;

// Every test title with the files that hold it. A source path from before the move counts as its path in core/.
function titlesIn(suites) {
  const titles = new Map();
  for (const [path, text] of suites) {
    for (const [, , title] of text.matchAll(TITLE)) {
      const key = title.replaceAll('.claude/settings.json', 'core/claude-settings.json').replaceAll('.github', 'core');
      titles.set(key, [...(titles.get(key) ?? []), path]);
    }
  }
  return titles;
}

function suitesAt(ref) {
  const paths = git(['ls-tree', '-r', '--name-only', ref]).split('\n').filter((path) => path.endsWith('.test.mjs'));
  const input = paths.map((path) => `${ref}:${path}\n`).join('');
  const raw = spawnSync('git', ['cat-file', '--batch'], { cwd: repoRoot, input, maxBuffer: MAX }).stdout;
  let at = 0;
  return paths.map((path) => {
    const start = raw.indexOf(10, at) + 1;
    const end = start + Number(raw.toString('utf8', at, start - 1).split(' ')[2]);
    at = end + 1;
    return [path, raw.toString('utf8', start, end)];
  });
}

const suitesNow = () => present(['*.test.mjs']).map((path) => [path, readFileSync(join(repoRoot, path), 'utf8')]);

// `<file>: <title>` of every test that `after` holds fewer times than `before`.
function lost(before, after) {
  const kept = titlesIn(after);
  return [...titlesIn(before)]
    .filter(([title, paths]) => (kept.get(title)?.length ?? 0) < paths.length)
    .map(([title, paths]) => `${paths[0]}: ${title}`);
}

test('[Q-no-lost-checks-in-the-move] each landing of the move keeps every test title except [R35-16]', () => {
  const log = spawnSync('git', ['log', '--first-parent', '--diff-filter=A', '--format=%H', 'main', '--', SELF], {
    cwd: repoRoot,
    encoding: 'utf8',
  });
  const landing = log.stdout.trim().split('\n').at(-1);

  const source = lost(suitesAt('41b2a82'), suitesAt('1e0469c'));
  assert.equal(source.length, 1, source.join('\n'));
  assert.ok(source[0].startsWith('tests/home-repo-workflow/p01-s02.test.mjs: [R35-16] '), source[0]);

  assert.deepEqual(lost(suitesAt('fde193f'), landing === '' ? suitesNow() : suitesAt(landing)), []);

  const suite = (text) => [['tests/a.test.mjs', text]];
  const two = suite("test('[R1-01] a', () => {});\ntest('[R1-02] b', () => {});\n");
  assert.deepEqual(lost(two, suite("test('[R1-01] a', () => {});\n")), ['tests/a.test.mjs: [R1-02] b']);
});
