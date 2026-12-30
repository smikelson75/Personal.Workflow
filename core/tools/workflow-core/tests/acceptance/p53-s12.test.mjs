// P53 S12: a full suite runs also when the names of its test files are longer together than one command line may be.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { gateRepo } from '../../support/gate-repo.mjs';
import { tempRepo } from '../../support/harness.mjs';

const LAND = 'core/skills/retire-product/scripts/retire-land.mjs';

// The longest command line of a direct start on Windows, and of cmd.exe.
const DIRECT_LIMIT = 32767;
const CMD_LIMIT = 8191;

const NAME_LENGTH = 150;

// Test file paths in `folder` whose names alone are longer than `limit` characters together. Each name is long, so that
// few files are needed, and each path stays short enough for git on Windows.
function longPaths(folder, limit) {
  const count = Math.floor(limit / NAME_LENGTH) + 2;
  return Array.from({ length: count }, (_, index) => {
    const start = `acme-${String(index).padStart(3, '0')}-`;
    return `${folder}/${start.padEnd(NAME_LENGTH - '.test.mjs'.length, 'x')}.test.mjs`;
  });
}

// `calc` with P04, Oracle `tests/calc` holding one case, one case in `tests/unit/parser.test.mjs`, the suite line
// `suite`, and one passing case in each of `paths`. Then runs `run`.
function runSuite({ suite, products, paths, files = {} }) {
  const gate = gateRepo({ products, suite });
  try {
    for (const [path, text] of Object.entries(files)) gate.write(path, text);
    paths.forEach((path, index) => gate.tests(path, [{ title: `row ${index} is read` }]));
    gate.commit('test(calc): add P04 tests');
    const run = gate.run('run', 'calc', 'P04');
    return { run, ran: gate.ran() };
  } finally {
    gate.cleanup();
  }
}

// What a variant shows: the exit status, the result line, the breaks, and every file run, with repeats.
const seen = ({ run, ran }) => ({
  status: run.status,
  suite: run.lines.filter((line) => /^(Suite:|Break:|Gate suites stopped:)/.test(line)),
  ran,
});

// A full run that passed and ran each of `files` once, each with its one case.
const passed = (files) => ({ status: 0, suite: [`Suite: pass - ${files.length} tests`], ran: [...files].sort() });

const BASE = ['tests/calc/sum.test.mjs', 'tests/unit/parser.test.mjs'];
const LEDGER = 'tests/ledger/total.test.mjs';

test('[R170-66] a glob whose file names exceed the limit of a direct start runs every test once', () => {
  const suite = 'node --test "tests/**/*.test.mjs"';
  const outside = longPaths('tests/unit', DIRECT_LIMIT);
  const sibling = longPaths('tests/ledger', DIRECT_LIMIT);

  const variants = {
    'outside every Oracle': seen(runSuite({ suite, products: {}, paths: outside })),
    'sibling Oracle': seen(runSuite({ suite, products: { ledger: 'tests/ledger' }, paths: sibling })),
  };

  assert.deepEqual(variants, {
    'outside every Oracle': passed([...BASE, ...outside]),
    'sibling Oracle': passed([...BASE, LEDGER, ...sibling]),
  });
});

test('[R170-67] a shell start whose file names exceed the limit of cmd.exe runs every test once', () => {
  const paths = longPaths('tests/unit', CMD_LIMIT);
  const manifest = { name: 'acme-app', private: true, scripts: { suite: 'node --test --test-reporter=tap' } };
  const files = { 'package.json': `${JSON.stringify(manifest)}\n` };

  const variants = {
    'package script': seen(runSuite({ suite: 'npm run suite -- "tests/**/*.test.mjs"', products: {}, paths, files })),
    'two steps': seen(runSuite({ suite: 'node -v && node --test "tests/**/*.test.mjs"', products: {}, paths })),
  };

  const expected = passed([...BASE, ...paths]);
  assert.deepEqual(variants, { 'package script': expected, 'two steps': expected });
});

