import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { lines, repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = 'core/skills/pull-work/scripts/mutation-round.mjs';
const SKILL = 'core/skills/pull-work/SKILL.md';
const PLAN = '.workflow/plans/calc/plan.md';
const PHASE = '.workflow/plans/calc/phase-01.md';
const SUITE = 'tests/unit/total.test.mjs';
const SUITE_TEXT = "import { test } from 'node:test';\ntest('total', () => {});\n";
const ID = 'src/total.mjs:2:3:Cond';
const CHANGED = 'Changed during the mutation run:';

const git = (dir, ...args) => {
  const res = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: dir, encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr);
  return res.stdout;
};

const survivors = {
  files: ['src/total.mjs'],
  unitSuites: [SUITE],
  counts: { killed: 1, survived: 1 },
  survivors: [{ id: ID, file: 'src/total.mjs', line: 2, mutator: 'Cond', status: 'survived', diff: 'n - 1' }],
  cause: null,
};

// A clean repo at `gate P01`; `gate(status, payload, notes)` sets what the next gate run prints and whether it writes notes.md.
function withRound(fn) {
  const repo = tempRepo();
  // Every file added after this commit holds only changed lines.
  const emptyBase = repo.commit('empty');
  const ext = mkdtempSync(join(tmpdir(), 'wfcore-p34-s05-'));
  const response = join(ext, 'response.json');
  try {
    repo.write('.gitignore', 'reports/\n');
    repo.write(['AGENTS', 'md'].join('.'), '# Calc\nStack: fake-stack\n');
    repo.write('src/total.mjs', 'export function total(n) {\n  return n + 1;\n}\n');
    repo.write(SUITE, SUITE_TEXT);
    const base = repo.commit('base');
    repo.write(
      PLAN,
      [
        '# Calc plan', '', '- Lane: standard', '- Next: gate P01', `- Tests locked: \`${base}\``,
        '- Oracle: `tests/acceptance`', `- Phase base: \`${emptyBase}\``, '', '## P01 slices', '',
        '| # | Slice | Status |', '|---|-------|--------|', '| S01 | Total | completed |', '',
      ].join('\n'),
    );
    repo.write(
      PHASE,
      [
        '# P01 - Totals', '', '- **Gate:**', '  - suite: `node --test "tests/unit/*.test.mjs"`',
        '  - mutation: fake-mut (fake-stack)', '', '## S01 - Total', '', '- **Kind:** build', '',
      ].join('\n'),
    );
    repo.write('mutation.workflow.json', '{"addon": "fake-mut"}\n');
    repo.write('.github/skills/fake-mut/SKILL.md', '# fake-mut\n\n- **Mutation stack:** fake-stack\n');
    repo.write(
      '.github/skills/fake-mut/scripts/mutation-gate.mjs',
      [
        "import { readFileSync, writeFileSync } from 'node:fs';",
        "const spec = JSON.parse(readFileSync(process.env.GATE_RESPONSE_FILE, 'utf8'));",
        "if (spec.notes) writeFileSync('notes.md', 'mine\\n');",
        'console.log(JSON.stringify(spec.payload));',
        'process.exitCode = spec.status;',
        '',
      ].join('\n'),
    );
    repo.commit('plan');
    const env = { ...process.env, GATE_RESPONSE_FILE: response };
    delete env.WORKFLOW_HOME;
    fn({
      dir: repo.dir,
      write: repo.write,
      gate: (status, payload, notes = false) => writeFileSync(response, JSON.stringify({ status, payload, notes })),
      round(verb, ...rest) {
        const res = spawnSync(process.execPath, [join(repoRoot, SCRIPT), verb, 'calc', 'P01', ...rest], {
          cwd: repo.dir,
          encoding: 'utf8',
          env,
        });
        return { status: res.status, lines: res.stdout.trimEnd().split(/\r?\n/), stderr: res.stderr };
      },
      text: (path) => readFileSync(join(repo.dir, path), 'utf8'),
      head: (path) => git(repo.dir, 'show', `HEAD:${path}`),
    });
  } finally {
    repo.cleanup();
    rmSync(ext, { recursive: true, force: true });
  }
}

// Another session's nested repository with one commit, or with none.
function nest(fx, path, committed = true) {
  fx.write(`${path}/a.txt`, 'work\n');
  git(fx.dir, 'init', '-q', path);
  if (!committed) return;
  git(join(fx.dir, path), 'add', '-A');
  git(join(fx.dir, path), 'commit', '-q', '-m', 'work');
}

