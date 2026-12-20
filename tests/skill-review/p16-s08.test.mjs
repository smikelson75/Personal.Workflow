import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-12-19T12:00:00.000Z';
const FIXED_AT = '2026-12-18T09:00:00.000Z';

const PRE_PULL = '.github/skills/pull-work/SKILL.md';
const PRE_BRAIN = '.github/skills/brain-storm/SKILL.md';
const CORE_PULL = 'core/skills/pull-work/SKILL.md';
const CORE_BRAIN = 'core/skills/brain-storm/SKILL.md';
const ADDON = 'language-addons/node/harness/SKILL.md';
const RECORD = 'skill-review/review-record.json';
const VIEW = 'skill-review/ledger.md';

const SCRIPT_VERSION = 'Workflow version: 3f9a2c1 -> 7e8d9f0';
const HOSTILE = { 'merge.renames': 'false', 'diff.renames': 'false', 'merge.directoryRenames': 'true' };

const lineText = (name, n) => `Line ${String(n).padStart(3, '0')} of ${name}.`;
const hundred = (name) => `${Array.from({ length: 100 }, (_, i) => lineText(name, i + 1)).join('\n')}\n`;

// Replaces line `n` (1-based) of `text` with `to`.
function setLine(text, n, to) {
  const lines = text.split('\n');
  lines[n - 1] = to;
  return lines.join('\n');
}

function git(cwd, ...args) {
  const res = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout.trim();
}

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

function initRepo(dir) {
  mkdirSync(dir, { recursive: true });
  git(dir, 'init', '-b', 'main');
  git(dir, 'config', 'core.autocrlf', 'false');
  git(dir, 'config', 'user.name', 't');
  git(dir, 'config', 'user.email', 't@t');
  git(dir, 'config', 'commit.gpgsign', 'false');
}

function commitAll(dir, message) {
  git(dir, 'add', '-A');
  git(dir, 'commit', '-m', message);
  return git(dir, 'rev-parse', '--short=7', 'HEAD');
}

