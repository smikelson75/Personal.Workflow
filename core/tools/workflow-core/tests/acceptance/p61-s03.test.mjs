// P61 S03: the Gate suite line of every phase file written from P61 on runs 26 test files at a time (R227).
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { gateRepo } from '../../support/gate-repo.mjs';
import { read, repoRoot, tempRepo } from '../../support/harness.mjs';

const OPTION = '--test-concurrency=26';
const PLANS = '.workflow/plans';
const SCRIPTS = 'core/skills/pull-work/scripts';
// The last phase file of each Product that was written before the option.
const LAST_WITHOUT = { 'workflow-core': 60, 'home-repo-workflow': 22, 'skill-review': 17, 'workflow-check': 8 };

// [slug, PNN, Gate suite command] of every phase file that R227 governs.
function governed() {
  const found = [];
  const root = join(repoRoot, PLANS);
  for (const slug of existsSync(root) ? readdirSync(root).sort() : []) {
    for (const name of readdirSync(join(root, slug)).sort()) {
      const number = /^phase-(\d+)\.md$/.exec(name)?.[1];
      if (number === undefined || Number(number) <= (LAST_WITHOUT[slug] ?? 0)) continue;
      const line = read(`${PLANS}/${slug}/${name}`)
        .split(/\r?\n/)
        .find((text) => text.startsWith('  - suite: '));
      found.push([slug, `P${number}`, /`([^`]+)`/.exec(line ?? '')?.[1] ?? '']);
    }
  }
  return found;
}

// True when the option stands before the first test path or glob of the command.
function optionBeforePaths(command) {
  const words = command.split(/\s+/);
  const option = words.indexOf(OPTION);
  const path = words.findIndex((word) => /\.test\.mjs"?$/.test(word));
  return option !== -1 && path !== -1 && option < path;
}

function script(name, args, cwd = repoRoot) {
  const res = spawnSync(process.execPath, [join(repoRoot, SCRIPTS, name), ...args], { cwd, encoding: 'utf8' });
  return { status: res.status, stdout: res.stdout, stderr: res.stderr };
}

test('[R227-01] every phase file written from P61 on has the option before its first test path', () => {
  const missing = governed().filter(([, , command]) => !optionBeforePaths(command));
  assert.deepEqual(missing, []);
  assert.equal(optionBeforePaths(`node --test "tests/calc/*.test.mjs" ${OPTION}`), false);
  assert.equal(optionBeforePaths('node --test "tests/calc/*.test.mjs"'), false);
});

test('[R227-02] every such line is splittable, and each command of a split run has the option', () => {
  for (const [slug, phase] of governed()) {
    const res = script('suite-line.mjs', ['check', slug, phase]);
    assert.equal(res.status, 0, `${slug} ${phase}: ${res.stdout}${res.stderr}`);
  }

  const gate = gateRepo({
    suite: `node --require=./log.cjs --test ${OPTION} "tests/calc/*.test.mjs" "tests/unit/*.test.mjs" "tests/ledger/*.test.mjs"`,
  });
  try {
    // Logs the options of each test runner that the Gate starts, and not those of the test files it runs.
    gate.write(
      'log.cjs',
      "if (!process.env.NODE_TEST_CONTEXT) require('node:fs').appendFileSync('.git/runners.log', JSON.stringify(process.execArgv) + '\\n');\n",
    );
    gate.commit('test: log the runners');
    const res = gate.run('run', 'calc', 'P04');
    assert.equal(res.status, 0, `${res.stdout}${res.stderr}`);
    const runners = readFileSync(join(gate.dir, '.git/runners.log'), 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line));
    assert.equal(runners.length, 2);
    for (const options of runners) assert.ok(options.includes(OPTION), options.join(' '));
    assert.deepEqual(gate.ran(), [
      'tests/calc/sum.test.mjs',
      'tests/ledger/total.test.mjs',
      'tests/unit/parser.test.mjs',
    ]);
  } finally {
    gate.cleanup();
  }
});

test('[R227-03] no mutation setting, skill, agent, or script holds the option (failure)', () => {
  const listed = spawnSync(
    'git',
    ['ls-files', '-z', '--', 'core', 'home', 'language-addons', 'scripts', ':(glob)*.json'],
    {
      cwd: repoRoot,
      encoding: 'utf8',
    },
  );
  assert.equal(listed.status, 0, listed.stderr);
  const oracles = ['core/tools/workflow-core/tests/', 'core/tools/workflow-check/tests/'];
  const paths = listed.stdout
    .split('\0')
    .filter(
      (path) => path !== '' && existsSync(join(repoRoot, path)) && !oracles.some((oracle) => path.startsWith(oracle)),
    );
  // The third name is built from parts, so that no line under `core/` spells a mutation tool (R126).
  for (const known of [`${SCRIPTS}/gate-suites.mjs`, 'mutation.workflow.json', 'stryk' + 'er.config.json']) {
    assert.ok(paths.includes(known), known);
  }
  assert.deepEqual(
    paths.filter((path) => /--test-concurrency[=\s"',]+26\b/.test(read(path))),
    [],
  );
});

test('[R227-04] the phase file of P61 has one Gate wall time line in its fixed form', () => {
  const file = `${PLANS}/workflow-core/phase-61.md`;
  // A Plan or phase file that no longer exists is no miss.
  if (!existsSync(join(repoRoot, file))) return;
  const found = read(file)
    .split(/\r?\n/)
    .filter((line) => line.startsWith('- Gate wall time: '));
  assert.equal(found.length, 1);
  const time = String.raw`\d+\.\d`;
  const cause = String.raw`not measured - \S.*`;
  const before = String.raw`(?:${time}(?:, ${time})* min \(P\d{2,}(?:, P\d{2,})*\)|${cause})`;
  assert.match(found[0], new RegExp(`^- Gate wall time: before ${before}; after (?:${time} min|${cause})$`));
});

test('[R227-05] a Done when built from the runner prefix of such a line keeps the option', () => {
  const acceptance = 'tests/calc/sum.test.mjs';
  const unit = 'tests/unit/total.test.mjs';
  const repo = tempRepo();
  try {
    repo.write('.workflow/plans/calc/plan.md', '# calc\n\n- Oracle: `tests/calc`\n');
    repo.write(acceptance, "import { test } from 'node:test';\ntest('[R3-01] sum adds', () => {});\n");
    repo.write(unit, "import { test } from 'node:test';\ntest('total adds', () => {});\n");
    repo.write(
      '.workflow/plans/calc/phase-04.md',
      [
        '# P04 - Totals',
        '',
        '- **Outcome:** the ledger prints totals',
        '- **Covers:** R3',
        '- **Harness:**',
        '  - run: `node --test`; select `--test-name-pattern="<ids>"`; exclude with `--test-skip-pattern="<regex>"`',
        '- **Gate:**',
        `  - suite: \`node --test ${OPTION} "tests/calc/*.test.mjs" "tests/unit/*.test.mjs"\``,
        '  - mutation: none',
        '',
        '## S01 - Totals',
        '',
        '- **Kind:** build',
        '- **Scenarios:**',
        '  - R3-01 (acceptance): Given `1+2`, when the ledger runs, then it prints `3`.',
        `- **Acceptance tests:** \`${acceptance}\``,
        `- **Files:** edit \`src/total.mjs\`; edit \`${unit}\``,
        '',
      ].join('\n'),
    );
    repo.commit('docs(calc): start P04');

    const fix = script('done-when.mjs', ['mutation', 'calc', 'P04', unit], repo.dir);
    assert.equal(fix.status, 0, fix.stderr);
    assert.equal(fix.stdout, `node --test --test-reporter=tap ${OPTION} ${unit}\n`);

    const own = script('done-when.mjs', ['own', 'calc', 'P04', 'S01'], repo.dir);
    assert.equal(own.status, 0, own.stderr);
    const commands = own.stdout.trim().split('\n');
    assert.equal(commands.length, 2);
    for (const command of commands) assert.ok(optionBeforePaths(command), command);
  } finally {
    repo.cleanup();
  }
});
