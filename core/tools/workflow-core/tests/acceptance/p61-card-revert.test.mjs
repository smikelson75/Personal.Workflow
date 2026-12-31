// P61: a Card revert keeps the file that it restores when a rename changed only the case of its name.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const CARD_CHECK = join(repoRoot, 'core/skills/pull-work/scripts/card-check.mjs');

const PLAN = [
  '# calc plan',
  '',
  '- Lane: standard',
  '- Next: S01',
  '- Oracle: `tests/calc`',
  '',
  '## P04 slices',
  '',
  '| ID | Title | Status |',
  '| --- | --- | --- |',
  '| S01 | First slice | in progress |',
  '',
].join('\n');

const PHASE = [
  '# P04 - Totals',
  '',
  '## S01 - First slice',
  '',
  '- **Kind:** build',
  '- **Goal:** First slice',
  '- **Depends on:** none',
  '- **Files:** edit `src/Low.mjs`',
  '',
].join('\n');

const AT_HEAD = 'export const low = 1;\n';

test('[R99-37] a Card revert keeps a file that was renamed only in case and fully rewritten', () => {
  const repo = tempRepo();
  const git = (...args) => {
    const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
    assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
    return res.stdout;
  };
  try {
    git('config', 'core.ignorecase', 'true');
    repo.write('.workflow/plans/calc/plan.md', PLAN);
    repo.write('.workflow/plans/calc/phase-04.md', PHASE);
    repo.write('src/Low.mjs', AT_HEAD);
    repo.commit('base');
    git('mv', '--', 'src/Low.mjs', 'src/low.mjs');
    repo.write('src/low.mjs', Array.from({ length: 12 }, (_, i) => `export const rewritten${i} = ${i};\n`).join(''));
    git('add', '--', 'src/low.mjs');
    assert.equal(
      git('diff', '--cached', '--name-status', '-M', 'HEAD'),
      'D\tsrc/Low.mjs\nA\tsrc/low.mjs\n',
      'fixture: Git lists a delete and an add, not a rename',
    );
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;
    delete env.WORKFLOW_HOME;

    const res = spawnSync(process.execPath, [CARD_CHECK, 'calc', 'S01', '--revert'], {
      cwd: repo.dir,
      encoding: 'utf8',
      env,
    });

    const note = `status ${res.status}\n${res.stdout}\n${res.stderr}`;
    assert.equal(res.status, 0, note);
    assert.equal(res.stdout, 'reverted: src/Low.mjs\nreverted: src/low.mjs\n', note);
    assert.equal(git('status', '--porcelain', '--untracked-files=all'), '');
    assert.equal(existsSync(join(repo.dir, 'src/Low.mjs')), true, 'src/Low.mjs is missing on disk');
    assert.equal(readFileSync(join(repo.dir, 'src/Low.mjs'), 'utf8'), AT_HEAD);
  } finally {
    repo.cleanup();
  }
});

// 12 lines that differ per name, so Git pairs a rename only with the same name's text.
const body = (name) => Array.from({ length: 12 }, (_, i) => `export const ${name}${i} = '${name} ${i}';\n`).join('');

const TWO_PLAN = [
  '# calc plan',
  '',
  '- Lane: standard',
  '- Next: S01',
  '- Oracle: `tests/calc`',
  '',
  '## P04 slices',
  '',
  '| ID | Title | Status |',
  '| --- | --- | --- |',
  '| S01 | First slice | in progress |',
  '| S02 | Second slice | in progress |',
  '',
].join('\n');

const TWO_PHASE = [
  PHASE,
  '## S02 - Second slice',
  '',
  '- **Kind:** build',
  '- **Goal:** Second slice',
  '- **Depends on:** none',
  '- **Files:** edit `src/z.mjs`',
  '',
].join('\n');

