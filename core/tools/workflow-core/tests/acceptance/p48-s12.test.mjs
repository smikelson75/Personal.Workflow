import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = join(repoRoot, 'core/skills/pull-work/scripts/review-scope.mjs');
const TOTAL = 'src/total.mjs';
const PAD = '   ';
const ROUNDS = 4;

const gitTry = (repo, ...args) =>
  spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: repo.dir, encoding: 'utf8' });

const git = (repo, ...args) => {
  const res = gitTry(repo, ...args);
  if (res.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout.trim();
};

const PLAN = [
  '# calc plan',
  '',
  '- Spec: [calc-spec.md](../../specs/calc-spec.md)',
  '- Lane: standard',
  '- Oracle: `tests/acceptance`',
  '',
].join('\n');

const card = (id, kind, files) =>
  [`## ${id} - card`, '', `- **Kind:** ${kind}`, '- **Goal:** do the thing', `- **Files:** ${files}`, ''].join('\n');

const phaseText = (cards) => ['# P04 - phase', '', '- **Outcome:** calc works', '', ...cards].join('\n');

// Line n of a source file: `export const vNN = <value>;`, with `pad` as its trailing spaces.
const line = (n, value = n, pad = '') => `export const v${String(n).padStart(2, '0')} = ${value};${pad}`;

// 100 lines: lines 1 to 80 have trailing spaces, lines 81 to 100 have none.
const source = () =>
  `${Array.from({ length: 100 }, (_, i) => line(i + 1, i + 1, i < 80 ? PAD : '')).join('\n')}\n`;

const readRepo = (repo, rel) => readFileSync(join(repo.dir, rel), 'utf8');

// Replace line n of a file with `text`.
function setLine(repo, rel, n, text) {
  const all = readRepo(repo, rel).split('\n');
  all[n - 1] = text;
  repo.write(rel, all.join('\n'));
}

// Repo on main with a Lint Config, a plan, a phase file, and src/total.mjs; then the Working Branch is created.
function setup() {
  const repo = tempRepo();
  repo.write('lint.workflow.json', '{"addon": "acme-lint"}\n');
  repo.write('.workflow/plans/calc/plan.md', PLAN);
  repo.write('.workflow/plans/calc/phase-04.md', phaseText([card('S02', 'build', 'edit `src/total.mjs`')]));
  repo.write(TOTAL, source());
  repo.commit('base');
  git(repo, 'switch', '-c', 'workflow/calc-p04');
  return repo;
}

// A formatting commit: removes the trailing spaces of the file and nothing else.
function formatCommit(repo, id) {
  repo.write(TOTAL, readRepo(repo, TOTAL).replace(/[ \t]+$/gm, ''));
  return repo.commit(`style(calc): format files for ${id}`);
}

// Each round changes line 5 with trailing spaces, then a formatting commit removes them.
function rounds(repo) {
  for (let i = 1; i <= ROUNDS; i += 1) {
    setLine(repo, TOTAL, 5, line(5, i, PAD));
    repo.commit(`feat(calc): Set line 5 to ${i}`);
    formatCommit(repo, `S${String(i).padStart(2, '0')}`);
  }
}

// Runs the script with Git's event trace written to a new file in `temp`, which is outside the repository.
function run(repo, temp, args) {
  const trace = join(temp, 'trace2.jsonl');
  const env = { ...process.env, TEMP: temp, TMP: temp, TMPDIR: temp, GIT_TRACE2_EVENT: trace };
  delete env.NODE_TEST_CONTEXT;
  delete env.WORKFLOW_HOME;
  // Inherited from a parent Git process, it would make every traced command look like a child.
  delete env.GIT_TRACE2_PARENT_SID;
  const res = spawnSync(process.execPath, [SCRIPT, ...args], { cwd: repo.dir, encoding: 'utf8', env });
  return { status: res.status, signal: res.signal, stdout: res.stdout ?? '', stderr: res.stderr ?? '', trace };
}

// The arguments after the program name of each Git command the script itself started. A `/` in the session ID
// marks a process that Git started on its own.
const startedBy = (res) =>
  readFileSync(res.trace, 'utf8')
    .split('\n')
    .filter((l) => l.trim() !== '')
    .map((l) => JSON.parse(l))
    .filter((e) => e.event === 'start' && !e.sid.includes('/'))
    .map((e) => e.argv.slice(1));

const startsOf = (res, command) => startedBy(res).filter((args) => args[0] === command);

// One merge per set of inputs: the rounds hold ROUNDS different sets. The inputs are temporary files with a new folder
// name per call, so the starts are counted and their arguments are not compared.
function assertMergedOnce(res) {
  const count = startsOf(res, 'merge-file').length;
  assert.ok(count >= 1, 'no start event for git merge-file');
  assert.ok(count <= ROUNDS, `git merge-file started ${count} times for ${ROUNDS} different sets of inputs`);
}

function assertMergeBaseOnce(res) {
  const started = startsOf(res, 'merge-base');
  assert.ok(started.length >= 1, 'no start event for git merge-base');
  const different = new Set(started.map((args) => JSON.stringify(args))).size;
  assert.equal(
    started.length,
    different,
    `git merge-base started ${started.length} times for ${different} different commits`,
  );
}

const outLines = (res) => res.stdout.split(/\r?\n/).filter((l) => l.trim() !== '');
const fileLines = (res) => outLines(res).filter((l) => l.startsWith('file: '));
const partLines = (res) => outLines(res).filter((l) => l.startsWith('Review part:'));
const all = (res) => `signal: ${res.signal}\n${res.stdout}\n${res.stderr}`;

const remove = (dir) => rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });

test('[R194-35] sweep starts merge-base once per commit and merge-file once per set of inputs with 4 conflicting formatting commits', () => {
  const repo = setup();
  const temp = mkdtempSync(join(tmpdir(), 'p48-s12-'));
  try {
    rounds(repo);

    const res = run(repo, temp, ['sweep', 'calc', 'P04']);
    assert.equal(res.status, 0, all(res));
    assert.deepEqual(fileLines(res), ['file: src/total.mjs'], all(res));
    assert.equal(partLines(res).length, ROUNDS, all(res));
    assertMergeBaseOnce(res);
    assertMergedOnce(res);
  } finally {
    remove(temp);
    remove(repo.dir);
  }
});

test('[R194-36] refix starts merge-file once per set of inputs with 4 conflicting formatting commits in the fix round', () => {
  const repo = setup();
  const temp = mkdtempSync(join(tmpdir(), 'p48-s12-'));
  try {
    repo.write('.workflow/plans/calc/plan.md', `${PLAN}- Next: review P04\n`);
    const preFix = repo.commit('docs(calc): plan P04 review round 1');
    rounds(repo);

    const res = run(repo, temp, ['refix', 'calc', preFix]);
    assert.equal(res.status, 0, all(res));
    assert.deepEqual(fileLines(res), ['file: src/total.mjs'], all(res));
    assertMergedOnce(res);
  } finally {
    remove(temp);
    remove(repo.dir);
  }
});
