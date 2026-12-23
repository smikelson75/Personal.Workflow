// Acceptance tests for P47 S02: card-review.mjs old names the old lint errors of the Cards about to be presented.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = join(repoRoot, 'core/skills/work-planner/scripts/card-review.mjs');
const AGENT_INSTRUCTIONS = ['AGENTS', 'md'].join('.');
const PHASE_FILE = '.workflow/plans/calc/phase-04.md';

const MSG = {
  'no-var': 'Unexpected var, use let or const instead.',
  complexity: 'Function total has a complexity of 12.',
  'no-shadow': 'value is already declared in the upper scope.',
  'no-console': 'Unexpected console statement.',
  'no-unused-vars': 'spare is assigned a value but never used.',
};

// The synthetic lint script: it covers existing .mjs files and reports each line that holds `lint-err <rule>
// <message>` or `lint-stuck <rule> <message>` as an error. `fix` removes the `lint-err no-var` errors, changes the
// bytes of every file it covers, and then reports. With `crash`, `fix` changes the files and ends as unusable.
// It records each call in `logPath`, outside the repository.
function lintScript(logPath, crash) {
  return `import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';

const argv = process.argv.slice(2);
appendFileSync(${JSON.stringify(logPath)}, JSON.stringify({ argv }) + '\\n');

const operation = argv[0];
const given = argv.slice(argv.indexOf('--') + 1);
const files = given.filter((path) => path.endsWith('.mjs') && existsSync(path));
if (operation === 'fix') {
  for (const file of files) {
    const fixed = readFileSync(file, 'utf8').replace(/\\/\\/ lint-err no-var .*/g, '// fixed');
    writeFileSync(file, fixed + '// formatted\\n');
  }
  if (${JSON.stringify(crash)}) {
    console.log(JSON.stringify({ cause: 'acme tool crashed' }));
    process.exit(1);
  }
}

const errors = [];
for (const file of files) {
  readFileSync(file, 'utf8').split('\\n').forEach((line, index) => {
    const found = /\\/\\/ lint-(?:err|stuck) (\\S+) (.+)$/.exec(line);
    if (found) errors.push({ file, line: index + 1, rule: found[1], message: found[2] });
  });
}
console.log(JSON.stringify({ files, errors, unformatted: [], exceptions: [], settings: [], cause: null }));
process.exitCode = errors.length > 0 ? 2 : 0;
`;
}

const err = (rule) => `// lint-err ${rule} ${MSG[rule]}`;
const stuck = (rule) => `// lint-stuck ${rule} ${MSG[rule]}`;

// A module of 10 lines; `at` maps a line number to the text of that line.
function source(name, at = {}) {
  const lines = Array.from({ length: 10 }, (_, index) => at[index + 1] ?? `export const ${name}${index + 1} = 1;`);
  return `${lines.join('\n')}\n`;
}

const FILES = {
  S01: 'edit `src/setup.mjs`',
  S02: 'edit `src/total.mjs`; create `src/round.mjs`',
  S03: 'edit `src/total.mjs`; edit `src/api.mjs`; delete `src/old.mjs`',
};

function cardText(id, { kind, files, lintFixes }) {
  const fixes = lintFixes.length === 0 ? [] : ['- **Old lint fixes:**', ...lintFixes.map((text) => `  - ${text}`)];
  return [
    `## ${id} - Card ${id}`,
    '',
    `- **Kind:** ${kind}`,
    `- **Goal:** the goal of ${id}.`,
    `- **Depends on:** ${id === 'S03' ? 'S02' : 'none'}`,
    '- **Tier:** junior - one small module',
    '- **Scenarios:**',
    `  - R1-${id.slice(1)}: Given a, when b, then c.`,
    `- **Acceptance tests:** \`tests/acceptance/p04-${id.toLowerCase()}.test.mjs\``,
    `- **Files:** ${files}`,
    ...fixes,
    '- **Patterns:** `src/other.mjs:1 - export form`',
    '- **Decisions:** the modules export named constants only.',
    '- **Do not:** add dependencies',
    '- **Done when:** written at Phase Review',
    '- **Stop and report if:** a file outside Files must change',
    '',
  ].join('\n');
}

