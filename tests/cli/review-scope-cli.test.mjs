import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { linkSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_URL = new URL('../../.github/skills/pull-work/scripts/review-scope.mjs', import.meta.url).href;
const SCRIPT_PATH = fileURLToPath(SCRIPT_URL);
const USAGE = 'usage: node review-scope.mjs <sweep <slug> <PNN>|refix <slug> <pre-fix>|merge <slug> <merge>>\n';

class Exit extends Error {}

let runs = 0;

// Runs the command line in-process from `cwd`. Every global is restored before the caller asserts.
async function runCli(args, cwd, { argv1 = SCRIPT_PATH, path, nodeOptions } = {}) {
  const saved = {
    out: process.stdout.write,
    err: process.stderr.write,
    log: console.log,
    exit: process.exit,
    argv: process.argv,
    path: process.env.PATH,
    nodeOptions: process.env.NODE_OPTIONS,
    cwd: process.cwd(),
  };
  const out = [];
  const err = [];
  let exitCode;
  try {
    process.stdout.write = (chunk) => (out.push(String(chunk)), true);
    process.stderr.write = (chunk) => (err.push(String(chunk)), true);
    console.log = (...parts) => out.push(`${parts.join(' ')}\n`);
    process.exit = () => {
      throw new Exit('process.exit called');
    };
    process.argv = argv1 === null ? [process.execPath] : [process.execPath, argv1, ...args];
    if (path !== undefined) process.env.PATH = path;
    if (nodeOptions !== undefined) process.env.NODE_OPTIONS = nodeOptions;
    process.chdir(cwd);
    await import(`${SCRIPT_URL}?run=${++runs}`);
    exitCode = process.exitCode;
  } finally {
    process.stdout.write = saved.out;
    process.stderr.write = saved.err;
    console.log = saved.log;
    process.exit = saved.exit;
    process.argv = saved.argv;
    process.env.PATH = saved.path;
    if (saved.nodeOptions === undefined) delete process.env.NODE_OPTIONS;
    else process.env.NODE_OPTIONS = saved.nodeOptions;
    process.exitCode = undefined;
    process.chdir(saved.cwd);
  }
  return { stdout: out.join(''), stderr: err.join(''), exitCode };
}

let root;
let repo;
let sha;

const phaseText = (kind, files) => `# P1\n\n## S01 - card\n\n- **Kind:** ${kind}\n- **Files:** ${files}\n`;

// One fast-import stream builds every commit, branch, merge and tag; --export-marks hands the shas back.
function stream(commits) {
  let out = "";
  for (const c of commits) {
    out += `commit ${c.ref}\nmark :${c.mark}\ncommitter T <t@example.com> ${1700000000 + c.mark} +0000\ndata ${Buffer.byteLength(c.msg)}\n${c.msg}\n`;
    if (c.from) out += `from :${c.from}\n`;
    for (const m of c.merge ?? []) out += `merge :${m}\n`;
    for (const [p, t] of Object.entries(c.files ?? {})) out += `M 100644 inline ${p}\ndata ${Buffer.byteLength(t)}\n${t}\n`;
    out += "\n";
  }
  return out + "reset refs/tags/pre\nfrom :1\n\n";
}

before(() => {
  root = mkdtempSync(join(tmpdir(), "review-scope-cli-"));
  repo = join(root, "repo");
  mkdirSync(repo);
  const g = (args, input) => execFileSync("git", args, { cwd: repo, input, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] });
  g(["init", "-q", "-b", "main"]);
  const marks = join(root, "marks");
  g(["fast-import", "--quiet", `--export-marks=${marks}`], stream([
    { mark: 1, ref: "refs/heads/main", msg: "c0", files: { "README.md": "readme\n", "lib/a.mjs": "a0\n", "spec/locked/t.mjs": "t0\n" } },
    { mark: 2, ref: "refs/heads/work/demo", msg: "w1", from: 1, files: { "lib/a.mjs": "a1\n", "lib/b.mjs": "b1\n", "spec/locked/t.mjs": "t1\n", ".workflow/plans/demo/notes.md": "notes\n", "docs/with space.md": "doc\n" } },
    { mark: 3, ref: "refs/heads/work/demo", msg: "w2", from: 2, files: { "lib/c.mjs": "c1\n", "lib/b.mjs": "b2\n" } },
    { mark: 4, ref: "refs/heads/side", msg: "s1", from: 3, files: { "s.mjs": "s\n", "main-also.mjs": "same\n" } },
    { mark: 5, ref: "refs/heads/work/demo", msg: "w3", from: 3, files: { "lib/d.mjs": "d1\n" } },
    { mark: 6, ref: "refs/heads/work/demo", msg: "merge side", from: 5, merge: [4], files: { "s.mjs": "s\n", "main-also.mjs": "same\n" } },
    { mark: 7, ref: "refs/heads/main", msg: "m1", from: 1, files: { "main-only.txt": "main\n", "main-also.mjs": "same\n" } },
    { mark: 8, ref: "refs/heads/work/demo", msg: "merge main", from: 6, merge: [7], files: { "main-only.txt": "main\n", "main-also.mjs": "same\n" } },
  ]));
  const m = Object.fromEntries(readFileSync(marks, "utf8").trim().split("\n").map((l) => l.split(" ")).map(([k, v]) => [k.slice(1), v]));
  sha = { c0: m[1], w1: m[2], x: m[6], y: m[8] };
  // The command line reads the plan and Phase files from the working tree and the refs from git; nothing else.
  const files = {
    ".workflow/plans/demo/plan.md": "# plan\n\n- Lane: `standard`\n- Oracle: `spec/locked`\n",
    ".workflow/plans/demo/phase-01.md": phaseText("build", "edit `lib/a.mjs`"),
    ".workflow/plans/demo/phase-02.md": phaseText("verify", "edit `lib/a.mjs`"),
    ".workflow/plans/demo/phase-03.md": phaseText("build", "edit `spec/locked/x.mjs`; create `.workflow/plans/demo/n.md`"),
  };
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(repo, rel)), { recursive: true });
    writeFileSync(join(repo, rel), text);
  }
  writeFileSync(join(repo, ".git", "HEAD"), "ref: refs/heads/work/demo\n");
});

