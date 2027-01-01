// Locked unit suite for the cases of P17 S03 that prove only which suite results stop `verify` or count as holds, over
// an in-memory repository. A run of `retire-land.mjs` is `retireLand(args, port)`. The suite runs are read from the test
// files of the checked-out branch and answered in the TAP form that Node prints.
import assert from 'node:assert/strict';
import test from 'node:test';
import { memoryLanding } from '../support/landing-memory.mjs';

const retirement = await import('../../../../skills/retire-product/scripts/retire-land-command-core.mjs').catch(
  () => ({}),
);

// Moved from acceptance/p17-s03.test.mjs.
const glossaryText = () => `# Language

## Terms
- \`Finding\` - a reported break. Avoid: issue.

## Retired
`;

const sessionText = (problem = '- users need a tool.', status = 'final') => `# Context - 2026-11-20 11:24

- Status: ${status}
- Relationship: new
- Size: small

## Problem
${problem}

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

const specText = (slug, body = 'v1') => `# Behavior Spec - ${slug}

## Requirements

### R1 - ${slug} behavior
- Rules:
  - ${body}
`;

const planText = ({ slug, reconciled, testsLocked, next = 'done', oracle }) => `# Plan - ${slug}

## Phases

| Phase | Name | Status | Covers |
| --- | --- | --- | --- |
| P01 | init | completed | R1 |

## Current state

- Lane: standard
- Reconciled: \`${reconciled}\`
- Tests locked: \`${testsLocked}\`
- Next: ${next}
- Oracle: \`${oracle}\`
`;

const passingTest = (name) => `import { test } from 'node:test';
import assert from 'node:assert/strict';

test('${name}', () => {
  assert.equal(1, 1);
});
`;

const failingTest = (name, msg = 'failed') => `import { test } from 'node:test';
import assert from 'node:assert/strict';

test('${name}', () => {
  assert.fail('${msg}');
});
`;

function initBaseRepo({
  products = ['calc', 'target', 'sib'],
  problem = '- users need a tool.',
  status = 'final',
  failingSib = false,
} = {}) {
  const repo = memoryLanding('retire-product');
  repo.write('README.md', 'demo\n');
  repo.write('.workflow/language.md', glossaryText());
  repo.write('.workflow/sessions/context-2026-11-20-1124.md', sessionText(problem, status));
  for (const p of products) {
    repo.write(`.workflow/specs/${p}-spec.md`, specText(p));
    repo.write(
      `tests/${p}/${p}.test.mjs`,
      failingSib && p === 'sib' ? failingTest('pre-existing broken') : passingTest(`${p} ok`),
    );
  }
  const baseSha = repo.commit('chore: init specs and tests');
  const base7 = baseSha.slice(0, 7);
  for (const p of products) {
    repo.write(
      `.workflow/plans/${p}/plan.md`,
      planText({ slug: p, reconciled: base7, testsLocked: base7, oracle: `tests/${p}` }),
    );
  }
  repo.commit('docs: init plans');
  return { repo, base7 };
}

// `git switch -c`, `git rm` of the outgoing Product's files, the edits, and the retire commit.
function retireBranch(repo, slug, targets = [], editFn = null) {
  const branch = `workflow/retire-${slug}`;
  repo.branch(branch);
  repo.checkout(branch);
  repo.remove(`.workflow/specs/${slug}-spec.md`);
  repo.remove(`.workflow/plans/${slug}/plan.md`);
  repo.remove(`tests/${slug}/${slug}.test.mjs`);
  if (editFn) editFn(repo);
  const subject =
    targets.length === 0 ? `refactor: retire ${slug}` : `refactor: fold ${slug} into ${targets.join(', ')}`;
  repo.commit(subject);
  return branch;
}

// The root that the locations of the TAP text name.
const ROOT = '/repo';

// The TAP text that Node prints for these test files, each holding one passing or failing case.
function tapRun(repo, files) {
  const lines = ['TAP version 13'];
  let failed = 0;
  files.forEach((file, index) => {
    const source = repo.port.read(file);
    const [, title] = /^test\('([^']+)'/m.exec(source);
    const line = source.slice(0, source.indexOf("test('")).split('\n').length;
    const fails = source.includes('assert.fail(');
    if (fails) failed += 1;
    lines.push(`# Subtest: ${title}`, `${fails ? 'not ok' : 'ok'} ${index + 1} - ${title}`, '  ---');
    lines.push('  duration_ms: 1', "  type: 'test'");
    if (fails) {
      lines.push(`  location: '${ROOT}/${file}:${line}:1'`, "  failureType: 'testCodeFailure'", "  error: 'failed'");
    }
    lines.push('  ...');
  });
  lines.push(`1..${files.length}`, `# pass ${files.length - failed}`, `# fail ${failed}`, '');
  return { status: failed === 0 ? 0 : 1, stdout: lines.join('\n') };
}

// The test files of one Oracle path: the file itself, or those of the folder, of its `acceptance` folder, and of its
// `unit` folder.
function testFilesAt(repo, path) {
  if (path.endsWith('.test.mjs')) return repo.files().filter((file) => file === path);
  const folders = [path, `${path}/acceptance`, `${path}/unit`];
  return repo
    .files()
    .filter((file) => file.endsWith('.test.mjs') && folders.includes(file.slice(0, file.lastIndexOf('/'))));
}

