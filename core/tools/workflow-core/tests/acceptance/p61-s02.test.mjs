// P61 S02: `queue.mjs` gives the same output with fewer Git starts.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { QUEUE_FILE, SCRIPT, linesOf, queueRepo, queueText } from '../support/queue-repo.mjs';

const EXPORT = { name: 'export', products: ['calc'], focus: 'faster export' };
const CHANGE = JSON.stringify([{ op: 'add-feature', name: 'dark-mode', products: ['calc'], focus: 'dark theme' }]);
const UNCOMMITTED = 'queue: queue-uncommitted: commit or restore .workflow/feature-queue.json first.';
const BRANCH = 'workflow/calc-p02';

// Records each Git command that the script starts, with its standard input, which Git's own trace does not hold.
const SPY = [
  "import childProcess from 'node:child_process';",
  "import { appendFileSync } from 'node:fs';",
  "import { syncBuiltinESMExports } from 'node:module';",
  "for (const name of ['spawnSync', 'execFileSync']) {",
  '  const real = childProcess[name];',
  '  childProcess[name] = function spy(file, args, options) {',
  "    if (file === 'git') {",
  "      const input = options?.input === undefined ? '' : String(options.input);",
  '      appendFileSync(process.env.SPY_LOG, `${JSON.stringify({ args, input })}\\n`);',
  '    }',
  '    return real.apply(this, arguments);',
  '  };',
  '}',
  'syncBuiltinESMExports();',
  '',
].join('\n');

function baseEnv() {
  const env = { ...process.env };
  delete env.WORKFLOW_HOME;
  delete env.NODE_OPTIONS;
  delete env.NODE_TEST_CONTEXT;
  // Inherited from a parent Git process, it would make every traced command look like a child.
  delete env.GIT_TRACE2_PARENT_SID;
  return env;
}

function exec(dir, sub, { input = CHANGE, env = baseEnv() } = {}) {
  const res = spawnSync(process.execPath, [SCRIPT, sub], { cwd: dir, encoding: 'utf8', input, env });
  return { status: res.status, stdout: res.stdout, stderr: res.stderr };
}

const jsonLines = (path) =>
  existsSync(path)
    ? readFileSync(path, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line))
    : [];

// A Git command as { name, args }: its command word and what follows it.
function command(argv) {
  let i = 0;
  while (argv[i]?.startsWith('-')) i += argv[i] === '-c' || argv[i] === '-C' ? 2 : 1;
  return { name: argv[i], args: argv.slice(i + 1) };
}

// Runs the script and returns its result with `started`, the Git commands that it started itself (a `/` in the
// session ID marks a process that Git started on its own), and `inputs`, the same commands with their standard input.
function traced(dir, sub, options = {}) {
  const outside = mkdtempSync(join(tmpdir(), 'p61-s02-trace-'));
  try {
    const trace = join(outside, 'trace2.jsonl');
    const spy = join(outside, 'spy.mjs');
    const spyLog = join(outside, 'spy.log');
    writeFileSync(spy, SPY);
    const env = {
      ...baseEnv(),
      GIT_TRACE2_EVENT: trace,
      SPY_LOG: spyLog,
      NODE_OPTIONS: `--import=${pathToFileURL(spy).href}`,
    };
    const res = exec(dir, sub, { ...options, env });
    const started = jsonLines(trace)
      .filter((event) => event.event === 'start' && !event.sid.includes('/'))
      .map((event) => command(event.argv.slice(1)));
    const inputs = jsonLines(spyLog).map((entry) => ({ ...command(entry.args), input: entry.input }));
    return { ...res, started, inputs };
  } finally {
    rmSync(outside, { recursive: true, force: true });
  }
}

const shown = (commands) => commands.map((c) => `git ${c.name} ${c.args.join(' ')}`).join('\n');
const all = (res) => `status ${res.status}\n${res.stdout}\n${res.stderr}`;