function filesUnder(dir, prefix = '') {
  const out = [];
  for (const e of readdirSync(join(dir, prefix), { withFileTypes: true })) {
    if (e.name === '.git') continue;
    const rel = prefix ? `${prefix}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...filesUnder(dir, rel));
    else out.push(rel);
  }
  return out.sort();
}

// Everything that must stay the same in one repo when a command changes nothing.
function repoState(dir) {
  return {
    head: git(dir, 'rev-parse', 'HEAD'),
    status: git(dir, 'status', '--porcelain', '--untracked-files=all'),
    revertInProgress: existsSync(join(dir, '.git', 'REVERT_HEAD')),
    files: filesUnder(dir).map((rel) => [rel, readFileSync(join(dir, rel), 'utf8')]),
  };
}

const commitCount = (dir) => Number(git(dir, 'rev-list', '--count', 'HEAD'));
const committedFiles = (dir) => git(dir, 'show', '--name-only', '--format=', 'HEAD').split(/\r?\n/).filter(Boolean).sort();

// A fake `Personal.Workflow` whose source is committed under `.github/` first. `f.move()` then makes the move to
// `core/` in one commit. Every suite folder of `core/` holds a passing suite at HEAD after the move.
function makeFixture(t, { settings = {}, extraBase = {} } = {}) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p16s08-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const f = { root, repo: join(root, 'Personal.Workflow'), home: join(root, 'home') };
  const runsFile = join(root, 'control', 'runs.log');
  put(runsFile, '');

  initRepo(f.repo);
  for (const [key, value] of Object.entries(settings)) git(f.repo, 'config', key, value);
  put(
    join(f.repo, 'scripts', 'update-home.mjs'),
    [
      "import { appendFileSync } from 'node:fs';",
      `appendFileSync(${JSON.stringify(runsFile)}, \`\${JSON.stringify(process.argv.slice(2))}\\n\`);`,
      'console.log(`Home Repo: ${process.argv[2]}`);',
      `console.log(${JSON.stringify(SCRIPT_VERSION)});`,
      "console.log('Files: 0 installed, 1 replaced, 0 removed');",
      '',
    ].join('\n'),
  );
  const suite = (name) => `import test from 'node:test';\ntest(${JSON.stringify(name)}, () => {});\n`;
  put(join(f.repo, 'tests', 'stub.test.mjs'), suite('root stub'));
  put(join(f.repo, '.github', 'tools', 'workflow-check', 'bin', 'workflow-check.mjs'), 'process.exitCode = 0;\n');
  put(join(f.repo, '.github', 'tools', 'workflow-check', 'tests', 'stub.test.mjs'), suite('check stub'));
  put(join(f.repo, '.github', 'tools', 'workflow-core', 'tests', 'stub.test.mjs'), suite('core stub'));
  put(join(f.repo, 'language-addons', 'node', 'SKILL.md'), '# node\n');
  put(join(f.repo, ADDON), hundred('harness'));
  put(join(f.repo, PRE_PULL), hundred('pull-work'));
  put(join(f.repo, PRE_BRAIN), hundred('brain-storm'));
  for (const [rel, text] of Object.entries(extraBase)) put(join(f.repo, rel), text);
  f.baseSha = commitAll(f.repo, 'chore: base');

  initRepo(f.home);

  f.read = (rel) => readFileSync(join(f.repo, rel), 'utf8');
  f.write = (rel, text) => put(join(f.repo, rel), text);
  f.edit = (rel, n, to) => f.write(rel, setLine(f.read(rel), n, to));
  f.commit = (subject) => commitAll(f.repo, subject);
  f.move = () => {
    git(f.repo, 'mv', '.github', 'core');
    git(f.repo, 'commit', '-m', 'refactor: move the source to core');
  };

  f.seed = (causes) => {
    put(join(f.home, RECORD), `${JSON.stringify(buildRecord(f, causes), null, 2)}\n`);
    put(join(f.home, VIEW), '# Review Record\n');
    commitAll(f.home, 'chore: records');
  };
  f.record = () => JSON.parse(readFileSync(join(f.home, RECORD), 'utf8'));
  f.cause = (id) => f.record().causes.find((c) => c.id === id);
  f.runs = () =>
    readFileSync(runsFile, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line));
  f.state = () => ({ repo: repoState(f.repo), home: repoState(f.home), runs: f.runs() });

  f.run = (...args) => {
    const env = {
      ...process.env,
      TZ: 'UTC',
      WORKFLOW_HOME: f.home,
      SKILL_REVIEW_COPILOT_HOME: join(root, 'copilot-home'),
      SKILL_REVIEW_CLAUDE_HOME: join(root, 'claude-home'),
      SKILL_REVIEW_NOW: NOW,
    };
    delete env.NODE_TEST_CONTEXT;
    const res = spawnSync(process.execPath, [CLI, ...args], { cwd: f.repo, env, encoding: 'utf8' });
    return { code: res.status, stdout: res.stdout, stderr: res.stderr, lines: res.stdout.split('\n').filter((l) => l !== '') };
  };

  return f;
}

function cause(id, fields = {}) {
  return {
    id,
    part: 'pull-work',
    step: 'Dispatch',
    description: 'The step does not name the Card to dispatch.',
    state: 'confirmed',
    impact: 'High',
    observations: [],
    outcome: 'part change',
    outcomeReason: null,
    fixType: 'clarified rule',
    fixReason: 'A check cannot find this.',
    dismissed: null,
    answers: [],
    changeCommit: null,
    trackerCommitAt: null,
    confidence: null,
    chances: [],
    fixes: [],
    gapArea: null,
    follows: null,
    ...fields,
  };
}

const changed = (sha) => ({
  state: 'changed',
  changeCommit: sha,
  confidence: 70,
  applied: [{ commit: sha, at: FIXED_AT }],
});