// The base of the Card: committed with a clean tree. `sources` adds or replaces files under `src/`, `status` the
// slice statuses, `files` the `Files` lines, `lintFixes` the `Old lint fixes` sub-bullets per Card.
function withRepo({ sources = {}, status = {}, files = {}, lintFixes = {}, crash = false }, fn) {
  const repo = tempRepo();
  const outside = mkdtempSync(join(tmpdir(), 'wfcore-p47s02-'));
  const logPath = join(outside, 'calls.jsonl');
  try {
    repo.write(AGENT_INSTRUCTIONS, '# Demo\n\nStack: acme-stack\n');
    repo.write('lint.workflow.json', '{"addon": "acme-lint"}\n');
    repo.write(
      '.github/skills/acme-lint/SKILL.md',
      '---\nname: acme-lint\ndescription: Synthetic lint add-on.\n---\n\n# acme-lint\n\n- **Lint stack:** acme-stack\n',
    );
    repo.write('.github/skills/acme-lint/scripts/lint-check.mjs', lintScript(logPath, crash));

    const rows = ['S01', 'S02', 'S03'].map((id) => `| ${id} | Card ${id} | ${status[id] ?? 'planned'} |`);
    repo.write(
      '.workflow/plans/calc/plan.md',
      `# calc plan\n\n- Oracle: \`tests/acceptance\`\n\n## P04 slices\n\n| # | Slice | Status |\n|---|-------|--------|\n${rows.join('\n')}\n`,
    );
    const header = [
      '# P04 - Totals',
      '',
      '- **Outcome:** a user can read a total',
      '- **Covers:** R1',
      '- **Invariants:** ES modules, zero dependencies.',
      '- **Harness:**',
      '  - run: `node --test`',
      '- **Planning sweeps:**',
      '  - Locked tests: none',
      '  - Sibling rules: none',
      '  - Path case: none',
      '- **Card Check:** 2 Cards checked (S02, S03); 0 faults fixed (none); 0 unresolved',
      '- **Gate:**',
      '  - suite: `node --test`',
      '',
    ].join('\n');
    const cards = ['S01', 'S02', 'S03'].map((id) =>
      cardText(id, {
        kind: id === 'S01' ? 'setup' : 'build',
        files: files[id] ?? FILES[id],
        lintFixes: lintFixes[id] ?? [],
      }),
    );
    repo.write(PHASE_FILE, `${header}\n${cards.join('\n')}`);
    repo.write('.workflow/specs/calc-spec.md', '# calc spec\n\n- R1: a total is read.\n');

    const all = {
      'setup.mjs': source('setup'),
      'total.mjs': source('total'),
      'api.mjs': source('api'),
      'old.mjs': source('old'),
      'other.mjs': source('other'),
      ...sources,
    };
    for (const [name, text] of Object.entries(all)) repo.write(`src/${name}`, text);
    repo.commit('fixture');

    fn({
      repo,
      run(...args) {
        const env = { ...process.env };
        delete env.NODE_TEST_CONTEXT;
        for (const key of Object.keys(env)) {
          if (key.toUpperCase() === 'WORKFLOW_HOME') delete env[key];
        }
        const res = spawnSync(process.execPath, [SCRIPT, ...args], { cwd: repo.dir, env, encoding: 'utf8' });
        const out = (res.stdout ?? '').replace(/\r?\n$/, '');
        return {
          status: res.status,
          stdout: res.stdout,
          stderr: res.stderr,
          lines: out === '' ? [] : out.split(/\r?\n/),
          note: `${args.join(' ')}\nstdout: ${res.stdout}\nstderr: ${res.stderr}`,
        };
      },
      calls() {
        if (!existsSync(logPath)) return [];
        return readFileSync(logPath, 'utf8')
          .split('\n')
          .filter(Boolean)
          .map((line) => JSON.parse(line).argv);
      },
      // The bytes of every file under src/, and what git sees as changed.
      snapshot() {
        const dir = join(repo.dir, 'src');
        const bytes = Object.fromEntries(
          readdirSync(dir).sort().map((name) => [name, readFileSync(join(dir, name)).toString('base64')]),
        );
        const git = spawnSync('git', ['status', '--porcelain'], { cwd: repo.dir, encoding: 'utf8' });
        return { bytes, status: git.stdout };
      },
    });
  } finally {
    repo.cleanup();
    rmSync(outside, { recursive: true, force: true });
  }
}

