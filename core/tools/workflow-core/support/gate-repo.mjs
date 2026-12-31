// Temp Project Repo for the gate-suites.mjs tests: Products with Plans, a phase Gate, and test files that log each run.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fromTemplate, repoRoot, tempRepo } from './harness.mjs';

export const SCRIPT = 'core/skills/pull-work/scripts/gate-suites.mjs';
export const SUITE = 'node --test "tests/calc/*.test.mjs" "tests/unit/*.test.mjs" "tests/ledger/*.test.mjs"';

// Builds ID text without spelling a literal tag in the calling test file: id('R3', '01') is `R3-01`.
export const id = (requirement, number) => [requirement, number].join('-');

export function planText({ oracle, phases = [['P04', 'gating']], next = 'gate P04' }) {
  return [
    '# plan',
    '',
    `- Next: ${next}`,
    `- Oracle: \`${oracle}\``,
    '',
    '## Phases',
    '',
    '| # | Phase | Status | Covers | Detail |',
    '|---|-------|--------|--------|--------|',
    ...phases.map(([phase, status]) => `| ${phase} | work | ${status} | R3 | |`),
    '',
  ].join('\n');
}

// `known` is [[title, owner]]; `trace` is the text after `  - traceability: `.
export function phaseText({ phase = 'P04', suite = SUITE, known = [], trace }) {
  const traceLine = trace ?? `\`node ${SCRIPT} trace calc ${phase}\` ${id('R3', '01')}`;
  return [
    `# ${phase} - work`,
    '',
    '- **Outcome:** work',
    '- **Harness:**',
    '  - run: `node --test`; select `--test-name-pattern="<ids>"`; exclude with `--test-skip-pattern="<regex>"`',
    ...(known.length > 0
      ? ['- **Known failures:**', ...known.map(([title, owner]) => `  - \`${title}\` - owner ${owner}`)]
      : []),
    '- **Gate:**',
    `  - suite: \`${suite}\``,
    `  - traceability: ${traceLine}`,
    '  - mutation: none',
    '',
  ].join('\n');
}

// The gate members over a repository of harness.mjs. The run log lies beside the repository.
// `named` makes each test file name its log in its own text; otherwise the text finds the log when it runs.
function gateOver(repo, named = false) {
  const log = `${repo.dir}.runs.log`;
  const git = (...args) => {
    const res = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], {
      cwd: repo.dir,
      encoding: 'utf8',
    });
    if (res.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${res.stderr}`);
    return res.stdout.trim();
  };

  const gate = {
    dir: repo.dir,
    git,
    write: repo.write,
    commit: repo.commit,
    // Writes a test file. `tests` is [{ title, fail?, skip? }]. The file logs its path once per run.
    tests(path, tests) {
      const body = tests.map(({ title, fail = false, skip = false }) => {
        const action = fail ? "throw new Error('broken')" : '';
        return `test(${JSON.stringify(title)}, { skip: ${skip} }, () => { ${action} });`;
      });
      const logLine = JSON.stringify(`${path}\n`);
      const head = named
        ? [
            "import { appendFileSync } from 'node:fs';",
            "import { test } from 'node:test';",
            `appendFileSync(${JSON.stringify(log)}, ${logLine});`,
          ]
        : [
            "import { appendFileSync, existsSync } from 'node:fs';",
            "import { dirname, join } from 'node:path';",
            "import { test } from 'node:test';",
            // The text names no repository, so that it is the same in every copy of a template.
            'let root = import.meta.dirname;',
            "while (!existsSync(join(root, '.git')) && dirname(root) !== root) root = dirname(root);",
            `appendFileSync(\`\${root}.runs.log\`, ${logLine});`,
          ];
      repo.write(path, [...head, ...body, ''].join('\n'));
    },
    // The test files run since the last call, sorted, with repeats.
    ran() {
      const text = existsSync(log) ? readFileSync(log, 'utf8') : '';
      rmSync(log, { force: true });
      return text
        .split('\n')
        .filter((line) => line !== '')
        .sort();
    },
    // Runs gate-suites.mjs. NODE_TEST_CONTEXT stays set on purpose: the script must remove it for its children.
    run(...args) {
      const env = { ...process.env };
      delete env.WORKFLOW_HOME;
      delete env.NODE_OPTIONS;
      const res = spawnSync(process.execPath, [join(repoRoot, SCRIPT), ...args], {
        cwd: repo.dir,
        encoding: 'utf8',
        env,
      });
      return {
        status: res.status,
        stdout: res.stdout,
        stderr: res.stderr,
        lines: res.stdout.split(/\r?\n/).filter((line) => line !== ''),
      };
    },
    // The absolute results folder of a Phase.
    results(phase = 'P04', slug = 'calc') {
      const dotGit = join(repo.dir, '.git');
      if (statSync(dotGit, { throwIfNoEntry: false })?.isDirectory()) {
        return join(dotGit, 'workflow-core', 'gate', `${slug}-${phase}`);
      }
      return resolve(repo.dir, git('rev-parse', '--git-path', `workflow-core/gate/${slug}-${phase}`));
    },
    // Commits one change on `main` and merges it into the Working Branch; returns the merge commit sha.
    mergeMain(path = 'notes.txt') {
      const branch = git('symbolic-ref', '--short', 'HEAD');
      git('switch', 'main');
      repo.write(path, `${path}\n`);
      repo.commit('docs: move main');
      git('switch', branch);
      git('merge', '--no-edit', 'main');
      return git('rev-parse', 'HEAD');
    },
    cleanup() {
      repo.cleanup();
      rmSync(log, { force: true });
    },
  };

  return gate;
}

// Writes the content of a gate repository and makes its 2 commits.
function fill(gate, { products = { ledger: 'tests/ledger' }, suite = SUITE, known = [], trace }) {
  gate.write('.workflow/language.md', '# Language\n');
  for (const [slug, oracle] of Object.entries(products)) {
    gate.write(`.workflow/plans/${slug}/plan.md`, planText({ oracle, phases: [['P01', 'completed']], next: 'done' }));
  }
  gate.tests('tests/unit/parser.test.mjs', [{ title: 'parser reads a row' }]);
  for (const [slug, oracle] of Object.entries(products)) {
    gate.tests(`${oracle}/total.test.mjs`, [{ title: `[${id('R2', '01')}] ${slug} total` }]);
  }
  gate.commit('docs: start main');
  gate.git('switch', '-c', 'workflow/calc-p04');
  gate.write('.workflow/plans/calc/plan.md', planText({ oracle: 'tests/calc' }));
  gate.write('.workflow/plans/calc/phase-04.md', phaseText({ suite, known, trace }));
  gate.tests('tests/calc/sum.test.mjs', [{ title: `[${id('R3', '01')}] sum adds` }]);
  gate.commit('docs(calc): start P04');
}

const defaultRepo = fromTemplate(() => {
  const repo = tempRepo();
  try {
    fill(gateOver(repo), {});
  } catch (error) {
    repo.cleanup();
    throw error;
  }
  return repo.dir;
});

// A repository on `workflow/calc-p04` with `calc` (Oracle tests/calc) and `ledger` (Oracle tests/ledger).
// `products` maps each sibling slug to its Oracle path. Call `cleanup()` in a finally block.
export function gateRepo({ products, suite, known, trace } = {}) {
  const options = { products, suite, known, trace };
  if (Object.values(options).every((value) => value === undefined)) return gateOver(defaultRepo());
  const gate = gateOver(tempRepo(), true);
  fill(gate, options);
  return gate;
}