// The bytes of the queue file and of the index, and HEAD.
const snap = (repo) => ({
  file: readFileSync(join(repo.dir, QUEUE_FILE), 'utf8'),
  index: readFileSync(join(repo.dir, '.git', 'index')).toString('hex'),
  head: repo.git('rev-parse', 'HEAD'),
});

// A repository on `main` whose committed Feature Queue holds the Feature `export`.
function committedQueue() {
  const repo = queueRepo();
  repo.queue({ features: [EXPORT] });
  repo.commit('chore: queue');
  return repo;
}

test('[R226-01] apply checks the repository and main once and asks for the branch once', () => {
  const repo = committedQueue();
  try {
    const res = traced(repo.dir, 'apply');

    assert.equal(res.status, 0, all(res));
    assert.equal(res.stderr, '', all(res));
    const [first, ...rest] = linesOf(res.stdout);
    assert.equal(first, `Committed ${repo.git('rev-parse', '--short', 'HEAD')} on main.`, all(res));
    assert.deepEqual(rest, repo.status({ env: baseEnv() }), all(res));
    assert.ok(
      rest.some((line) => line.includes('dark-mode')),
      all(res),
    );
    const checks = res.started.filter(
      (c) => c.args.includes('--is-inside-work-tree') || (c.name === 'show-ref' && c.args.includes('refs/heads/main')),
    );
    assert.equal(checks.length, 1, shown(checks));
    const branchAsks = res.started.filter((c) => c.name === 'symbolic-ref');
    assert.equal(branchAsks.length, 1, shown(res.started));
  } finally {
    repo.cleanup();
  }
});

test('[R226-02] status reads 12 Sessions of an open branch with at most 2 Git starts and no git show', () => {
  const repo = committedQueue();
  try {
    repo.git('checkout', '-q', '-b', BRANCH);
    const sessions = Array.from({ length: 12 }, (_, i) => `context-2026-12-21-09${String(i).padStart(2, '0')}.md`);
    sessions.forEach((file, i) => repo.session(file, { status: i === 11 ? 'draft' : 'final' }));
    repo.commit('docs: sessions');
    repo.spec('calc', sessions.slice(0, 11));
    repo.commit('docs(calc): spec');
    repo.plan('calc', {
      next: 'P02 S01',
      rows: [
        ['P01', 'completed'],
        ['P02', 'in progress'],
      ],
    });
    repo.phase('calc', 'P02', [['S01', 'build']]);
    repo.commit('docs(calc): plan');
    repo.git('checkout', '-q', 'main');

    const res = traced(repo.dir, 'status', { input: '' });

    assert.equal(res.status, 0, all(res));
    const lines = linesOf(res.stdout);
    assert.equal(lines[0], `Feature Queue: ${BRANCH}`, all(res));
    assert.ok(lines.includes('- calc: draft session (Next: P02 S01)'), all(res));

    const shows = res.started.filter((c) => c.name === 'show' && c.args.join(' ').includes('.workflow/sessions/'));
    assert.equal(shows.length, 0, shown(shows));

    // Every start is seen with its standard input, so no read of the folder can hide in a batch call.
    assert.deepEqual(
      res.inputs.map((c) => c.name),
      res.started.map((c) => c.name),
      shown(res.started),
    );
    const atBranch = new RegExp(`^(refs/heads/)?${BRANCH}:\\.workflow/sessions`, 'm');
    const reads = res.inputs.filter(
      (c) =>
        atBranch.test(c.input) ||
        c.args.some((arg) => atBranch.test(arg)) ||
        (c.name === 'ls-tree' &&
          c.args.some((arg) => arg === BRANCH || arg === `refs/heads/${BRANCH}`) &&
          c.args.some((arg) => /^\.workflow(\/sessions)?\/?$/.test(arg))),
    );
    assert.ok(reads.length >= 1 && reads.length <= 2, `${reads.length} reads:\n${shown(reads)}`);
  } finally {
    repo.cleanup();
  }
});