after(() => {
  rmSync(root, { recursive: true, force: true });
});

test('sweep lists the Working Branch files against main, minus .workflow and Oracle paths, sorted', async () => {
  const r = await runCli(['sweep', 'demo', 'P01'], repo);
  assert.equal(r.exitCode, undefined);
  assert.equal(r.stderr, '');
  assert.equal(
    r.stdout,
    [
      'file: docs/with space.md',
      'file: lib/a.mjs',
      'file: lib/b.mjs',
      'file: lib/c.mjs',
      'file: lib/d.mjs',
      'file: s.mjs',
      'Review scope: main...HEAD (6 files)',
      '',
    ].join('\n'),
  );
});

test('sweep of a Phase with no code Card runs no lens and exits 4', async () => {
  const r = await runCli(['sweep', 'demo', 'P02'], repo);
  assert.equal(r.stdout, 'Review scope: not a code Phase\n');
  assert.equal(r.exitCode, 4);
  assert.equal(r.stderr, '');
});

test('sweep stops with exit 3 when the plan or Phase file cannot be read', async () => {
  const noPlan = await runCli(['sweep', 'nothere', 'P01'], repo);
  assert.equal(noPlan.exitCode, 3);
  assert.match(noPlan.stdout, /^Review scope stopped: .*\.workflow[\\/]plans[\\/]nothere[\\/]plan\.md.*\n$/);
  assert.equal(noPlan.stderr, '');
  const noPhase = await runCli(['sweep', 'demo', 'P001'], repo);
  assert.equal(noPhase.exitCode, 3);
  assert.match(noPhase.stdout, /^Review scope stopped: .*\.workflow[\\/]plans[\\/]demo[\\/]phase-001\.md.*\n$/);
});

test('refix lists the files of the Working Branch commits after the pre-fix commit, not merges or what main brought in', async () => {
  const r = await runCli(['refix', 'demo', sha.w1], repo);
  assert.equal(r.exitCode, undefined);
  assert.equal(
    r.stdout,
    ['file: lib/b.mjs', 'file: lib/c.mjs', 'file: lib/d.mjs', 'file: main-also.mjs', 'file: s.mjs', `Review scope: ${sha.w1}..HEAD (5 files)`, ''].join('\n'),
  );
});

test('a ref that does not name a commit stops with exit 3, and is never read as a git option', async () => {
  for (const [verb, ref] of [['merge', '--all'], ['refix', '-h']]) {
    {
      const r = await runCli([verb, 'demo', ref], repo);
      assert.equal(r.exitCode, 3, `${verb} ${ref}`);
      assert.match(r.stdout, /^Review scope stopped: \S.*\n$/, `${verb} ${ref}`);
      assert.equal(r.stdout.trim().split('\n').length, 1, `${verb} ${ref}`);
      assert.match(r.stdout, /\S\n$/, `${verb} ${ref}`);
      assert.equal(r.stderr, '', `${verb} ${ref}`);
    }
  }
});

test('merge lists what the merge brought in that still differs from main', async () => {
  const r = await runCli(['merge', 'demo', sha.x], repo);
  assert.equal(r.exitCode, undefined);
  assert.equal(r.stdout, 'file: s.mjs\nReview scope: main..HEAD (1 files)\n');
});

test('a merge that brought in nothing differing from main runs no lens and exits 4', async () => {
  const r = await runCli(['merge', 'demo', sha.y], repo);
  assert.equal(r.stdout, 'Review scope: no changed files\n');
  assert.equal(r.exitCode, 4);
});