test('[R127-20] a file created during a fix-round rerun survives the stop, and every round change is reverted', () => {
  withRound((fx) => {
    fx.gate(2, survivors);
    assert.equal(fx.round('open').status, 3);
    fx.write(SUITE, `${SUITE_TEXT}test('more', () => {});\n`);
    fx.gate(0, { ...survivors, survivors: [], counts: { killed: 2, survived: 0 } }, true);
    assert.equal(fx.round('check').status, 4);
    const res = fx.round('verdict');
    assert.equal(res.status, 1, res.stderr);
    assert.deepEqual(res.lines.slice(-3), [
      `${CHANGED} notes.md`,
      'If another session made these changes, commit or move them, then rerun /pull-work calc.',
      'Continue: run /fake-mut in a fresh Conversation.',
    ]);
    for (const path of [SUITE, PLAN, PHASE]) assert.equal(fx.text(path), fx.head(path), path);
    assert.equal(fx.text('notes.md'), 'mine\n');
    assert.equal(git(fx.dir, 'status', '--porcelain'), '?? notes.md\n');
  });
});

test('[R127-21] a stop on the first gate run leaves files that were already there', () => {
  withRound((fx) => {
    fx.write('notes.md', 'mine\n');
    nest(fx, '.worktrees/fix');
    fx.gate(1, { ...survivors, survivors: [], cause: 'tool is missing' });
    const res = fx.round('open');
    assert.equal(res.status, 1, res.stderr);
    assert.ok(res.lines.every((line) => !line.startsWith(CHANGED)), res.lines.join('\n'));
    assert.equal(fx.text('notes.md'), 'mine\n');
    assert.equal(fx.text('.worktrees/fix/a.txt'), 'work\n');
  });
});

test('[R128-21] a failed rerun reverts the unit suites and keeps paths that appeared while the reviewer worked', () => {
  withRound((fx) => {
    fx.gate(2, survivors);
    assert.equal(fx.round('open').status, 3);
    fx.write(SUITE, `${SUITE_TEXT}test('more', () => {});\n`);
    assert.equal(fx.round('check').status, 4);
    fx.write('notes.md', 'mine\n');
    nest(fx, '.worktrees/fix');
    fx.gate(1, { ...survivors, survivors: [], cause: 'tool crashed' });
    const res = fx.round('verdict');
    assert.equal(res.status, 0, res.stderr);
    assert.equal(res.lines[0], "Mutation rerun failed: tool crashed - the round's tests were reverted");
    assert.equal(fx.text(SUITE), SUITE_TEXT);
    assert.equal(fx.text('notes.md'), 'mine\n');
    assert.equal(fx.text('.worktrees/fix/a.txt'), 'work\n');
    assert.equal(git(join(fx.dir, '.worktrees/fix'), 'log', '--format=%s'), 'work\n');
  });
});

test('[R128-22] a nested repository made while a fix Card runs is kept, and a stray file beside it still fails the round', () => {
  for (const committed of [true, false]) {
    withRound((fx) => {
      fx.gate(2, survivors);
      assert.equal(fx.round('open').status, 3);
      nest(fx, '.worktrees/fix', committed);
      fx.write('src/total.mjs', 'export const total = 0;\n');
      const res = fx.round('check');
      assert.equal(res.status, 0, res.stderr);
      assert.equal(res.lines[0], 'Mutation round over: changed src/total.mjs outside unitSuites');
      assert.match(fx.text(PHASE), /round over - changed src\/total\.mjs outside unitSuites/);
      assert.equal(fx.text('src/total.mjs'), fx.head('src/total.mjs'));
      assert.equal(fx.text('.worktrees/fix/a.txt'), 'work\n');
    });
  }
});

test('[R127-22] pull-work leaves the named paths in place at Gate step 1, at fix-round Exit 1, and in its clean handoff', () => {
  const text = lines(SKILL);
  const rounds = text.indexOf('## Mutation Fix Rounds');
  const marked = (line) => line?.includes(`\`${CHANGED}\``);
  assert.ok(marked(text.find((line) => line.startsWith('1. mutation'))), 'Gate step 1');
  assert.ok(marked(text.slice(rounds).find((line) => line.startsWith('- Exit 1: '))), 'fix-round Exit 1');
  assert.ok(marked(text.find((line) => line.startsWith('Clean handoff: '))), 'Clean handoff');
});