test('[R226-03] preview accepts a working Feature Queue that differs from HEAD only in CRLF line ends', () => {
  const repo = committedQueue();
  try {
    repo.write(QUEUE_FILE, queueText({ features: [EXPORT] }).replace(/\n/g, '\r\n'));

    const res = exec(repo.dir, 'preview');

    assert.equal(res.status, 0, all(res));
    assert.ok(!`${res.stdout}${res.stderr}`.includes('queue-uncommitted'), all(res));
    assert.equal(linesOf(res.stdout)[0], 'Preview: nothing is written.', all(res));
  } finally {
    repo.cleanup();
  }
});

test('[R226-04] apply stops on one changed letter and leaves HEAD, the index, and the file', () => {
  const repo = committedQueue();
  try {
    repo.queue({ features: [{ ...EXPORT, focus: 'faster exporu' }] });
    const before = snap(repo);

    const res = exec(repo.dir, 'apply');

    assert.equal(res.status, 3, all(res));
    assert.equal(res.stdout, '', all(res));
    assert.equal(res.stderr, `${UNCOMMITTED}\n`, all(res));
    assert.deepEqual(snap(repo), before);
  } finally {
    repo.cleanup();
  }
});

test('[R226-05] status with only the branch trunk exits 3 missing-main', () => {
  const repo = committedQueue();
  try {
    repo.git('branch', '-m', 'main', 'trunk');

    const res = exec(repo.dir, 'status', { input: '' });

    assert.equal(res.status, 3, all(res));
    assert.equal(res.stdout, '', all(res));
    assert.equal(res.stderr, "queue: missing-main: /queue requires a local 'main' branch.\n", all(res));
  } finally {
    repo.cleanup();
  }
});

