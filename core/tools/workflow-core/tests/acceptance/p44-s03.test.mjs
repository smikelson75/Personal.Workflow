import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = join(repoRoot, 'core/skills/pull-work/scripts/done-when.mjs');
const AGENT_INSTRUCTIONS = ['AGENTS', 'md'].join('.');
const PHASE_FILE = '.workflow/plans/calc/phase-04.md';
const LINT_CONFIG = '{"addon": "acme-lint", "args": ["--config", "a b&c$(x)"]}\n';
const OWN_LINE = 'node --test --test-reporter=tap tests/s02.test.mjs';

// Synthetic add-on: covers existing .mjs files, reports `no-var` and trailing spaces.
const LINT_SCRIPT = `import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const argv = process.argv.slice(2);
const operation = argv[0];
const files = argv.slice(argv.indexOf('--') + 1).filter((path) => path.endsWith('.mjs') && existsSync(path));
const errors = [];
const unformatted = [];
for (const file of files) {
  let text = readFileSync(file, 'utf8');
  if (operation !== 'check') {
    text = text.replace(/[ \\t]+$/gm, '');
    writeFileSync(file, text);
  }
  text.split('\\n').forEach((line, index) => {
    if (line.startsWith('var ')) errors.push({ file, line: index + 1, rule: 'no-var', message: 'Unexpected var.' });
  });
  if (/[ \\t]+$/m.test(text)) unformatted.push(file);
}
console.log(JSON.stringify({ files, errors, unformatted, exceptions: [], settings: [], cause: null }));
process.exitCode = errors.length > 0 || unformatted.length > 0 ? 2 : 0;
`;

const PLAN = [
  '# calc plan',
  '',
  '- Lane: standard',
  '- Next: P04',
  '- Tests locked: `abc1234`',
  '- Oracle: `tests/acceptance/`, `tests/s02.test.mjs`',
  '',
  '## Phases',
  '',
  '- P04 - Parser: in progress',
  '',
].join('\n');

const HEADER = [
  '# P04 - Parser',
  '',
  '- **Outcome:** the parser reads tokens',
  '- **Covers:** R3',
  '- **Invariants:** ES modules only',
  '- **Harness:**',
  '  - run: `node --test --test-reporter=tap`; select `--test-name-pattern="<regex of IDs>"`',
  '  - tag: test title starts with `[R3-01]`',
  '  - count: the `# pass N` line',
  '  - assert: `^\\s*assert|\\btest\\(`',
  '- **Gate:**',
  '  - suite: `node --test "tests/*.test.mjs" "tests/unit/*.test.mjs"`',
  '  - traceability: `node .github/skills/pull-work/scripts/gate-suites.mjs trace calc P04` R3-02',
  '  - lock: `git diff --exit-code abc1234 -- tests/acceptance`',
  '  - mutation: none',
  '',
];

function card({ id, kind, tier = 'junior', depends = 'none', extra = [], files, doneWhen }) {
  return [
    `## ${id} - Slice ${id}`,
    '',
    `- **Kind:** ${kind}`,
    `- **Goal:** slice ${id} works`,
    `- **Depends on:** ${depends}`,
    `- **Tier:** ${tier} - fixture`,
    ...extra,
    `- **Files:** ${files}`,
    '- **Patterns:** `src/total.mjs:1 - the export form`',
    '- **Decisions:** the module keeps its export',
    '- **Do not:** edit `tests/acceptance/**`; add dependencies',
    `- **Done when:** \`${doneWhen}\` exits 0`,
    '- **Stop and report if:** a file outside Files must change; same failure after 3 attempts',
    '',
  ].join('\n');
}

const SETUP_S01 = card({
  id: 'S01',
  kind: 'setup',
  files: 'edit `src/setup.mjs`; edit `tests/unit/setup.test.mjs`',
  doneWhen: 'node --test tests/unit/setup.test.mjs',
});

const BUILD_S02 = card({
  id: 'S02',
  kind: 'build',
  extra: [
    '- **Scenarios:**',
    '  - R3-02: Given `1 + 2`, when `total` runs, then it returns `3`.',
    '- **Acceptance tests:** `tests/s02.test.mjs`',
  ],
  files: 'edit `src/total.mjs`; edit `README.md`',
  doneWhen: 'node --test tests/s02.test.mjs',
});

const passing = (title) => `import { test } from 'node:test';\n\ntest('${title}', () => {});\n`;