// The Markdown files whose `tracked-doc` line names one of the slugs.
function tagged(repo, slugs) {
  return repo.files().filter((file) => {
    if (!file.endsWith('.md')) return false;
    const tag = /^<!-- tracked-doc: (.+) -->$/m.exec(repo.port.read(file));
    return tag !== null && tag[1].split(', ').some((slug) => slugs.includes(slug));
  });
}

// The commits of HEAD that main does not have, newest first.
function branchCommits(repo) {
  const onMain = new Set(repo.log('main').map((commit) => commit.hash));
  return repo.log('HEAD').filter((commit) => !onMain.has(commit.hash));
}

// The landing port plus the members that `retireLand` takes beside it.
const retirePort = (repo) => ({
  ...repo.port,
  workflowCheck: () => ({ ok: true, output: [] }),
  planSlugs: () => repo.files().flatMap((file) => /^\.workflow\/plans\/([^/]+)\/plan\.md$/.exec(file)?.slice(1) ?? []),
  testFilesAt: (path) => testFilesAt(repo, path),
  runHarness(command) {
    throw new Error(`no Plan here names a harness command: ${command}`);
  },
  runTests: (files) => [tapRun(repo, files)],
  repoPath: (location) => location.replace(`${ROOT}/`, ''),
  switchTo: (branch) => repo.checkout(branch),
  tagged: (slugs) => tagged(repo, slugs),
  subjects: () =>
    branchCommits(repo)
      .map((commit) => commit.message)
      .reverse(),
  mergeBase() {
    const onHead = new Set(repo.log('HEAD').map((commit) => commit.hash));
    return repo.log('main').find((commit) => onHead.has(commit.hash)).hash;
  },
  addedPaths(base) {
    const before = new Set(repo.files(base));
    return repo.files('HEAD').filter((file) => !before.has(file));
  },
});

function run(repo, args) {
  const res = retirement.retireLand(args, retirePort(repo));
  return { status: res.code, stdout: res.stdout, stderr: res.stderr };
}

test('[R143-04] verify stops with target-not-green when target suite fails or target spec is unreconciled', () => {
  const failSuite = initBaseRepo({ products: ['calc', 'target'] });
  retireBranch(failSuite.repo, 'calc', ['target'], (r) => {
    r.write('tests/target/target.test.mjs', failingTest('target broken check'));
  });
  const failMainBefore = failSuite.repo.hash('main');
  const failed = run(failSuite.repo, ['verify', 'calc', 'into', 'target']);
  assert.equal(
    failed.status,
    3,
    `expected exit 3, got ${failed.status}:\nstdout:\n${failed.stdout}\nstderr:\n${failed.stderr}`,
  );
  assert.match(failed.stdout, /target-not-green/);
  assert.match(failed.stdout, /target broken check/);
  assert.equal(failSuite.repo.branchName(), 'workflow/retire-calc');
  assert.equal(failSuite.repo.hash('main'), failMainBefore);

  const unreconciled = initBaseRepo({ products: ['calc', 'target'] });
  retireBranch(unreconciled.repo, 'calc', ['target'], (r) => {
    r.write('.workflow/specs/target-spec.md', specText('target', 'v2 unreconciled'));
  });
  const mainBefore = unreconciled.repo.hash('main');
  const res = run(unreconciled.repo, ['verify', 'calc', 'into', 'target']);
  assert.equal(res.status, 3, `expected exit 3, got ${res.status}:\nstdout:\n${res.stdout}\nstderr:\n${res.stderr}`);
  assert.match(res.stdout, /target-not-green/);
  assert.equal(unreconciled.repo.branchName(), 'workflow/retire-calc');
  assert.equal(unreconciled.repo.hash('main'), mainBefore);
});

test('[R143-05] verify exits 0 and lists pre-existing sibling failure under Pre-existing holds', () => {
  const { repo } = initBaseRepo({ products: ['calc', 'target', 'sib'], failingSib: true });
  retireBranch(repo, 'calc', ['target']);
  const mainBefore = repo.hash('main');
  const res = run(repo, ['verify', 'calc', 'into', 'target']);
  assert.equal(res.status, 0, `expected exit 0, got ${res.status}:\nstdout:\n${res.stdout}\nstderr:\n${res.stderr}`);
  assert.match(res.stdout, /Pre-existing holds:.*tests\/sib\/sib\.test\.mjs > pre-existing broken/);
  assert.equal(repo.branchName(), 'workflow/retire-calc');
  assert.equal(repo.hash('main'), mainBefore);
});

test('[R143-06] verify stops with new-sibling-failure when sibling passes at main and fails at HEAD', () => {
  const { repo } = initBaseRepo({ products: ['calc', 'target', 'sib'], failingSib: false });
  retireBranch(repo, 'calc', ['target'], (r) => {
    r.write('tests/sib/sib.test.mjs', failingTest('newly broken sibling test'));
  });
  const mainBefore = repo.hash('main');
  const res = run(repo, ['verify', 'calc', 'into', 'target']);
  assert.equal(res.status, 3, `expected exit 3, got ${res.status}:\nstdout:\n${res.stdout}\nstderr:\n${res.stderr}`);
  assert.match(res.stdout, /new-sibling-failure/);
  assert.match(res.stdout, /newly broken sibling test/);
  assert.doesNotMatch(res.stdout, /Branch Landing/);
  assert.equal(repo.branchName(), 'workflow/retire-calc');
  assert.equal(repo.hash('main'), mainBefore);
});