// Commits `head`, applies `change`, checks the fixture's status, runs the revert of S01, checks its exit code and
// `reverted:` lines, then hands the repository to `after`.
function revertCase({ plan = PLAN, phase = PHASE, head, change, status, reverted, after }) {
  const repo = tempRepo();
  const git = (...args) => {
    const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
    assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
    return res.stdout;
  };
  const gitStatus = () => git('status', '--porcelain', '--untracked-files=all');
  const holds = (path, text) => {
    assert.equal(existsSync(join(repo.dir, path)), true, `${path} is missing on disk`);
    assert.equal(readFileSync(join(repo.dir, path), 'utf8'), text, `${path} has another text`);
  };
  try {
    git('config', 'core.ignorecase', 'true');
    repo.write('.workflow/plans/calc/plan.md', plan);
    repo.write('.workflow/plans/calc/phase-04.md', phase);
    for (const [path, text] of Object.entries(head)) repo.write(path, text);
    repo.commit('base');
    change({ git, write: repo.write });
    assert.equal(gitStatus(), status, 'fixture: git status before the revert');
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;
    delete env.WORKFLOW_HOME;

    const res = spawnSync(process.execPath, [CARD_CHECK, 'calc', 'S01', '--revert'], {
      cwd: repo.dir,
      encoding: 'utf8',
      env,
    });

    const note = `status ${res.status}\n${res.stdout}\n${res.stderr}`;
    assert.equal(res.status, 0, note);
    assert.equal(res.stdout, reverted.map((path) => `reverted: ${path}\n`).join(''), note);
    after({ holds, gitStatus });
  } finally {
    repo.cleanup();
  }
}

test('[R99-38] a Card revert keeps a renamed file when an untracked file holds a case variant of its name', () => {
  revertCase({
    head: { 'src/Low.mjs': body('low') },
    change: ({ git, write }) => {
      git('mv', '--', 'src/Low.mjs', 'src/other.mjs');
      write('src/low.mjs', body('unrelated'));
    },
    status: 'R  src/Low.mjs -> src/other.mjs\n?? src/low.mjs\n',
    reverted: ['src/Low.mjs', 'src/low.mjs', 'src/other.mjs'],
    after: ({ holds, gitStatus }) => {
      holds('src/Low.mjs', body('low'));
      assert.equal(gitStatus(), '');
    },
  });
});

test('[R99-39] a Card revert keeps a renamed file when a staged new file holds a case variant of its name', () => {
  revertCase({
    head: { 'src/Low.mjs': body('low') },
    change: ({ git, write }) => {
      git('mv', '--', 'src/Low.mjs', 'src/a.mjs');
      write('src/low.mjs', body('unrelated'));
      git('add', '--', 'src/low.mjs');
    },
    status: 'R  src/Low.mjs -> src/a.mjs\nA  src/low.mjs\n',
    reverted: ['src/Low.mjs', 'src/a.mjs', 'src/low.mjs'],
    after: ({ holds, gitStatus }) => {
      holds('src/Low.mjs', body('low'));
      assert.equal(gitStatus(), '');
    },
  });
});

test('[R99-40] a Card revert keeps a file moved into the plan folder when a new file holds a case variant', () => {
  revertCase({
    head: { 'src/Low.mjs': body('low') },
    change: ({ git, write }) => {
      git('mv', '--', 'src/Low.mjs', '.workflow/plans/calc/note.md');
      write('src/low.mjs', body('unrelated'));
    },
    status: 'R  src/Low.mjs -> .workflow/plans/calc/note.md\n?? src/low.mjs\n',
    reverted: ['src/Low.mjs', 'src/low.mjs'],
    after: ({ holds, gitStatus }) => {
      holds('src/Low.mjs', body('low'));
      assert.equal(gitStatus(), 'A  .workflow/plans/calc/note.md\n');
    },
  });
});

test('[R99-41] a Card revert keeps both files when one is renamed to a case variant of the other one', () => {
  revertCase({
    head: { 'src/Low.mjs': body('low'), 'src/b.mjs': body('bee') },
    change: ({ git }) => {
      git('mv', '--', 'src/Low.mjs', 'src/a.mjs');
      git('mv', '--', 'src/b.mjs', 'src/low.mjs');
    },
    status: 'R  src/Low.mjs -> src/a.mjs\nR  src/b.mjs -> src/low.mjs\n',
    reverted: ['src/Low.mjs', 'src/a.mjs', 'src/b.mjs', 'src/low.mjs'],
    after: ({ holds, gitStatus }) => {
      holds('src/Low.mjs', body('low'));
      holds('src/b.mjs', body('bee'));
      assert.equal(gitStatus(), '');
    },
  });
});