function buildRecord(f, causes) {
  const observations = [];
  let next = 1;
  const withObservations = causes.map((c) => {
    const ids = [0, 1].map(() => {
      const id = `O${String(next).padStart(2, '0')}`;
      next += 1;
      observations.push({
        id,
        skill: c.part,
        harness: 'Claude Code',
        conversation: `conv-${id}`,
        time: '2026-11-25T10:00:00.000Z',
        position: 3,
        agentLog: null,
        description: 'The skill dispatched the wrong Card.',
        outcomes: [{ outcome: 'The work needs rework.', impact: 'High', reason: 'The Card is lost.' }],
        impact: 'High',
        kind: 'rule adherence',
        missLabel: null,
        efficiency: null,
        side: null,
        handoff: null,
        askingSkill: null,
        area: [],
        causes: [c.id],
        recordedAt: '2026-11-26T10:00:00.000Z',
      });
      return id;
    });
    return { ...c, observations: ids };
  });
  return {
    format: 2,
    deep: {},
    handoffs: [],
    observations,
    causes: withObservations,
    installs: [{ version: '3f9a2c1', source: f.baseSha, at: '2026-11-24T08:00:00.000Z', contains: [] }],
    nextObservation: next,
    nextCause: Math.max(...causes.map((c) => Number(c.id.slice(1)))) + 1,
  };
}

// Asserts the one failure line, exit 1, and that neither repo changed and the Update Script did not run.
function assertRefused(f, args, line) {
  const before = f.state();
  const res = f.run(...args);
  assert.equal(res.stdout, `${line}\n`, `${args.join(' ')}: ${res.stderr}`);
  assert.equal(res.code, 1, `${args.join(' ')} exit code`);
  assert.deepEqual(f.state(), before, `${args.join(' ')} changed something`);
  assert.equal(f.runs().length, before.runs.length, 'the Update Script did not run');
}

function assertNoOldFolders(f) {
  for (const dir of ['.github', '.claude', '.codex']) {
    assert.equal(existsSync(join(f.repo, dir)), false, `${dir} exists`);
  }
}

// Asserts a successful undo of `id`: exit 0, one new revert commit, a clean tree, and the Cause confirmed.
function assertUndone(f, res, countBefore, id) {
  assert.equal(res.code, 0, `${res.stdout}${res.stderr}`);
  assert.ok(!res.lines.some((l) => l.startsWith('fix-cause failed:')), res.stdout);
  assert.equal(commitCount(f.repo), countBefore + 1, 'one new commit in the fake repo');
  assert.equal(git(f.repo, 'log', '-1', '--format=%s'), `revert(pull-work): undo ${id}`);
  assert.equal(git(f.repo, 'status', '--porcelain', '--untracked-files=all'), '');
  assert.equal(f.cause(id).state, 'confirmed');
  assert.equal(f.runs().length, 1, 'the Update Script ran once');
}

// The R72-23 history: C03 changes line 40 before the move, a later commit changes line 90 after it.
function mainline(t, settings) {
  const f = makeFixture(t, { settings });
  const original = f.read(PRE_PULL);
  f.edit(PRE_PULL, 40, 'Line 040 of pull-work, fixed.');
  const sha = f.commit('fix(pull-work): name the Card (C03)');
  f.move();
  f.edit(CORE_PULL, 90, 'Line 090 of pull-work, later edit.');
  f.commit('feat(pull-work): later edit');
  f.seed([cause('C03', changed(sha))]);
  return { f, original, expected: setLine(original, 90, 'Line 090 of pull-work, later edit.') };
}

function assertMainline(f, expected) {
  const count = commitCount(f.repo);
  const res = f.run('fix-undo', 'C03');
  assertUndone(f, res, count, 'C03');
  assert.equal(f.read(CORE_PULL), expected);
  assert.deepEqual(committedFiles(f.repo), [CORE_PULL]);
  assertNoOldFolders(f);
}

// The R72-25 history: C08 deletes a file and C09 renames one, both before the move.
function deleteAndRename(t, settings) {
  const f = makeFixture(t, {
    settings,
    extraBase: {
      '.github/skills/pull-work/OLD.md': hundred('old'),
      '.github/skills/pull-work/A.md': hundred('a'),
    },
  });
  git(f.repo, 'rm', '-q', '.github/skills/pull-work/OLD.md');
  const deleted = f.commit('fix(pull-work): drop the old note (C08)');
  git(f.repo, 'mv', '.github/skills/pull-work/A.md', '.github/skills/pull-work/B.md');
  const renamed = f.commit('fix(pull-work): rename the note (C09)');
  f.move();
  f.seed([cause('C08', changed(deleted)), cause('C09', { ...changed(renamed), step: 'Report' })]);
  return f;
}