test('[R226-06] status in a folder that is no repository exits 3 not-a-git-repository', () => {
  const dir = mkdtempSync(join(tmpdir(), 'p61-s02-plain-'));
  try {
    mkdirSync(join(dir, '.workflow'));
    const env = { ...baseEnv(), GIT_CEILING_DIRECTORIES: dirname(dir) };

    const res = exec(dir, 'status', { input: '', env });

    assert.equal(res.status, 3, all(res));
    assert.equal(res.stdout, '', all(res));
    assert.equal(res.stderr, 'queue: not-a-git-repository\n', all(res));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('[R226-07] status with a main that names a missing commit exits 1 git-failed', () => {
  const repo = committedQueue();
  try {
    repo.git('checkout', '-q', '-b', 'side');
    writeFileSync(join(repo.dir, '.git', 'refs', 'heads', 'main'), `${'0123456789'.repeat(4)}\n`);

    const res = exec(repo.dir, 'status', { input: '' });

    assert.equal(res.status, 1, all(res));
    assert.equal(res.stdout, '', all(res));
    assert.ok(
      linesOf(res.stderr).some((line) => line.startsWith('queue: git-failed: ')),
      all(res),
    );
  } finally {
    repo.cleanup();
  }
});

test('[R226-08] preview checks a clean Feature Queue for changes with ls-files and ls-tree alone', () => {
  const repo = committedQueue();
  try {
    const res = traced(repo.dir, 'preview');

    assert.equal(res.status, 0, all(res));
    const blobReads = res.started.filter((c) => c.name === 'cat-file' && c.args.includes('blob'));
    assert.equal(blobReads.length, 0, shown(blobReads));
    const compare = ['ls-files', 'ls-tree', 'hash-object', 'diff', 'diff-index', 'diff-files', 'status'];
    const check = res.started.filter(
      (c) => c.name === 'status' || (compare.includes(c.name) && c.args.includes(QUEUE_FILE)),
    );
    assert.deepEqual(check.map((c) => c.name).sort(), ['ls-files', 'ls-tree'], shown(check));
    assert.ok(check.find((c) => c.name === 'ls-files').args.includes('-s'), shown(check));
  } finally {
    repo.cleanup();
  }
});

// Writes the tree of `files` ({ path: blob ID }) with `git mktree -z`, so a name that no file can have is possible.
function writeTree(git, files) {
  const entries = [];
  const folders = {};
  for (const [path, id] of Object.entries(files)) {
    const slash = path.indexOf('/');
    if (slash === -1) entries.push(`100644 blob ${id}\t${path}`);
    else (folders[path.slice(0, slash)] ??= {})[path.slice(slash + 1)] = id;
  }
  for (const [name, inner] of Object.entries(folders)) entries.push(`040000 tree ${writeTree(git, inner)}\t${name}`);
  return git(['mktree', '-z'], entries.map((entry) => `${entry}\0`).join(''));
}

test('[R226-09] status names both parked Incubations of an open branch when one name holds a line feed', () => {
  const repo = committedQueue();
  try {
    const git = (args, input) => {
      const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8', input });
      assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
      return res.stdout.trim();
    };
    const blob = (text) => git(['hash-object', '-w', '--stdin'], text);
    const files = {};
    for (const entry of git(['ls-tree', '-r', '-z', 'main']).split('\0').filter(Boolean)) {
      const [, id, path] = /^\d+ blob (\w+)\t(.*)$/s.exec(entry);
      files[path] = id;
    }
    files['.workflow/specs/calc-spec.md'] = blob('# calc spec\n');
    files['.workflow/incubations/a.md'] = blob('# Incubation - a\n\nStatus: incubating\n');
    files['.workflow/incubations/b\nc.md'] = blob('# Incubation - b\n\nStatus: incubating\n');
    const commit = git(['commit-tree', writeTree(git, files), '-p', 'main', '-m', 'docs: incubations']);
    git(['update-ref', `refs/heads/${BRANCH}`, commit]);

    const res = exec(repo.dir, 'status', { input: '' });

    assert.equal(res.status, 0, all(res));
    assert.ok(res.stdout.startsWith(`Feature Queue: ${BRANCH}\n`), all(res));
    assert.ok(res.stdout.includes('\nParked Incubations: a, b\nc\n'), all(res));
  } finally {
    repo.cleanup();
  }
});

test('[R226-10] preview on a SHA-256 repository accepts the same bytes and stops on one changed letter', () => {
  const dir = mkdtempSync(join(tmpdir(), 'p61-s02-sha256-'));
  try {
    const git = (...args) => {
      const res = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], {
        cwd: dir,
        encoding: 'utf8',
      });
      assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
      return res.stdout.trim();
    };
    git('init', '-q', '--object-format=sha256', '-b', 'main');
    git('config', 'core.autocrlf', 'false');
    mkdirSync(join(dir, '.workflow'));
    writeFileSync(join(dir, '.workflow', 'language.md'), '# Language\n');
    writeFileSync(join(dir, QUEUE_FILE), queueText({ features: [EXPORT] }));
    git('add', '-A');
    git('commit', '-q', '-m', 'docs: start');
    assert.equal(git('rev-parse', 'HEAD').length, 64);

    const same = exec(dir, 'preview');

    assert.equal(same.status, 0, all(same));
    assert.ok(!`${same.stdout}${same.stderr}`.includes('queue-uncommitted'), all(same));

    writeFileSync(join(dir, QUEUE_FILE), queueText({ features: [{ ...EXPORT, focus: 'faster exporu' }] }));
    const changed = exec(dir, 'preview');

    assert.equal(changed.status, 3, all(changed));
    assert.equal(changed.stdout, '', all(changed));
    assert.equal(changed.stderr, `${UNCOMMITTED}\n`, all(changed));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

const DRAFT = 'context-2026-12-21-0901.md';
const FINAL = 'context-2026-12-21-0900.md';

// Commits BRANCH on top of main with a `calc` spec that names no Session, a final and a draft Session of `calc`, and one
// more file: `file` writes it under a plain name, `from`, and the commit holds it as `to`, a name with a line feed.
function lineFeedBranch(repo, { file, from, to }) {
  const git = (args, input) => {
    const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8', input });
    assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
    return res.stdout.trim();
  };
  repo.git('checkout', '-q', '-b', 'plain');
  repo.session(FINAL, { status: 'final', tags: ['calc'] });
  repo.session(DRAFT, { status: 'draft', tags: ['calc'] });
  repo.spec('calc', []);
  file();
  repo.commit('docs(calc): sessions');
  const files = {};
  for (const entry of git(['ls-tree', '-r', '-z', 'plain']).split('\0').filter(Boolean)) {
    const [, id, path] = /^\d+ blob (\w+)\t(.*)$/s.exec(entry);
    files[path === from ? to : path] = id;
  }
  assert.ok(to in files, `${from} is not in the branch`);
  const commit = git(['commit-tree', writeTree(git, files), '-p', 'main', '-m', 'docs(calc): sessions']);
  repo.git('checkout', '-q', 'main');
  repo.git('branch', '-q', '-D', 'plain');
  git(['update-ref', `refs/heads/${BRANCH}`, commit]);
}

// A third final Session of `calc`, held under a name with a line feed.
const lineFeedSession = (repo) => ({
  file: () => repo.session('context-2026-12-21-0859.md', { tags: ['calc'] }),
  from: '.workflow/sessions/context-2026-12-21-0859.md',
  to: '.workflow/sessions/context-1\nb.md',
});

// The status run exits 0, reads the open branch, and finds the draft Session of `calc`.
function assertDraftSession(res) {
  assert.equal(res.status, 0, all(res));
  const lines = linesOf(res.stdout);
  assert.equal(lines[0], `Feature Queue: ${BRANCH}`, all(res));
  assert.ok(lines.includes('- calc: draft session'), all(res));
}

test('[R226-25] status finds the draft Session of an open branch when a Session name holds a line feed', () => {
  const repo = committedQueue();
  try {
    lineFeedBranch(repo, lineFeedSession(repo));

    const res = exec(repo.dir, 'status', { input: '' });

    assertDraftSession(res);
  } finally {
    repo.cleanup();
  }
});

test('[R226-26] status finds the draft Session of an open branch when a Plan folder name holds a line feed', () => {
  const repo = committedQueue();
  try {
    lineFeedBranch(repo, {
      file: () => repo.plan('a', { next: 'done', reconciled: null }),
      from: '.workflow/plans/a/plan.md',
      to: '.workflow/plans/a\nb/plan.md',
    });

    const res = exec(repo.dir, 'status', { input: '' });

    assertDraftSession(res);
  } finally {
    repo.cleanup();
  }
});

test('[R226-27] an active Relief keeps its draft Session when a Session name holds a line feed', () => {
  const repo = queueRepo();
  try {
    repo.queue({ relief: { name: 'fix', product: 'calc', route: 'change', focus: 'stop the failure', phases: 1 } });
    repo.commit('chore: queue');
    // The batch read gives no text to the file that Git lists after the line-feed name, so the Session 0858 takes that
    // place and the final Session that the case asserts on does not.
    const session = lineFeedSession(repo);
    lineFeedBranch(repo, {
      ...session,
      file: () => {
        session.file();
        repo.session('context-2026-12-21-0858.md', { tags: ['calc'] });
      },
    });

    const res = exec(repo.dir, 'status', { input: '' });
    const relief = spawnSync(process.execPath, [join(dirname(SCRIPT), 'relief.mjs'), 'calc'], {
      cwd: repo.dir,
      encoding: 'utf8',
      env: baseEnv(),
    });

    assertDraftSession(res);
    assert.equal(relief.status, 0, all(relief));
    const { name, sessions } = JSON.parse(relief.stdout);
    assert.equal(name, 'fix', all(relief));
    assert.ok(sessions.includes(`.workflow/sessions/${FINAL}`), all(relief));
    assert.ok(!sessions.includes(`.workflow/sessions/${DRAFT}`), all(relief));
  } finally {
    repo.cleanup();
  }
});