// The base: a `Lint Config`, the synthetic add-on, and phase 04 of `calc` with the given Cards.
function withRepo(cards, fn, { lintConfig = true, extraFiles = [] } = {}) {
  const repo = tempRepo();
  try {
    repo.write(AGENT_INSTRUCTIONS, '# Demo\nStack: acme-stack\n');
    if (lintConfig) repo.write('lint.workflow.json', LINT_CONFIG);
    repo.write('.github/skills/acme-lint/SKILL.md', '# acme-lint\n\n- **Lint stack:** acme-stack\n');
    repo.write('.github/skills/acme-lint/scripts/lint-check.mjs', LINT_SCRIPT);
    repo.write('.workflow/plans/calc/plan.md', PLAN);
    repo.write(PHASE_FILE, [...HEADER, ...cards].join('\n'));
    repo.write('src/total.mjs', 'export const total = 1;\n');
    repo.write('src/setup.mjs', 'export const setup = 1;\n');
    repo.write('README.md', '# calc\n');
    repo.write('tests/s02.test.mjs', passing('[R3-02] adds'));
    repo.write('tests/unit/setup.test.mjs', passing('setup runs'));
    for (const [path, text] of extraFiles) repo.write(path, text);
    repo.commit('fixture');
    fn(repo);
  } finally {
    repo.cleanup();
  }
}

function cleanEnv() {
  const env = { ...process.env };
  delete env.WORKFLOW_HOME;
  delete env.NODE_TEST_CONTEXT;
  return env;
}

function doneWhen(repo, ...args) {
  const res = spawnSync(process.execPath, [SCRIPT, ...args], { cwd: repo.dir, encoding: 'utf8', env: cleanEnv() });
  return { status: res.status, stdout: res.stdout, stderr: res.stderr };
}

const tapCard = (repo, id) => doneWhen(repo, 'tap', '--card', 'calc', 'P04', id);

const outLines = (text) => text.replace(/\r?\n$/, '').split(/\r?\n/);

// `node <path>focused-lint.mjs check calc P04 <id>`, where the path may be quoted.
const focused = (id) => new RegExp(`^node .*focused-lint\\.mjs["']? check calc P04 ${id}$`);

const runInShell = (repo, line) =>
  spawnSync(line, { cwd: repo.dir, encoding: 'utf8', env: cleanEnv(), shell: true });

test('[R193-18] tap --card ends with the focused check, and that line passes and fails with the Card files', () => {
  withRepo([SETUP_S01, BUILD_S02], (repo) => {
    const res = tapCard(repo, 'S02');
    assert.equal(res.status, 0, res.stderr);
    const printed = outLines(res.stdout);
    assert.equal(printed.length, 2, `expected 2 lines, got: ${res.stdout}`);
    assert.equal(printed[0], OWN_LINE);
    assert.match(printed[1], focused('S02'));

    const clean = runInShell(repo, printed[1]);
    assert.equal(clean.status, 0, `${clean.stdout}${clean.stderr}`);

    repo.write('src/total.mjs', 'export const total = 1;\nvar x = 1\n');
    const dirty = runInShell(repo, printed[1]);
    assert.equal(dirty.status, 1, `${dirty.stdout}${dirty.stderr}`);
    assert.match(dirty.stdout, /^lint: src\/total\.mjs:/m);
  });
});

