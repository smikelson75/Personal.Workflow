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
// The Git commands whose results one run must ask for only once.
const ONCE = ['diff-tree', 'ls-tree', 'rev-parse'];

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

function assertAskedOnce(res) {
  const started = startedBy(res).filter((args) => ONCE.includes(args[0]));
  for (const command of ONCE) {
    assert.ok(started.some((args) => args[0] === command), `no start event for git ${command}`);
  }
  const counts = new Map();
  for (const args of started) {
    const key = JSON.stringify(args);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const repeats = [...counts].filter(([, n]) => n > 1).map(([key, n]) => `${n} x git ${JSON.parse(key).join(' ')}`);
  assert.equal(repeats.length, 0, `repeated Git commands:\n${repeats.join('\n')}`);
}

const outLines = (res) => res.stdout.split(/\r?\n/).filter((l) => l.trim() !== '');
const fileLines = (res) => outLines(res).filter((l) => l.startsWith('file: '));
const partLines = (res) => outLines(res).filter((l) => l.startsWith('Review part:'));
const all = (res) => `signal: ${res.signal}\n${res.stdout}\n${res.stderr}`;

const remove = (dir) => rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });

test('[R194-33] sweep asks Git for the same commit data at most once when 4 formatting commits on one path conflict', () => {
  const repo = setup();
  const temp = mkdtempSync(join(tmpdir(), 'p46-s15-'));
  try {
    rounds(repo);

    const res = run(repo, temp, ['sweep', 'calc', 'P04']);
    assert.equal(res.status, 0, all(res));
    assert.deepEqual(fileLines(res), ['file: src/total.mjs'], all(res));
    assert.equal(partLines(res).length, ROUNDS, all(res));
    assertAskedOnce(res);
  } finally {
    remove(temp);
    remove(repo.dir);
  }
});

test('[R194-34] refix asks Git for the same commit data at most once when 4 formatting commits of the fix round conflict', () => {
  const repo = setup();
  const temp = mkdtempSync(join(tmpdir(), 'p46-s15-'));
  try {
    repo.write('.workflow/plans/calc/plan.md', `${PLAN}- Next: review P04\n`);
    const preFix = repo.commit('docs(calc): plan P04 review round 1');
    rounds(repo);

    const res = run(repo, temp, ['refix', 'calc', preFix]);
    assert.equal(res.status, 0, all(res));
    assert.deepEqual(fileLines(res), ['file: src/total.mjs'], all(res));
    assertAskedOnce(res);
  } finally {
    remove(temp);
    remove(repo.dir);
  }
});