const pathsOf = (argv) => argv.slice(argv.indexOf('--') + 1).map((path) => path.replace(/^\.\//, ''));

const line = (path, n, rule, cards, automatic = false) =>
  `Old lint error: ${path}:${n} ${rule} - ${MSG[rule]}${automatic ? ' (automatic)' : ''} - edited by ${cards}`;

// The summary line, with either noun form for a count of 1.
function assertOutput(res, errorLines, errors, files, label = '') {
  const note = `${label}\n${res.note}`;
  assert.equal(res.status, 0, note);
  assert.deepEqual(res.lines.slice(0, -1), errorLines, note);
  const summary = new RegExp(
    `^Old lint checked: ${errors} ${errors === 1 ? 'errors?' : 'errors'} in ${files} ${files === 1 ? 'files?' : 'files'}$`,
  );
  assert.match(res.lines.at(-1) ?? '', summary, note);
}

const totalErrors = () => source('total', { 3: err('no-var'), 8: err('complexity') });
const apiErrors = () => source('api', { 2: err('no-shadow') });

test('[R195-05] old prints each old lint error of the edited files, marks the automatic one, and changes nothing', () => {
  const sources = {
    'total.mjs': totalErrors(),
    'api.mjs': apiErrors(),
    'old.mjs': source('old', { 4: err('no-unused-vars') }),
  };
  withRepo({ sources }, (fx) => {
    const before = fx.snapshot();

    const res = fx.run('old', 'calc', 'P04');

    assert.equal(res.status, 0, res.note);
    assert.deepEqual(
      res.lines,
      [
        line('src/api.mjs', 2, 'no-shadow', 'S03'),
        line('src/total.mjs', 3, 'no-var', 'S02, S03', true),
        line('src/total.mjs', 8, 'complexity', 'S02, S03'),
        'Old lint checked: 3 errors in 2 files',
      ],
      res.note,
    );
    assert.deepEqual(fx.snapshot(), before, res.note);
  });
});

test('[R195-06] two errors with the same rule and message are not automatic when fix removes only one', () => {
  const sources = { 'total.mjs': source('total', { 3: err('no-var'), 5: stuck('no-var') }) };
  withRepo({ sources }, (fx) => {
    const before = fx.snapshot();

    const res = fx.run('old', 'calc', 'P04');

    assertOutput(
      res,
      [line('src/total.mjs', 3, 'no-var', 'S02, S03'), line('src/total.mjs', 5, 'no-var', 'S02, S03')],
      2,
      1,
    );
    assert.deepEqual(fx.snapshot(), before, res.note);
  });
});

test('[R195-07] old --setup prints only the errors of the setup Card and lints no file of another Card', () => {
  const sources = {
    'setup.mjs': source('setup', { 4: err('no-console') }),
    'total.mjs': totalErrors(),
    'api.mjs': apiErrors(),
  };
  withRepo({ sources }, (fx) => {
    const res = fx.run('old', 'calc', 'P04', '--setup');

    assertOutput(res, [line('src/setup.mjs', 4, 'no-console', 'S01')], 1, 1);
    const calls = fx.calls();
    assert.ok(calls.length > 0, res.note);
    for (const argv of calls) assert.ok(!pathsOf(argv).includes('src/total.mjs'), `${argv.join(' ')}\n${res.note}`);
  });
});

test('[R195-08] an error that an unfinished approved Card takes is left out until that Card is completed', () => {
  const lintFixes = { S02: [`src/total.mjs:8 complexity - ${MSG.complexity}`] };
  const cases = [
    { label: 'S02 ready, the error still at line 8', s02: 'ready', at: 8 },
    { label: 'S02 ready, the error moved to line 9', s02: 'ready', at: 9 },
    { label: 'S02 completed', s02: 'completed', at: 8 },
  ];
  for (const { label, s02, at } of cases) {
    const sources = {
      'total.mjs': source('total', { 3: err('no-var'), [at]: err('complexity') }),
      'api.mjs': apiErrors(),
    };
    withRepo({ sources, lintFixes, status: { S02: s02 } }, (fx) => {
      const res = fx.run('old', 'calc', 'P04');

      const taken = s02 !== 'completed';
      const expected = [
        line('src/api.mjs', 2, 'no-shadow', 'S03'),
        line('src/total.mjs', 3, 'no-var', 'S03', true),
        ...(taken ? [] : [line('src/total.mjs', at, 'complexity', 'S03')]),
      ];
      assertOutput(res, expected, expected.length, 2, label);
    });
  }
});

test('[R195-09] old reports 0 errors and never runs fix when no edited file exists or none holds an error', () => {
  const cases = [
    {
      label: 'no presented Card edits an existing file',
      options: {
        files: {
          S01: 'create `src/setup-new.mjs`',
          S02: 'create `src/round.mjs`',
          S03: 'create `src/more.mjs`; delete `src/old.mjs`',
        },
        sources: { 'old.mjs': source('old', { 4: err('no-unused-vars') }), 'total.mjs': totalErrors() },
      },
    },
    { label: 'the edited files hold no old lint error', options: {} },
  ];
  for (const { label, options } of cases) {
    withRepo(options, (fx) => {
      const res = fx.run('old', 'calc', 'P04');

      assert.equal(res.status, 0, `${label}\n${res.note}`);
      assert.deepEqual(res.lines, ['Old lint checked: 0 errors in 0 files'], `${label}\n${res.note}`);
      assert.deepEqual(fx.calls().filter((argv) => argv[0] === 'fix'), [], `${label}\n${res.note}`);
    });
  }
});

test('[R195-10] a fix run that changes a file and crashes stops with exit 3 and leaves the file as before', () => {
  const sources = { 'total.mjs': totalErrors(), 'api.mjs': apiErrors() };
  withRepo({ sources, crash: true }, (fx) => {
    const before = fx.snapshot();

    const res = fx.run('old', 'calc', 'P04');

    assert.equal(res.status, 3, res.note);
    assert.deepEqual(
      res.lines,
      ['Lint stopped: acme tool crashed', 'Continue: run /acme-lint in a fresh Conversation.'],
      res.note,
    );
    assert.ok(fx.calls().some((argv) => argv[0] === 'fix' && pathsOf(argv).includes('src/total.mjs')), res.note);
    assert.deepEqual(fx.snapshot(), before, res.note);
  });
});

test('[Q-no-whole-repository-lint-planning] old and ready lint only files that the presented Cards edit', () => {
  const sources = {
    'total.mjs': totalErrors(),
    'api.mjs': apiErrors(),
    'other.mjs': source('other', { 6: err('no-unused-vars') }),
  };
  // S01 is built before Phase Review, so the presented Cards are S02 and S03.
  withRepo({ sources, status: { S01: 'completed' } }, (fx) => {
    const old = fx.run('old', 'calc', 'P04');
    assert.equal(old.status, 0, old.note);
    const ready = fx.run('ready', 'calc', 'P04');

    const calls = fx.calls();
    assert.ok(calls.length > 0, old.note);
    for (const argv of calls) {
      for (const path of pathsOf(argv)) {
        assert.ok(['src/total.mjs', 'src/api.mjs'].includes(path), `${argv.join(' ')}\n${old.note}\n${ready.note}`);
      }
    }
    for (const res of [old, ready]) {
      assert.ok(!`${res.stdout}${res.stderr}`.includes('src/other.mjs'), res.note);
    }
  });
});
