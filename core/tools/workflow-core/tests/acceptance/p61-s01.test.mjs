import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { gateRepo } from '../../support/gate-repo.mjs';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const HARNESS = pathToFileURL(join(repoRoot, 'core/tools/workflow-core/support/harness.mjs')).href;
const GATE_REPO = pathToFileURL(join(repoRoot, 'core/tools/workflow-core/support/gate-repo.mjs')).href;
const BRANCH = 'workflow/calc-p04';
const SUBJECTS = ['docs(calc): start P04', 'docs: start main'];

const scratch = () => mkdtempSync(join(tmpdir(), 'p61-s01-'));
const remove = (dir) => rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
const cleanAll = (repos) => repos.forEach((repo) => repo.cleanup());

const gitTry = (dir, ...args) => spawnSync('git', args, { cwd: dir, encoding: 'utf8' });

const git = (dir, ...args) => {
  const res = gitTry(dir, ...args);
  if (res.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout.trim();
};

const outputLines = (text) => text.split('\n').filter((line) => line !== '');

// The arguments of each Git command that a Git trace file records as started by the measured process.
// A `/` in the session ID marks a process that Git started on its own.
const startsIn = (trace) =>
  (existsSync(trace) ? outputLines(readFileSync(trace, 'utf8')) : [])
    .map((line) => JSON.parse(line))
    .filter((event) => event.event === 'start' && !event.sid.includes('/'))
    .map((event) => event.argv.slice(1).join(' '));

// Runs `action` in this process with Git's event trace on. Returns its value and the Git starts it made.
function measured(action) {
  const temp = scratch();
  const names = ['GIT_TRACE2_EVENT', 'GIT_TRACE2_PARENT_SID'];
  const before = names.map((name) => [name, process.env[name]]);
  try {
    const trace = join(temp, 'trace2.jsonl');
    process.env.GIT_TRACE2_EVENT = trace;
    delete process.env.GIT_TRACE2_PARENT_SID;
    const value = action();
    return { value, starts: startsIn(trace) };
  } finally {
    for (const [name, old] of before) {
      if (old === undefined) delete process.env[name];
      else process.env[name] = old;
    }
    remove(temp);
  }
}

// Runs `source` as a module in a new process whose temporary folder is `<work>/temp`, empty at the start.
function child(work, name, source, extraEnv = {}) {
  const temp = join(work, 'temp');
  mkdirSync(temp, { recursive: true });
  const script = join(work, `${name}.mjs`);
  writeFileSync(script, source);
  const env = { ...process.env, TEMP: temp, TMP: temp, TMPDIR: temp, ...extraEnv };
  delete env.NODE_TEST_CONTEXT;
  delete env.NODE_OPTIONS;
  delete env.NODE_COMPILE_CACHE;
  delete env.GIT_TRACE2_PARENT_SID;
  delete env.GIT_CONFIG_COUNT;
  const res = spawnSync(process.execPath, [script], { cwd: work, encoding: 'utf8', env });
  return { status: res.status, stderr: res.stderr, temp };
}

// Every file of a repository outside `.git`, as [path, text], sorted.
function tree(dir, rel = '') {
  return readdirSync(join(dir, rel), { withFileTypes: true })
    .filter((entry) => rel !== '' || entry.name !== '.git')
    .flatMap((entry) => {
      const path = rel === '' ? entry.name : `${rel}/${entry.name}`;
      return entry.isDirectory() ? tree(dir, path) : [[path, readFileSync(join(dir, path), 'utf8')]];
    })
    .sort(([a], [b]) => (a < b ? -1 : 1));
}

const snapshot = (dir) => ({
  head: git(dir, 'rev-parse', 'HEAD'),
  branch: git(dir, 'symbolic-ref', 'HEAD'),
  refs: git(dir, 'for-each-ref', '--format=%(refname) %(objectname)'),
  files: tree(dir),
});

const subjects = (dir) => outputLines(git(dir, 'log', '--format=%s'));

test('[R225-01] a second tempRepo() call makes no Git start and returns an empty repository on main', () => {
  const repos = [tempRepo()];
  try {
    const { value: repo, starts } = measured(() => tempRepo());
    repos.push(repo);

    assert.deepEqual(starts, []);
    assert.equal(git(repo.dir, 'symbolic-ref', 'HEAD'), 'refs/heads/main');
    assert.notEqual(gitTry(repo.dir, 'rev-parse', '--verify', '-q', 'HEAD').status, 0, 'no commit');
    assert.equal(git(repo.dir, 'for-each-ref'), '');
    assert.deepEqual(readdirSync(repo.dir), ['.git']);
    const own = (key) => gitTry(repo.dir, 'config', '--local', '--get', key).stdout.trim();
    assert.equal(own('core.autocrlf'), 'false');
    assert.equal(own('user.name'), 't');
    assert.equal(own('user.email'), 't@t');
  } finally {
    cleanAll(repos);
  }
});

test('[R225-02] importing both helpers makes no Git start and no temporary folder', () => {
  const work = scratch();
  try {
    const trace = join(work, 'trace2.jsonl');
    const done = join(work, 'done');
    const res = child(
      work,
      'import-only',
      [
        `await import(${JSON.stringify(HARNESS)});`,
        `await import(${JSON.stringify(GATE_REPO)});`,
        "const { writeFileSync } = await import('node:fs');",
        `writeFileSync(${JSON.stringify(done)}, 'imported');`,
      ].join('\n'),
      { GIT_TRACE2_EVENT: trace },
    );

    assert.equal(res.status, 0, res.stderr);
    assert.ok(existsSync(done), 'both imports ran');
    assert.deepEqual(startsIn(trace), []);
    assert.deepEqual(readdirSync(res.temp), []);
  } finally {
    remove(work);
  }
});

test('[R225-03] a gate-suites run in one default gate repository leaves the run log of another empty', () => {
  const repos = [];
  try {
    const a = gateRepo();
    repos.push(a);
    const b = gateRepo();
    repos.push(b);

    const res = a.run('run', 'calc', 'P04');

    assert.equal(res.status, 0, `${res.stdout}\n${res.stderr}`);
    const ran = a.ran();
    assert.ok(ran.includes('tests/calc/sum.test.mjs'), `A ran: ${ran.join(', ')}`);
    assert.deepEqual(b.ran(), []);
  } finally {
    cleanAll(repos);
  }
});

test('[R225-04] a commit and cleanup() in one gate repository change neither another copy nor the next one', async () => {
  const repos = [];
  try {
    const a = gateRepo();
    repos.push(a);
    const b = gateRepo();
    repos.push(b);
    const made = snapshot(a.dir);

    a.write('.workflow/plans/calc/plan.md', '# changed\n');
    a.commit('docs(calc): change the plan');
    a.cleanup();

    assert.equal(existsSync(a.dir), false);
    assert.deepEqual(subjects(b.dir), SUBJECTS);
    assert.equal(git(b.dir, 'symbolic-ref', '--short', 'HEAD'), BRANCH);
    assert.equal(git(b.dir, 'status', '--porcelain'), '');

    // A new second, so that a repository that is built again cannot repeat the commit IDs of A by chance.
    await sleep(1100);
    const c = gateRepo();
    repos.push(c);
    assert.deepEqual(snapshot(c.dir), made);
  } finally {
    cleanAll(repos);
  }
});

test('[R225-05] commit() after git pack-refs --all returns the ID that git rev-parse HEAD gives', () => {
  const repo = tempRepo();
  try {
    repo.write('a.txt', 'a\n');
    repo.commit('base');
    git(repo.dir, 'pack-refs', '--all');
    assert.equal(existsSync(join(repo.dir, '.git', 'refs', 'heads', 'main')), false, 'main is packed');

    const sha = repo.commit('feat: x');

    assert.equal(sha, git(repo.dir, 'rev-parse', 'HEAD'));
  } finally {
    repo.cleanup();
  }
});

test('[R225-06] commit() on a detached HEAD returns its ID after 2 Git starts', () => {
  const repo = tempRepo();
  try {
    repo.write('a.txt', 'a\n');
    repo.commit('base');
    git(repo.dir, 'checkout', '-q', '--detach');
    repo.write('a.txt', 'b\n');

    const { value: sha, starts } = measured(() => repo.commit('feat: x'));

    assert.equal(sha, git(repo.dir, 'rev-parse', 'HEAD'));
    assert.equal(git(repo.dir, 'log', '-1', '--format=%s'), 'feat: x');
    assert.equal(starts.length, 2, starts.join('\n'));
  } finally {
    repo.cleanup();
  }
});

test('[R225-07] commit() throws the git commit error and leaves HEAD when the pre-commit hook exits 1', () => {
  const repo = tempRepo();
  try {
    repo.write('a.txt', 'a\n');
    repo.commit('base');
    const head = git(repo.dir, 'rev-parse', 'HEAD');
    const hook = join(repo.dir, '.git', 'hooks', 'pre-commit');
    mkdirSync(join(repo.dir, '.git', 'hooks'), { recursive: true });
    writeFileSync(hook, '#!/bin/sh\nexit 1\n');
    chmodSync(hook, 0o755);
    // A global core.hooksPath of the machine must not replace the hook of this repository.
    git(repo.dir, 'config', 'core.hooksPath', '.git/hooks');
    repo.write('a.txt', 'b\n');

    assert.throws(
      () => repo.commit('feat: x'),
      (error) => error.message.startsWith('git -c user.name=t -c user.email=t@t commit'),
    );
    assert.equal(git(repo.dir, 'rev-parse', 'HEAD'), head);
  } finally {
    repo.cleanup();
  }
});

test('[R225-08] no template folder stays after a failed test, an uncaught error, or process.exit(3)', () => {
  const work = scratch();
  try {
    const made = join(work, 'made.txt');
    const setup = [
      "import { appendFileSync } from 'node:fs';",
      "import { test } from 'node:test';",
      `import { gateRepo } from ${JSON.stringify(GATE_REPO)};`,
      `import { tempRepo } from ${JSON.stringify(HARNESS)};`,
      `const make = () => appendFileSync(${JSON.stringify(made)}, \`\${tempRepo().dir}\\n\${gateRepo().dir}\\n\`);`,
    ];
    const endings = [
      ['failing-test', "test('fails', () => { make(); throw new Error('broken'); });", 1],
      ['uncaught-error', "make(); setImmediate(() => { throw new Error('uncaught'); });", 1],
      ['process-exit', 'make(); process.exit(3);', 3],
    ];

    let temp;
    for (const [name, ending, status] of endings) {
      const res = child(work, name, [...setup, ending, ''].join('\n'));
      assert.equal(res.status, status, `${name}: ${res.stderr}`);
      temp = res.temp;
    }

    const repos = outputLines(readFileSync(made, 'utf8')).map((dir) => basename(dir));
    assert.equal(repos.length, 2 * endings.length, 'each process made both repositories');
    const allowed = new Set(repos.flatMap((name) => [name, `${name}.runs.log`]));
    assert.deepEqual(
      readdirSync(temp).filter((entry) => !allowed.has(entry)),
      [],
    );
  } finally {
    remove(work);
  }
});

test('[R225-09] gateRepo() with other products makes its own commits, and all-undefined options make no Git start', () => {
  const repos = [];
  try {
    repos.push(gateRepo());

    const stock = gateRepo({ products: { stock: 'tests/stock' } });
    repos.push(stock);

    assert.ok(existsSync(join(stock.dir, '.workflow/plans/stock/plan.md')), 'stock Plan');
    assert.equal(existsSync(join(stock.dir, '.workflow/plans/ledger/plan.md')), false);
    assert.deepEqual(subjects(stock.dir), SUBJECTS);
    assert.match(git(stock.dir, 'show', 'main:.workflow/plans/stock/plan.md'), /tests\/stock/);
    assert.equal(git(stock.dir, 'symbolic-ref', '--short', 'HEAD'), BRANCH);
    assert.equal(git(stock.dir, 'status', '--porcelain'), '');

    const { value: same, starts } = measured(() =>
      gateRepo({ products: undefined, suite: undefined, known: undefined, trace: undefined }),
    );
    repos.push(same);
    assert.deepEqual(starts, []);
  } finally {
    cleanAll(repos);
  }
});

test('[R225-10] results() of a default gate repository makes no Git start and gives the path that Git names', () => {
  const repo = gateRepo();
  try {
    const { value: path, starts } = measured(() => repo.results());

    assert.deepEqual(starts, []);
    assert.equal(path, resolve(repo.dir, git(repo.dir, 'rev-parse', '--git-path', 'workflow-core/gate/calc-P04')));
  } finally {
    repo.cleanup();
  }
});

test('[R225-11] results() and commit() work when .git is a file, and commit() makes 3 Git starts', () => {
  const outside = scratch();
  const repo = gateRepo();
  try {
    git(repo.dir, 'init', `--separate-git-dir=${join(outside, 'gitdir')}`);
    assert.ok(statSync(join(repo.dir, '.git')).isFile(), '.git is a file');

    const path = repo.results();
    const { value: sha, starts } = measured(() => repo.commit('feat: x'));

    assert.equal(path, resolve(repo.dir, git(repo.dir, 'rev-parse', '--git-path', 'workflow-core/gate/calc-P04')));
    assert.equal(sha, git(repo.dir, 'rev-parse', 'HEAD'));
    assert.equal(starts.length, 3, starts.join('\n'));
  } finally {
    repo.cleanup();
    remove(outside);
  }
});

test('[R225-12] tempRepo() throws the git init error and builds again on the next call', () => {
  const work = scratch();
  try {
    const out = join(work, 'out.json');
    const res = child(
      work,
      'broken-git',
      [
        "import { writeFileSync } from 'node:fs';",
        `import { tempRepo } from ${JSON.stringify(HARNESS)};`,
        "process.env.GIT_CONFIG_COUNT = 'x';",
        'let message = null;',
        'try { tempRepo(); } catch (error) { message = error.message; }',
        'delete process.env.GIT_CONFIG_COUNT;',
        `writeFileSync(${JSON.stringify(out)}, JSON.stringify({ message, dir: tempRepo().dir }));`,
        '',
      ].join('\n'),
    );

    assert.equal(res.status, 0, res.stderr);
    const { message, dir } = JSON.parse(readFileSync(out, 'utf8'));
    assert.ok(message?.startsWith('git init -b main failed: '), `first call: ${message}`);
    assert.equal(git(dir, 'symbolic-ref', 'HEAD'), 'refs/heads/main');
  } finally {
    remove(work);
  }
});

test('[R225-13] commit() keeps t <t@t> as author and committer after the config user changed', () => {
  const repo = tempRepo();
  try {
    git(repo.dir, 'config', 'user.name', 'other');
    repo.write('a.txt', 'a\n');

    repo.commit('feat: x');

    assert.equal(git(repo.dir, 'log', '-1', '--format=%an <%ae>, %cn <%ce>'), 't <t@t>, t <t@t>');
  } finally {
    repo.cleanup();
  }
});

test('[Q-no-repeated-setup-in-tests] later tempRepo() and gateRepo() calls make no Git start, commit() 2, results() 0', () => {
  const repos = [];
  try {
    repos.push(tempRepo(), gateRepo());

    const later = measured(() => {
      for (let i = 0; i < 3; i += 1) repos.push(tempRepo(), gateRepo());
    });
    const gate = repos.at(-1);
    gate.write('a.txt', 'a\n');
    const commit = measured(() => gate.commit('feat: x'));
    const results = measured(() => gate.results());

    assert.deepEqual(later.starts, []);
    assert.equal(commit.starts.length, 2, commit.starts.join('\n'));
    assert.deepEqual(results.starts, []);
  } finally {
    cleanAll(repos);
  }
});