test('[R193-19] every build, setup, and fix Card of every Tier ends with its focused check; verify and test-fix do not', () => {
  const tiers = ['junior', 'senior', 'main'];
  const cards = [];
  const extraFiles = [];
  const checked = [];
  let next = 0;
  const nextId = () => `S${String((next += 1)).padStart(2, '0')}`;
  const source = (id) => {
    extraFiles.push([`src/${id}.mjs`, `export const ${id} = 1;\n`]);
    return `edit \`src/${id}.mjs\``;
  };
  const suite = (path, title) => extraFiles.push([path, passing(title)]);

  const built = [];
  for (const tier of tiers) {
    const id = nextId();
    const scenario = `R3-1${next}`;
    const path = `tests/acceptance/p04-${id}.test.mjs`;
    suite(path, `[${scenario}] works`);
    built.push({ id, scenario, path });
    checked.push(id);
    cards.push(
      card({
        id,
        kind: 'build',
        tier,
        extra: [
          '- **Scenarios:**',
          `  - ${scenario}: Given a value, when \`${id}\` runs, then it returns it.`,
          `- **Acceptance tests:** \`${path}\``,
        ],
        files: source(id),
        doneWhen: `node --test ${path}`,
      }),
    );
  }
  for (const tier of tiers) {
    const id = nextId();
    const path = `tests/unit/${id}.test.mjs`;
    suite(path, `${id} runs`);
    checked.push(id);
    cards.push(card({ id, kind: 'setup', tier, files: source(id), doneWhen: `node --test ${path}` }));
  }
  tiers.forEach((tier, index) => {
    const id = nextId();
    const served = built[index];
    checked.push(id);
    cards.push(
      card({
        id,
        kind: 'fix',
        tier,
        depends: served.id,
        extra: [`- **Restores:** ${served.scenario} in \`${served.path}\``],
        files: source(id),
        doneWhen: `node --test ${served.path}`,
      }),
    );
  });

  const verifyId = nextId();
  suite('tests/acceptance/p04-verify.test.mjs', '[Q-fast] stays fast');
  cards.push(
    card({
      id: verifyId,
      kind: 'verify',
      extra: [
        '- **Scenarios:**',
        '  - Q-fast: Given the parser, when `total` runs, then it returns within 1 second.',
        '- **Acceptance tests:** `tests/acceptance/p04-verify.test.mjs`',
      ],
      files: 'none',
      doneWhen: 'node --test tests/acceptance/p04-verify.test.mjs',
    }),
  );
  const testFixId = nextId();
  cards.push(
    card({
      id: testFixId,
      kind: 'test-fix',
      tier: 'main',
      extra: [
        '- **Scope:** assertion',
        `- **Restores:** ${built[0].scenario}`,
        `- **Acceptance tests:** \`${built[0].path}\``,
      ],
      files: `edit \`${built[0].path}\``,
      doneWhen: `node --test ${built[0].path}`,
    }),
  );

  withRepo(
    cards,
    (repo) => {
      for (const id of checked) {
        const res = tapCard(repo, id);
        assert.equal(res.status, 0, `${id}: ${res.stdout}${res.stderr}`);
        assert.match(outLines(res.stdout).at(-1), focused(id), `${id}: ${res.stdout}`);
      }
      for (const id of [verifyId, testFixId]) {
        const res = tapCard(repo, id);
        assert.equal(res.status, 0, `${id}: ${res.stdout}${res.stderr}`);
        assert.doesNotMatch(res.stdout, /focused-lint\.mjs/, id);
      }
    },
    { extraFiles },
  );
});

test('[R193-20] before and own never print the focused check, while tap --card does', () => {
  withRepo([SETUP_S01, BUILD_S02], (repo) => {
    for (const args of [
      ['before', 'calc', 'P04', 'S02'],
      ['before', 'calc', 'P04', 'S01'],
      ['own', 'calc', 'P04', 'S02'],
    ]) {
      const res = doneWhen(repo, ...args);
      assert.equal(res.status, 0, `${args.join(' ')}: ${res.stdout}${res.stderr}`);
      assert.doesNotMatch(res.stdout, /focused-lint\.mjs/, args.join(' '));
    }

    for (const id of ['S01', 'S02']) {
      const sent = tapCard(repo, id);
      assert.equal(sent.status, 0, sent.stderr);
      assert.match(outLines(sent.stdout).at(-1), focused(id), `tap --card ${id}: ${sent.stdout}`);
    }
  });
});

test('[R199-02] the focused check joins the sent Done when only once a Lint Config is committed, with no phase edit', () => {
  withRepo(
    [SETUP_S01, BUILD_S02],
    (repo) => {
      const without = tapCard(repo, 'S02');
      assert.equal(without.status, 0, without.stderr);
      assert.equal(without.stdout, `${OWN_LINE}\n`);

      const phaseBefore = readFileSync(join(repo.dir, PHASE_FILE));
      repo.write('lint.workflow.json', LINT_CONFIG);
      repo.commit('add the Lint Config');

      const added = tapCard(repo, 'S02');
      assert.equal(added.status, 0, added.stderr);
      assert.match(outLines(added.stdout).at(-1), focused('S02'), added.stdout);
      assert.deepEqual(readFileSync(join(repo.dir, PHASE_FILE)), phaseBefore);
    },
    { lintConfig: false },
  );
});