test('[R99-42] a Card revert keeps a file of a renamed folder when a new file is in a case variant of the folder', () => {
  revertCase({
    head: { 'src/Sub/a.mjs': body('sub') },
    change: ({ git, write }) => {
      git('mv', '--', 'src/Sub', 'src/other');
      write('src/sub/a.mjs', body('unrelated'));
    },
    status: 'R  src/Sub/a.mjs -> src/other/a.mjs\n?? src/sub/a.mjs\n',
    reverted: ['src/Sub/a.mjs', 'src/other/a.mjs', 'src/sub/a.mjs'],
    after: ({ holds, gitStatus }) => {
      holds('src/Sub/a.mjs', body('sub'));
      assert.equal(gitStatus(), '');
    },
  });
});

test("[R99-43] a Card revert keeps its file when another running Card's file is renamed to a case variant", () => {
  revertCase({
    plan: TWO_PLAN,
    phase: TWO_PHASE,
    head: { 'src/Low.mjs': body('low'), 'src/z.mjs': body('zed') },
    change: ({ git, write }) => {
      git('mv', '--', 'src/Low.mjs', 'src/a.mjs');
      git('mv', '--', 'src/z.mjs', 'src/low.mjs');
      write('src/low.mjs', `${body('zed')}export const appended = 1;\n`);
    },
    status: 'R  src/Low.mjs -> src/a.mjs\nRM src/z.mjs -> src/low.mjs\n',
    reverted: ['src/Low.mjs', 'src/a.mjs', 'src/low.mjs'],
    after: ({ holds, gitStatus }) => {
      holds('src/Low.mjs', body('low'));
      holds('src/z.mjs', `${body('zed')}export const appended = 1;\n`);
      assert.equal(gitStatus(), ' M src/z.mjs\n');
    },
  });
});

// The text of S01's own file, and of a file that a case adds after the commit.
const OWN = body('own');
const CHANGED = body('changed');
const FRESH = body('fresh');