test('a git failure with a multi-line message stops on one line with exit 3', async () => {
  const r = await runCli(['merge', 'demo', sha.c0], repo);
  assert.equal(r.exitCode, 3);
  assert.match(r.stdout, /^Review scope stopped: fatal: .*unknown revision or path not in the working tree\. Use '--' to separate paths from revisions/);
  assert.equal(r.stdout.trim().split('\n').length, 1);
  assert.match(r.stdout, /\S\n$/);
});

// A git that fails without a word: the node binary linked as `git`, with a preload that answers the branch query and fails every other call.
test('a git failure with no message names the git command that failed', async (t) => {
  const bin = join(root, 'fakebin');
  mkdirSync(bin);
  const fake = join(bin, process.platform === 'win32' ? 'git.exe' : 'git');
  try {
    if (process.platform === 'win32') linkSync(process.execPath, fake);
    else symlinkSync(process.execPath, fake);
  } catch {
    t.skip('cannot link the node binary as git here');
    return;
  }
  const preload = join(bin, 'silent-git.cjs');
  writeFileSync(preload, "const head = process.argv.slice(1).join(' ').includes('symbolic-ref');\nif (head) process.stdout.write('work/demo\\n');\nprocess.exit(head ? 0 : 1);\n");
  const nodeOptions = `--require "${preload.split('\\').join('/')}"`;
  const r = await runCli(['merge', 'demo', 'abc'], repo, { path: bin, nodeOptions });
  assert.equal(r.stdout, 'Review scope stopped: git rev-parse failed\n');
  assert.equal(r.exitCode, 3);
});

test('on main or a detached HEAD it stops: not on a Working Branch', async () => {
  const head = join(repo, ".git", "HEAD");
  const saved = readFileSync(head, "utf8");
  try {
    for (const content of ["ref: refs/heads/main\n", `${sha.c0}\n`]) {
      writeFileSync(head, content);
      const r = await runCli(['sweep', 'demo', 'P01'], repo);
      assert.equal(r.stdout, 'Review scope stopped: not on a Working Branch\n', content);
      assert.equal(r.exitCode, 3, content);
      assert.equal(r.stderr, '', content);
    }
  } finally {
    writeFileSync(head, saved);
  }
});

test('wrong arguments print the usage on stderr and exit 2', async () => {
  const bad = [
    [],
    ['sweep'],
    ['sweep', 'demo'],
    ['sweep', 'demo', 'P01', 'extra'],
    ['frobnicate', 'demo', 'P01'],
    ['frobnicate', 'demo', 'x'],
    ['sweep', 'Demo', 'P01'],
    ['sweep', '-demo', 'P01'],
    ['sweep', 'de_mo', 'P01'],
    ['sweep', 'demo!', 'P01'],
    ['sweep', 'xdemo y', 'P01'],
    ['sweep', '', 'P01'],
    ['sweep', 'demo', 'p01'],
    ['sweep', 'demo', 'P1'],
    ['sweep', 'demo', 'P01x'],
    ['sweep', 'demo', 'xP01'],
    ['sweep', 'demo', ''],
    ['refix', 'demo', ''],
    ['refix', 'Demo', 'pre'],
    ['refix', 'demo', 'pre', 'extra'],
    ['merge', 'demo', ''],
    ['merge', 'demo'],
    ['merge', 'de mo', 'abc'],
  ];
  for (const args of bad) {
    const r = await runCli(args, repo);
    assert.equal(r.stderr, USAGE, JSON.stringify(args));
    assert.equal(r.stdout, '', JSON.stringify(args));
    assert.equal(r.exitCode, 2, JSON.stringify(args));
  }
});

test('a Phase id may be longer than two digits and a slug may start with a digit and hold dashes', async () => {
  const r = await runCli(['sweep', '9-a-b', 'P123'], repo);
  assert.equal(r.exitCode, 3);
  assert.match(r.stdout, /^Review scope stopped: .*\.workflow[\\/]plans[\\/]9-a-b[\\/]plan\.md/);
});

test('an error that is not a scope stop goes to stderr with exit 1', async () => {
  const r = await runCli(['sweep', 'demo', 'P01'], repo, { path: '' });
  assert.equal(r.exitCode, 1);
  assert.equal(r.stdout, '');
  assert.match(r.stderr, /^.*ENOENT.*\n$/);
});

test('imported as a library, the command line does not run', async () => {
  for (const argv1 of [join(root, 'other-script.mjs'), null]) {
    const r = await runCli(['sweep', 'demo', 'P01'], repo, { argv1 });
    assert.deepEqual(r, { stdout: '', stderr: '', exitCode: undefined });
  }
});

test('importing the library does not run the command line', async () => {
  await import(SCRIPT_URL);
  assert.equal(process.exitCode, undefined);
});