const GLOSSARY = `# Language

## Terms
- \`Finding\` - a reported break. Avoid: issue.

## Retired
`;

const SESSION = `# Context - 2026-11-20 11:24

- Status: final
- Relationship: new
- Size: small

## Problem
- users need a tool.

## Users
- \`Developer\` - runs it.

## Workflow
- run it -> see output.

## Requirements
- R1 - Users can run it. Accept: it runs.

## Scope Guardrails
- in: running.
- out: nothing.

## Constraints
- none.

## Success
- v1 succeeds when it runs.

## Decisions
- parked: extras - later.

## Language
- \`Finding\` - a reported break.
`;

const specText = (slug, number) =>
  `# Behavior Spec - ${slug}\n\n## Requirements\n\n### R${number} - ${slug} behavior ${number}\n- Rules:\n  - v${number}\n`;

// A Plan with no `- harness:` line, so that its suite is the test files of its Oracle.
const planText = (slug, sha) => `# Plan - ${slug}

## Phases

| Phase | Name | Status | Covers |
| --- | --- | --- | --- |
| P01 | init | completed | R1 |

## Current state

- Lane: standard
- Reconciled: \`${sha}\`
- Tests locked: \`${sha}\`
- Next: done
- Oracle: \`tests/${slug}\`
`;

// A passing test file that adds its path to `log` once per run.
const loggedTest = (log, path) =>
  [
    "import { appendFileSync } from 'node:fs';",
    "import { test } from 'node:test';",
    `appendFileSync(${JSON.stringify(log)}, ${JSON.stringify(`${path}\n`)});`,
    "test('the row is read', () => {});",
    '',
  ].join('\n');

test('[R143-17] verify runs a sibling suite whose test file names exceed the limit of a direct start', () => {
  const repo = tempRepo();
  const outside = mkdtempSync(join(tmpdir(), 'wfretire-'));
  const log = join(outside, 'runs.log');
  const git = (...args) => {
    const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
    assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
    return res.stdout.trim();
  };
  try {
    git('config', 'user.name', 't');
    git('config', 'user.email', 't@t');
    const paths = longPaths('tests/sib', DIRECT_LIMIT);
    repo.write('README.md', 'demo\n');
    repo.write('.workflow/language.md', GLOSSARY);
    repo.write('.workflow/sessions/context-2026-11-20-1124.md', SESSION);
    repo.write('.workflow/specs/calc-spec.md', specText('calc', 2));
    repo.write('.workflow/specs/sib-spec.md', specText('sib', 1));
    repo.write('tests/calc/calc.test.mjs', loggedTest(log, 'tests/calc/calc.test.mjs'));
    for (const path of paths) repo.write(path, loggedTest(log, path));
    const sha = repo.commit('chore: init specs and tests').slice(0, 7);
    repo.write('.workflow/plans/calc/plan.md', planText('calc', sha));
    repo.write('.workflow/plans/sib/plan.md', planText('sib', sha));
    repo.commit('docs: init plans');

    git('switch', '-c', 'workflow/retire-calc');
    git('rm', '-r', '.workflow/specs/calc-spec.md', '.workflow/plans/calc/plan.md', 'tests/calc/calc.test.mjs');
    repo.commit('refactor: retire calc');

    const res = repo.run(LAND, ['verify', 'calc']);
    const ran = existsSync(log)
      ? readFileSync(log, 'utf8')
          .split('\n')
          .filter((line) => line !== '')
      : [];

    assert.equal(res.status, 0, `stdout:\n${res.stdout}\nstderr:\n${res.stderr}`);
    assert.match(res.stdout, /^Branch Landing ready on workflow\/retire-calc:$/m);
    assert.match(res.stdout, /^- Pre-existing holds: none$/m);
    assert.deepEqual([...new Set(ran)].sort(), [...paths].sort());
  } finally {
    repo.cleanup();
    rmSync(outside, { recursive: true, force: true });
  }
});