// A phase in which S01 edits `src/own.mjs` and, when `second` lists any path, S02 edits those paths.
function phaseOf(second) {
  const card = (id, paths) =>
    [
      `## ${id} - Slice ${id}`,
      '',
      '- **Kind:** build',
      `- **Goal:** Slice ${id}`,
      '- **Depends on:** none',
      `- **Files:** ${paths.map((path) => `edit \`${path}\``).join('; ')}`,
      '',
    ].join('\n');
  const cards = [card('S01', ['src/own.mjs'])];
  if (second.length > 0) cards.push(card('S02', second));
  return ['# P04 - Totals', '', ...cards].join('\n');
}

// Commits `head` and `src/own.mjs`, applies `change`, checks the fixture's status when the case states one, runs the
// revert of S01, checks its exit code, empty stderr, and exact output, then hands the repository to `after`.
function heldCase({ second = [], head = {}, change, status, reverted, left = [], after }) {
  const repo = tempRepo();
  const at = (path) => join(repo.dir, path);
  const git = (...args) => {
    const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
    assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
    return res.stdout;
  };
  const gitStatus = () => git('status', '--porcelain', '--untracked-files=all');
  const holds = (path, text) => {
    assert.equal(existsSync(at(path)), true, `${path} is missing on disk`);
    assert.equal(statSync(at(path)).isFile(), true, `${path} is not a file`);
    assert.equal(readFileSync(at(path), 'utf8'), text, `${path} has another text`);
  };
  const gone = (path) => assert.equal(existsSync(at(path)), false, `${path} is still on disk`);
  const names = (path) => readdirSync(at(path)).sort();
  const remove = (path) => rmSync(at(path), { recursive: true, force: true });
  const mkdir = (path) => mkdirSync(at(path));
  const rename = (from, to) => renameSync(at(from), at(to));
  try {
    git('config', 'core.ignorecase', 'true');
    repo.write('.workflow/plans/calc/plan.md', second.length > 0 ? TWO_PLAN : PLAN);
    repo.write('.workflow/plans/calc/phase-04.md', phaseOf(second));
    for (const [path, text] of Object.entries({ 'src/own.mjs': OWN, ...head })) repo.write(path, text);
    repo.commit('base');
    change({ git, write: repo.write, remove, mkdir, rename });
    if (status !== undefined) assert.equal(gitStatus(), status, 'fixture: git status before the revert');
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;
    delete env.WORKFLOW_HOME;

    const res = spawnSync(process.execPath, [CARD_CHECK, 'calc', 'S01', '--revert'], {
      cwd: repo.dir,
      encoding: 'utf8',
      env,
    });

    const note = `status ${res.status}\n${res.stdout}\n${res.stderr}`;
    assert.equal(res.status, left.length > 0 ? 1 : 0, note);
    const expected = [...reverted.map((path) => `reverted: ${path}`), ...left.map((path) => `Left in place: ${path}`)];
    assert.equal(res.stdout, expected.map((line) => `${line}\n`).join(''), note);
    assert.equal(res.stderr, '', note);
    after({ holds, gone, names, gitStatus });
  } finally {
    repo.cleanup();
  }
}

test("[R99-44] a Card revert keeps another running Card's edited file that was renamed to a case variant", () => {
  const edited = `${body('bee')}export const appended = 1;\n`;
  heldCase({
    second: ['src/Low.mjs', 'src/b.mjs'],
    head: { 'src/Low.mjs': body('low'), 'src/b.mjs': body('bee') },
    change: ({ git, write }) => {
      git('mv', '--', 'src/Low.mjs', 'src/a.mjs');
      git('mv', '--', 'src/b.mjs', 'src/low.mjs');
      write('src/low.mjs', edited);
    },
    status: 'R  src/Low.mjs -> src/a.mjs\nRM src/b.mjs -> src/low.mjs\n',
    reverted: ['src/a.mjs'],
    after: ({ holds, gone }) => {
      holds('src/low.mjs', edited);
      gone('src/a.mjs');
    },
  });
});

test("[R99-45] a Card revert keeps a new file that stands where another running Card's renamed file was", () => {
  heldCase({
    second: ['src/z.mjs'],
    head: { 'src/z.mjs': body('zed') },
    change: ({ git, write }) => {
      git('mv', '--', 'src/z.mjs', 'src/a.mjs');
      write('src/z.mjs', FRESH);
    },
    status: 'R  src/z.mjs -> src/a.mjs\n?? src/z.mjs\n',
    reverted: ['src/a.mjs'],
    after: ({ holds, gitStatus }) => {
      holds('src/z.mjs', FRESH);
      assert.equal(gitStatus(), ' M src/z.mjs\n');
    },
  });
});

test("[R99-46] a Card revert finishes when the folder of another running Card's file was moved away", () => {
  heldCase({
    second: ['lib/z.mjs'],
    head: { 'lib/z.mjs': body('zed') },
    change: ({ git, write }) => {
      git('mv', '--', 'lib', 'src/lib');
      write('src/own.mjs', CHANGED);
      write('src/new.mjs', FRESH);
    },
    status: 'R  lib/z.mjs -> src/lib/z.mjs\n M src/own.mjs\n?? src/new.mjs\n',
    reverted: ['src/lib/z.mjs', 'src/new.mjs', 'src/own.mjs'],
    after: ({ holds, gitStatus }) => {
      holds('lib/z.mjs', body('zed'));
      holds('src/own.mjs', OWN);
      assert.equal(gitStatus(), '');
    },
  });
});

test('[R99-47] a Card revert finishes when a folder of the plan folder was moved away', () => {
  heldCase({
    head: { '.workflow/plans/calc/notes/t.md': body('note') },
    change: ({ git, write }) => {
      git('mv', '--', '.workflow/plans/calc/notes', 'src/notes');
      write('src/own.mjs', CHANGED);
    },
    reverted: ['src/notes/t.md', 'src/own.mjs'],
    after: ({ holds, gitStatus }) => {
      holds('.workflow/plans/calc/notes/t.md', body('note'));
      holds('src/own.mjs', OWN);
      assert.equal(gitStatus(), '');
    },
  });
});

test("[R99-48] a Card revert finishes when a new file stands where another running Card's folder was", () => {
  heldCase({
    second: ['lib/z.mjs'],
    head: { 'lib/z.mjs': body('zed') },
    change: ({ git, write, remove }) => {
      git('mv', '--', 'lib/z.mjs', 'src/z.mjs');
      remove('lib');
      write('lib', FRESH);
    },
    status: 'R  lib/z.mjs -> src/z.mjs\n?? lib\n',
    reverted: ['lib', 'src/z.mjs'],
    after: ({ holds, gitStatus }) => {
      holds('lib/z.mjs', body('zed'));
      assert.equal(gitStatus(), '');
    },
  });
});

test("[R99-49] a Card revert puts another running Card's file back when a new folder holds its name", () => {
  heldCase({
    second: ['src/z'],
    head: { 'src/z': body('zed') },
    change: ({ git, write }) => {
      git('mv', '--', 'src/z', 'src/a');
      write('src/z/new.mjs', FRESH);
    },
    status: 'R  src/z -> src/a\n?? src/z/new.mjs\n',
    reverted: ['src/a', 'src/z/new.mjs'],
    after: ({ holds, gitStatus }) => {
      holds('src/z', body('zed'));
      assert.equal(gitStatus(), '');
    },
  });
});

test("[R99-50] a Card revert puts another running Card's file back from inside a folder of its name", () => {
  heldCase({
    second: ['src/z'],
    head: { 'src/z': body('zed') },
    change: ({ git, mkdir }) => {
      git('mv', '--', 'src/z', 'src/t');
      mkdir('src/z');
      git('mv', '--', 'src/t', 'src/z/index');
    },
    status: 'R  src/z -> src/z/index\n',
    reverted: ['src/z/index'],
    after: ({ holds, gitStatus }) => {
      holds('src/z', body('zed'));
      assert.equal(gitStatus(), '');
    },
  });
});

test("[R99-51] a Card revert puts back two files of another running Card when one is in the other's place", () => {
  heldCase({
    second: ['src/z', 'src/b'],
    head: { 'src/z': body('zed'), 'src/b': body('bee') },
    change: ({ git, mkdir }) => {
      git('mv', '--', 'src/z', 'src/a');
      mkdir('src/z');
      git('mv', '--', 'src/b', 'src/z/b');
    },
    status: 'R  src/z -> src/a\nR  src/b -> src/z/b\n',
    reverted: ['src/a', 'src/z/b'],
    after: ({ holds, gitStatus }) => {
      holds('src/z', body('zed'));
      holds('src/b', body('bee'));
      assert.equal(gitStatus(), '');
    },
  });
});

test("[R99-52] a Card revert puts back two files of another running Card that hold each other's places", () => {
  heldCase({
    second: ['src/z', 'src/d/y'],
    head: { 'src/z': body('zed'), 'src/d/y': body('why') },
    change: ({ git, mkdir, remove }) => {
      git('mv', '--', 'src/z', 'src/t');
      mkdir('src/z');
      git('mv', '--', 'src/d/y', 'src/z/y');
      remove('src/d');
      git('mv', '--', 'src/t', 'src/d');
    },
    status: 'R  src/z -> src/d\nR  src/d/y -> src/z/y\n',
    reverted: ['src/d', 'src/z/y'],
    after: ({ holds, gitStatus }) => {
      holds('src/z', body('zed'));
      holds('src/d/y', body('why'));
      assert.equal(gitStatus(), '');
    },
  });
});

test("[R99-53] a Card revert adds no file to another running Card's folder that took the place of its file", () => {
  heldCase({
    second: ['src/z', 'src/z/'],
    head: { 'src/z': body('zed') },
    change: ({ git, write }) => {
      git('mv', '--', 'src/z', 'src/a');
      write('src/z/s2.mjs', FRESH);
    },
    status: 'R  src/z -> src/a\n?? src/z/s2.mjs\n',
    reverted: ['src/a'],
    after: ({ holds, gone }) => {
      holds('src/z/s2.mjs', FRESH);
      gone('src/z/a');
      gone('src/a');
    },
  });
});

test("[R99-54] a Card revert finishes when the new name of another running Card's renamed file was deleted", () => {
  heldCase({
    second: ['src/z.mjs'],
    head: { 'src/z.mjs': body('zed') },
    change: ({ git, write, remove }) => {
      git('mv', '--', 'src/z.mjs', 'src/a.mjs');
      remove('src/a.mjs');
      write('src/own.mjs', CHANGED);
    },
    status: 'RD src/z.mjs -> src/a.mjs\n M src/own.mjs\n',
    reverted: ['src/a.mjs', 'src/own.mjs'],
    after: ({ holds, gitStatus }) => {
      holds('src/z.mjs', body('zed'));
      holds('src/own.mjs', OWN);
      assert.equal(gitStatus(), '');
    },
  });
});

test("[R99-55] a Card revert leaves no staged delete after it puts back another running Card's unstaged rename", () => {
  heldCase({
    second: ['src/z.mjs'],
    head: { 'src/z.mjs': body('zed') },
    change: ({ git, rename }) => {
      rename('src/z.mjs', 'src/a.mjs');
      git('add', '-N', '--', 'src/a.mjs');
    },
    status: ' R src/z.mjs -> src/a.mjs\n',
    reverted: ['src/a.mjs'],
    after: ({ holds, gitStatus }) => {
      holds('src/z.mjs', body('zed'));
      assert.equal(gitStatus(), '');
    },
  });
});

test("[R99-56] a Card revert adds no file to a nested repository that stands where another Card's file was", () => {
  heldCase({
    second: ['src/z'],
    head: { 'src/z': body('zed') },
    change: ({ git, write }) => {
      git('mv', '--', 'src/z', 'src/a');
      git('init', '-q', 'src/z');
      write('src/z/f.txt', FRESH);
    },
    status: 'R  src/z -> src/a\n?? src/z/\n',
    reverted: ['src/a'],
    left: ['src/z/'],
    after: ({ holds, gone, names }) => {
      assert.deepEqual(names('src/z'), ['.git', 'f.txt']);
      holds('src/z/f.txt', FRESH);
      gone('src/a');
    },
  });
});

test("[R99-57] a Card revert adds no file to a nested repository that stands where another Card's folder was", () => {
  heldCase({
    second: ['lib/z.mjs'],
    head: { 'lib/z.mjs': body('zed') },
    change: ({ git, write }) => {
      git('mv', '--', 'lib/z.mjs', 'src/a.mjs');
      git('init', '-q', 'lib');
      write('lib/f.txt', FRESH);
    },
    status: 'R  lib/z.mjs -> src/a.mjs\n?? lib/\n',
    reverted: ['src/a.mjs'],
    left: ['lib/'],
    after: ({ holds, names }) => {
      assert.deepEqual(names('lib'), ['.git', 'f.txt']);
      holds('lib/f.txt', FRESH);
    },
  });
});

test('[R99-58] a Card revert finishes when a folder took the place of a staged new file', () => {
  heldCase({
    change: ({ git, write, remove }) => {
      write('src/x', FRESH);
      git('add', '--', 'src/x');
      remove('src/x');
      write('src/x/y.mjs', body('why'));
      write('src/own.mjs', CHANGED);
    },
    status: ' M src/own.mjs\nAD src/x\n?? src/x/y.mjs\n',
    reverted: ['src/own.mjs', 'src/x', 'src/x/y.mjs'],
    after: ({ holds, gitStatus }) => {
      holds('src/own.mjs', OWN);
      assert.equal(gitStatus(), '');
    },
  });
});

test("[R99-59] a Card revert finishes when a folder took the new name of another running Card's renamed file", () => {
  heldCase({
    second: ['src/z.mjs'],
    head: { 'src/z.mjs': body('zed') },
    change: ({ git, write, remove }) => {
      git('mv', '--', 'src/z.mjs', 'src/a');
      remove('src/a');
      write('src/a/x.mjs', FRESH);
    },
    status: 'RD src/z.mjs -> src/a\n?? src/a/x.mjs\n',
    reverted: ['src/a', 'src/a/x.mjs'],
    after: ({ holds, gitStatus }) => {
      holds('src/z.mjs', body('zed'));
      assert.equal(gitStatus(), '');
    },
  });
});
