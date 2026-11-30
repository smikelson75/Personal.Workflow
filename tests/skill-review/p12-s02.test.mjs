import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';

const CLI = resolve(import.meta.dirname, '..', '..', '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const USAGE_LINE = 'skill-review failed: usage: skill-review <command>\n';
const NOW = '2026-11-30T12:00:00Z';
const PART_FILE = '.github/skills/pull-work/SKILL.md';
const PART_TEXT = '---\nname: pull-work\ndescription: Pull the next work item.\n---\n\n# Pull work\n';
const FIXED_TEXT = `${PART_TEXT}\nAsk before rewriting.\n`;

function write(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

function git(cwd, ...args) {
  const res = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(res.status, 0, `fixture: git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout.trim();
}

function commitAll(dir, message) {
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', message);
}

function repo(dir, files) {
  mkdirSync(dir, { recursive: true });
  git(dir, 'init', '-q', '-b', 'main');
  git(dir, 'config', 'user.name', 'Fixture');
  git(dir, 'config', 'user.email', 'fixture@example.invalid');
  git(dir, 'config', 'commit.gpgsign', 'false');
  git(dir, 'config', 'core.autocrlf', 'false');
  git(dir, 'config', 'core.hooksPath', '.git/hooks');
  for (const [rel, text] of Object.entries(files)) write(join(dir, rel), text);
  commitAll(dir, 'chore: fixture');
}

// A format 1 Review Record: the layout the retired commands act on, so a route that survives
// finds an Observation it can list, mark, or undo.
function reviewRecord(observation) {
  const record = {
    format: 1,
    conversations: {},
    handoffs: [],
    observations: [
      {
        id: 'O01',
        part: 'pull-work',
        kind: 'rule adherence',
        label: null,
        side: null,
        area: null,
        outcome: 'part change',
        cause: null,
        model: null,
        fixType: 'clarified rule',
        fixReason: 'A check cannot find this.',
        description: 'The skill rewrote the file without a question.',
        cases: 2,
        chances: 0,
        follows: null,
        ...observation,
      },
    ],
    installs: [],
    nextObservation: 2,
  };
  return `${JSON.stringify(record, null, 2)}\n`;
}

// A fake Personal.Workflow repo (all stubs) and a Home Repo, both clean, in one temporary folder.
// `fixed`: O01 is changed by a real commit. `edit`: an uncommitted edit of the Part file is pending.
function sandbox(t, { fixed = false, edit = false } = {}) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'p12-s02-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));

  const pw = join(root, 'Personal.Workflow');
  repo(pw, {
    'README.md': '# Personal.Workflow\n',
    [PART_FILE]: PART_TEXT,
    'scripts/update-home.mjs': "process.stdout.write('Workflow version: 3f9a2c1 -> 7e8d9f0\\n');\n",
    'language-addons/node/harness/SKILL.md': '---\nname: harness\ndescription: Node harness.\n---\n\n# Harness\n',
    '.github/tools/workflow-check/bin/workflow-check.mjs': 'process.exit(0);\n',
    'tests/stub.test.mjs': "import test from 'node:test';\n\ntest('stub', () => {});\n",
  });

  let changeCommit = null;
  if (fixed) {
    write(join(pw, PART_FILE), FIXED_TEXT);
    commitAll(pw, 'fix(pull-work): ask before rewriting (O01)');
    changeCommit = git(pw, 'rev-parse', '--short=7', 'HEAD');
  }
  if (edit) write(join(pw, PART_FILE), FIXED_TEXT);

  const home = join(root, 'home');
  repo(home, {
    '.claude/skills/pull-work/SKILL.md': PART_TEXT,
    'skill-review/review-record.json': reviewRecord({
      state: fixed ? 'changed' : 'confirmed',
      changeCommit,
    }),
  });

  return { root, pw, home };
}

function run(box, args) {
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (key.toUpperCase() === 'WORKFLOW_HOME') delete env[key];
  }
  delete env.NODE_TEST_CONTEXT;
  env.WORKFLOW_HOME = box.home;
  env.TZ = 'UTC';
  env.SKILL_REVIEW_NOW = NOW;
  const res = spawnSync(process.execPath, [CLI, ...args], { cwd: box.pw, env, encoding: 'utf8' });
  return { code: res.status, stdout: res.stdout.replace(/\r\n/g, '\n'), stderr: res.stderr };
}

// Every folder and file under the sandbox (git internals left out) with file contents,
// plus each repo's HEAD, refs, and working tree status.
function snapshot(box) {
  const entries = {};
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.name === '.git') continue;
      const path = join(dir, e.name);
      const key = relative(box.root, path).replaceAll('\\', '/');
      if (e.isDirectory()) {
        entries[`${key}/`] = null;
        walk(path);
      } else entries[key] = readFileSync(path, 'utf8');
    }
  };
  walk(box.root);
  const state = (dir) => ({
    head: git(dir, 'rev-parse', 'HEAD'),
    refs: git(dir, 'for-each-ref'),
    status: git(dir, 'status', '--porcelain', '--untracked-files=all'),
  });
  return { entries, pw: state(box.pw), home: state(box.home) };
}

test('[R68-07] each retired apply-flow command prints the usage failure, exits 1, and changes no repo', (t) => {
  const cases = [
    { args: ['mark-changed', 'O01', 'abc1234'] },
    { args: ['apply-list'] },
    { args: ['apply-check', 'O01'], fixture: { edit: true } },
    { args: ['apply-finish'] },
    { args: ['undo-check', 'O01'], fixture: { fixed: true } },
    { args: ['undo', 'O01'], fixture: { fixed: true } },
  ];

  for (const { args, fixture } of cases) {
    const command = args.join(' ');
    const box = sandbox(t, fixture);
    const before = snapshot(box);

    const res = run(box, args);

    assert.equal(res.stdout, USAGE_LINE, `${command}: stdout (stderr: ${res.stderr})`);
    assert.equal(res.code, 1, `${command}: exit code`);
    assert.deepEqual(snapshot(box), before, `${command}: a repo changed`);
  }
});
