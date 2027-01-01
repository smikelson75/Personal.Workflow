// Acceptance tests for P63 S12: `oracle-edit.mjs` ends with the error of the system when a listed file cannot be
// found. The one file that is gone is the only fault of each run.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = join(repoRoot, 'core/skills/pull-work/scripts/oracle-edit.mjs');
const ORACLE = 'tests/calc';
const PATH_LOCKED = 'tests/calc/a.test.mjs';
const PATH_UNIT = 'tests/calc/unit/a.test.mjs';
const PATH_DRAFT = 'tests/calc/draft.test.mjs';
const PHASE_FILE = '.workflow/plans/calc/phase-04.md';
const SCOPES = ['fixture', 'regression', 'call', 'move'];

const text = (...rows) => `${rows.join('\n')}\n`;

const testCase = (id, title) => [`test('[${id}] ${title}', () => {`, '  assert.equal(1, 1);', '});'];
const testFile = (...cases) =>
  text("import assert from 'node:assert/strict';", "import { test } from 'node:test';", ...cases.flat());

const MOVED = testCase('R3-01', 'adds the items');
const STAYS = testCase('R3-02', 'keeps the rate');

// The Card of each scope: the lines after `Acceptance tests`, and the files next to the listed ones.
const CARDS = {
  fixture: { paths: [PATH_LOCKED, PATH_DRAFT], rows: [] },
  regression: { paths: [PATH_LOCKED, PATH_DRAFT], rows: ['- **Adds:** R3-05'] },
  call: {
    paths: [PATH_LOCKED, PATH_DRAFT],
    rows: ['- **Changed calls:**', '  - `src/total.mjs: total(items) -> total({ items, currency })`'],
  },
  move: {
    paths: [PATH_LOCKED, PATH_UNIT, PATH_DRAFT],
    rows: ['- **Moves:**', `  - ${PATH_LOCKED} -> ${PATH_UNIT}: moves R3-01; stays R3-02`],
  },
};

const phaseText = (scope) =>
  text(
    '# P04 - calc phase',
    '',
    '- **Outcome:** calc works',
    '- **Harness:**',
    '  - run: `acme-test run`',
    '  - tag: test title starts with `[R3-01]`',
    '  - assert: `^\\s*assert|\\btest\\(`',
    '',
    '## S01 - Repair the tests',
    '',
    '- **Kind:** test-fix',
    `- **Scope:** ${scope}`,
    `- **Acceptance tests:** ${CARDS[scope].paths.map((path) => `\`${path}\``).join(', ')}`,
    ...CARDS[scope].rows,
  );

// A `calc` repository in the standard lane with the tests locked, and one Card S01 of the given scope.
function withRepo(scope, fn) {
  const repo = tempRepo();
  try {
    repo.write(PATH_LOCKED, testFile(MOVED, STAYS));
    if (scope === 'move') repo.write(PATH_UNIT, testFile(MOVED));
    const sha = repo.commit('base');
    repo.write(
      '.workflow/plans/calc/plan.md',
      text('# Plan calc', '', '- Lane: standard', `- Tests locked: \`${sha}\``, `- Oracle: \`${ORACLE}\``),
    );
    repo.write(PHASE_FILE, phaseText(scope));
    repo.commit('plan');
    fn(repo);
  } finally {
    repo.cleanup();
  }
}

function run(repo, args, nodeArgs = []) {
  const res = spawnSync(process.execPath, [...nodeArgs, SCRIPT, ...args], { cwd: repo.dir, encoding: 'utf8' });
  return {
    status: res.status,
    stdout: res.stdout,
    stderr: res.stderr,
    note: `${args.join(' ')}\nstatus: ${res.status}\nstdout: ${res.stdout}\nstderr: ${res.stderr}`,
  };
}

function assertMissingFile(res, name, label) {
  const note = `${label}\n${res.note}`;
  assert.ok(res.stderr.includes('ENOENT'), note);
  assert.ok(res.stderr.includes(name), note);
  assert.ok(!res.stderr.includes('Cannot read properties'), note);
  assert.equal(res.stdout, '', note);
  assert.equal(res.status, 1, note);
}

// Runs `verb calc S01` while the newest phase file is a link to a missing target.
function assertMissingPhaseFile(verb) {
  withRepo('fixture', (repo) => {
    const phase = join(repo.dir, PHASE_FILE);
    rmSync(phase);
    symlinkSync(join(repo.dir, 'gone'), phase, 'junction');

    const res = run(repo, [verb, 'calc', 'S01']);

    assertMissingFile(res, 'phase-04.md', 'the phase file is a link to a missing target');
  });
}

// A Node preload that deletes the draft right after Git listed it for the Card's paths. The listing of the whole
// Oracle, which names `tests/calc` itself, comes earlier and keeps the file.
const preloadText = (file) => `const childProcess = require('node:child_process');
const { rmSync } = require('node:fs');
const { syncBuiltinESMExports } = require('node:module');

const original = childProcess.execFileSync;
childProcess.execFileSync = (command, args, options) => {
  const output = original(command, args, options);
  const others = args.includes('ls-files') && args.includes('--others') && !args.includes('--cached');
  if (others && !args.includes(${JSON.stringify(ORACLE)}) && output.split('\\0').includes(${JSON.stringify(PATH_DRAFT)})) {
    rmSync(${JSON.stringify(file)});
  }
  return output;
};
syncBuiltinESMExports();
`;

// The untracked draft of each scope; a move Card also has its moved case removed from the old file.
function writeDraft(repo, scope) {
  if (scope === 'regression') repo.write(PATH_DRAFT, testFile(testCase('R3-05', 'rejects a bad length')));
  else repo.write(PATH_DRAFT, text('export const items = [2, 3];'));
  if (scope === 'move') repo.write(PATH_LOCKED, testFile(STAYS));
}

// Runs `verb calc S01`, once per scope, while an untracked file is gone when the script reads it.
function assertMissingDraft(verb) {
  for (const scope of SCOPES) {
    withRepo(scope, (repo) => {
      writeDraft(repo, scope);
      const draft = join(repo.dir, PATH_DRAFT);
      const preloadDir = mkdtempSync(join(tmpdir(), 'wfcore-preload-'));
      try {
        const preload = join(preloadDir, 'remove-draft.cjs');
        writeFileSync(preload, preloadText(draft));

        const res = run(repo, [verb, 'calc', 'S01'], ['-r', preload]);

        assertMissingFile(res, 'draft.test.mjs', `Scope: ${scope}`);
        assert.ok(!existsSync(draft), `Scope: ${scope}: the draft was not deleted\n${res.note}`);
      } finally {
        rmSync(preloadDir, { recursive: true, force: true });
      }
    });
  }
}

test('[R147-119] check ends with the error of the system when the phase file cannot be found', () => {
  assertMissingPhaseFile('check');
});

test('[R147-120] retry ends with the error of the system when the phase file cannot be found', () => {
  assertMissingPhaseFile('retry');
});

test('[R147-121] check ends with the error of the system when a listed untracked file cannot be found', () => {
  assertMissingDraft('check');
});

test('[R147-122] retry ends with the error of the system when a listed untracked file cannot be found', () => {
  assertMissingDraft('retry');
});