test('[R127-23] a Waiver File made during the first gate run survives the stop when no fix round exists', () => {
  withRound((fx) => {
    const waivers = '.workflow/mutation-waivers.json';
    const log = 'reports/mutation.log';
    const payload = { files: [], unitSuites: [], counts: { killed: 0, survived: 0 }, survivors: [], cause: null, log };
    fx.write(
      '.github/skills/fake-mut/scripts/mutation-gate.mjs',
      [
        "import { mkdirSync, writeFileSync } from 'node:fs';",
        "mkdirSync('reports', { recursive: true });",
        `writeFileSync('${log}', 'run\\n');`,
        `writeFileSync('${waivers}', '{"waivers": []}\\n');`,
        `console.log(JSON.stringify(${JSON.stringify(payload)}));`,
        '',
      ].join('\n'),
    );
    git(fx.dir, 'commit', '-q', '-a', '-m', 'gate script');
    assert.equal(git(fx.dir, 'status', '--porcelain'), '');
    const res = fx.round('open');
    assert.equal(res.status, 1, res.stderr);
    assert.deepEqual(res.lines, [
      'Mutation stopped: gate script broke the Mutation Contract - run changed the working tree',
      `Log: ${log}`,
      `${CHANGED} ${waivers}`,
      'If another session made these changes, commit or move them, then rerun /pull-work calc.',
      'Continue: run /fake-mut in a fresh Conversation.',
    ]);
    assert.equal(git(fx.dir, 'status', '--porcelain'), `?? ${waivers}\n`);
    assert.equal(fx.text(waivers), '{"waivers": []}\n');
    for (const path of [PLAN, PHASE]) assert.equal(fx.text(path), fx.head(path), path);
  });
});

test('[R127-24] a breach on the rerun reverts a bracketed Files path and keeps the edit in a file that the path matches as a glob', () => {
  withRound((fx) => {
    const own = 'tests/[id]/page.test.mjs';
    const other = 'tests/d/page.test.mjs';
    const edited = `${SUITE_TEXT}test('more', () => {});\n`;
    fx.write(own, SUITE_TEXT);
    fx.write(other, SUITE_TEXT);
    git(fx.dir, 'add', '-A');
    git(fx.dir, 'commit', '-q', '-m', 'suites');
    // Another session's edit, there before the round opens, so the round does not count it as its own change.
    fx.write(other, edited);
    fx.gate(2, { ...survivors, unitSuites: [own] });
    const opened = fx.round('open');
    assert.equal(opened.status, 3, opened.stderr);
    assert.ok(fx.text(PHASE).includes(`- **Files:** edit \`${own}\``), fx.text(PHASE));
    fx.write(own, edited);
    assert.equal(fx.round('check').status, 4);
    fx.gate(3, survivors);
    const res = fx.round('verdict');
    assert.equal(res.status, 1, `${res.lines.join('\n')}\n${res.stderr}`);
    assert.equal(fx.text(own), fx.head(own), own);
    assert.equal(fx.text(other), edited, other);
  });
});

test('[R127-25] pull-work keeps the paths the mutation rounds did not change after a transition commits', () => {
  const start = "Once a transition's commits are done";
  const line = lines(SKILL).find((text) => text.includes(start)) ?? '';
  const rule = line.slice(line.indexOf(start));
  assert.ok(line.includes(start), 'post-commit rule');
  assert.ok(rule.includes(`\`${CHANGED}\``), rule);
  assert.match(rule, /rounds did not change/);
});

test('[R127-26] pull-work excepts after a transition commits only the paths the mutation step leaves in place', () => {
  const start = "Once a transition's commits are done";
  const line = lines(SKILL).find((text) => text.includes(start)) ?? '';
  const rule = line.slice(line.indexOf(start));
  assert.ok(line.includes(start), 'post-commit rule');
  assert.match(rule, /mutation step leaves in place/);
});

test('[R127-27] pull-work excepts in its clean handoff only the paths the mutation step leaves in place', () => {
  const line = lines(SKILL).find((text) => text.startsWith('Clean handoff: '));
  assert.ok(line, 'Clean handoff');
  assert.match(line, /mutation step leaves in place/);
});