function assertDeleteAndRename(f) {
  assertRefused(f, ['fix-undo', 'C08'], 'fix-cause failed: revert-conflict: core/skills/pull-work/OLD.md');
  assertRefused(
    f,
    ['fix-undo', 'C09'],
    'fix-cause failed: revert-conflict: core/skills/pull-work/A.md, core/skills/pull-work/B.md',
  );
  assertNoOldFolders(f);
}

test('[R72-23] a fix from before the move is taken out at its path under core/ and the later edit stays', (t) => {
  const { f, expected } = mainline(t, {});
  assertMainline(f, expected);
});

test('[R72-24] a change commit that added a file stops as revert-conflict at the path under core/', (t) => {
  const f = makeFixture(t);
  f.write('.github/skills/pull-work/references/WAIT.md', 'Wait for the reply.\n');
  const sha = f.commit('fix(pull-work): add the wait note (C07)');
  f.move();
  f.seed([cause('C07', changed(sha))]);

  assertRefused(f, ['fix-undo', 'C07'], 'fix-cause failed: revert-conflict: core/skills/pull-work/references/WAIT.md');
});

test('[R72-25] a change commit that deleted or renamed a file stops as revert-conflict and names the files', (t) => {
  assertDeleteAndRename(deleteAndRename(t, {}));
});

test('[R72-26] a later commit on the same line stops as revert-conflict', (t) => {
  const f = makeFixture(t);
  f.edit(PRE_PULL, 40, 'Line 040 of pull-work, fixed.');
  const sha = f.commit('fix(pull-work): name the Card (C03)');
  f.move();
  f.edit(CORE_PULL, 40, 'Line 040 of pull-work, edited again.');
  f.commit('feat(pull-work): edit the same line');
  f.seed([cause('C03', changed(sha))]);

  assertRefused(f, ['fix-undo', 'C03'], `fix-cause failed: revert-conflict: ${CORE_PULL}`);
});

test('[R72-27] only the file with a conflict is named, and the other file stays', (t) => {
  const f = makeFixture(t);
  f.edit(PRE_PULL, 40, 'Line 040 of pull-work, fixed.');
  f.edit(PRE_BRAIN, 40, 'Line 040 of brain-storm, fixed.');
  const sha = f.commit('fix(pull-work): name the Card (C03)');
  f.move();
  f.edit(CORE_PULL, 40, 'Line 040 of pull-work, edited again.');
  f.commit('feat(pull-work): edit the same line');
  f.seed([cause('C03', changed(sha))]);
  const brainBefore = f.read(CORE_BRAIN);

  assertRefused(f, ['fix-undo', 'C03'], `fix-cause failed: revert-conflict: ${CORE_PULL}`);
  assert.equal(f.read(CORE_BRAIN), brainBefore);
  assert.equal(brainBefore.split('\n')[39], 'Line 040 of brain-storm, fixed.');
});

test('[R72-28] with merge.renames, diff.renames off and merge.directoryRenames on, the results are those of R72-23 and R72-25', (t) => {
  const { f, expected } = mainline(t, HOSTILE);
  assert.equal(git(f.repo, 'config', 'merge.renames'), 'false');
  assert.equal(git(f.repo, 'config', 'diff.renames'), 'false');
  assert.equal(git(f.repo, 'config', 'merge.directoryRenames'), 'true');
  assertMainline(f, expected);

  const g = deleteAndRename(t, HOSTILE);
  assert.equal(git(g.repo, 'config', 'merge.renames'), 'false');
  assertDeleteAndRename(g);
});

test('[R72-29] a later commit that deleted the file stops as revert-conflict', (t) => {
  const f = makeFixture(t);
  f.edit(PRE_PULL, 40, 'Line 040 of pull-work, fixed.');
  const sha = f.commit('fix(pull-work): name the Card (C03)');
  f.move();
  git(f.repo, 'rm', '-q', CORE_PULL);
  f.commit('chore(pull-work): delete the skill');
  f.seed([cause('C03', changed(sha))]);

  assertRefused(f, ['fix-undo', 'C03'], `fix-cause failed: revert-conflict: ${CORE_PULL}`);
});

test('[R72-30] a change commit that edited a Workflow Core file and a Language Add-on file is undone in one commit', (t) => {
  const f = makeFixture(t);
  const pullOriginal = f.read(PRE_PULL);
  const addonOriginal = f.read(ADDON);
  f.edit(PRE_PULL, 40, 'Line 040 of pull-work, fixed.');
  f.edit(ADDON, 40, 'Line 040 of harness, fixed.');
  const sha = f.commit('fix(pull-work): name the Card (C03)');
  f.move();
  f.seed([cause('C03', changed(sha))]);
  const count = commitCount(f.repo);

  const res = f.run('fix-undo', 'C03');

  assertUndone(f, res, count, 'C03');
  assert.equal(f.read(CORE_PULL), pullOriginal);
  assert.equal(f.read(ADDON), addonOriginal);
  assert.deepEqual(committedFiles(f.repo), [ADDON, CORE_PULL].sort());
  assertNoOldFolders(f);
});

test('[R72-31] with core.ignorecase true, the change is taken out of the tracked file in the other letter case', (t) => {
  const f = makeFixture(t);
  const original = f.read(PRE_PULL);
  f.edit(PRE_PULL, 40, 'Line 040 of pull-work, fixed.');
  const sha = f.commit('fix(pull-work): name the Card (C03)');
  f.move();
  git(f.repo, 'mv', 'core/skills/pull-work', 'core/skills/tmp-pull-work');
  git(f.repo, 'mv', 'core/skills/tmp-pull-work', 'core/skills/Pull-Work');
  git(f.repo, 'commit', '-m', 'refactor: change the letter case of the skill folder');
  git(f.repo, 'config', 'core.ignorecase', 'true');
  f.seed([cause('C03', changed(sha))]);
  const tracked = 'core/skills/Pull-Work/SKILL.md';
  const lowerTracked = () =>
    git(f.repo, 'ls-files').split(/\r?\n/).filter((p) => p.toLowerCase() === 'core/skills/pull-work/skill.md');
  assert.deepEqual(lowerTracked(), [tracked], 'fixture: one tracked path in the other letter case');
  const count = commitCount(f.repo);

  const res = f.run('fix-undo', 'C03');

  assertUndone(f, res, count, 'C03');
  assert.equal(f.read(tracked), original);
  assert.deepEqual(lowerTracked(), [tracked], 'no second file is added');
  assert.deepEqual(committedFiles(f.repo), [tracked]);
  assertNoOldFolders(f);
});

test('[R72-32] a later commit that replaced 80 lines far from line 40 leaves the other lines and takes line 40 out', (t) => {
  const f = makeFixture(t);
  const original = f.read(PRE_PULL);
  f.edit(PRE_PULL, 40, 'Line 040 of pull-work, fixed.');
  const sha = f.commit('fix(pull-work): name the Card (C03)');
  f.move();
  let later = f.read(CORE_PULL);
  for (let n = 1; n <= 100; n += 1) {
    if (n <= 30 || n > 50) later = setLine(later, n, `Rewritten ${String(n).padStart(3, '0')} of pull-work.`);
  }
  f.write(CORE_PULL, later);
  f.commit('feat(pull-work): rewrite the skill');
  f.seed([cause('C03', changed(sha))]);
  const count = commitCount(f.repo);

  const res = f.run('fix-undo', 'C03');

  assertUndone(f, res, count, 'C03');
  assert.equal(f.read(CORE_PULL), setLine(later, 40, original.split('\n')[39]));
  assert.deepEqual(committedFiles(f.repo), [CORE_PULL]);
  assertNoOldFolders(f);
});
