// P41 S01: `queue.mjs status` on an empty or malformed Feature Queue.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { tempRepo } from '../../support/harness.mjs';
import { NEXT_EMPTY, QUEUE_FILE, SCRIPT, linesOf, queueRepo, queueText } from '../support/queue-repo.mjs';

const FIRST_EMPTY = 'Feature Queue: main - empty';

function runIn(cwd, args = ['status']) {
  const res = spawnSync(process.execPath, [SCRIPT, ...args], { cwd, encoding: 'utf8' });
  return { status: res.status, stdout: res.stdout, stderr: res.stderr };
}

// Every file outside .git as a sorted list of [relative path, hex of bytes].
function fileSnapshot(dir) {
  const out = [];
  const walk = (abs, rel) => {
    for (const entry of readdirSync(abs, { withFileTypes: true })) {
      if (rel === '' && entry.name === '.git') continue;
      const childRel = rel === '' ? entry.name : `${rel}/${entry.name}`;
      if (entry.isDirectory()) walk(join(abs, entry.name), childRel);
      else out.push([childRel, readFileSync(join(abs, entry.name)).toString('hex')]);
    }
  };
  walk(dir, '');
  return out.sort((a, b) => (a[0] < b[0] ? -1 : 1));
}

test('[R185-01] empty Feature Queue prints the three lines and creates no file', () => {
  const repo = queueRepo();
  try {
    repo.incubation('dark-mode', 'incubating');
    repo.commit('docs: incubate');
    const before = fileSnapshot(repo.dir);
    const res = repo.run();
    assert.equal(res.status, 0, res.stderr);
    assert.equal(
      res.stdout,
      `${FIRST_EMPTY}\nParked Incubations: dark-mode\n${NEXT_EMPTY}\n`,
    );
    assert.deepEqual(fileSnapshot(repo.dir), before);
  } finally {
    repo.cleanup();
  }
});

test('[R185-02] no incubations folder prints only the first and the last line', () => {
  const repo = queueRepo();
  try {
    const res = repo.run();
    assert.equal(res.status, 0, res.stderr);
    assert.equal(res.stdout, `${FIRST_EMPTY}\n${NEXT_EMPTY}\n`);
  } finally {
    repo.cleanup();
  }
});

test('[R185-03] a folder that is not a Git repository exits 3', () => {
  const dir = mkdtempSync(join(tmpdir(), 'wfcore-nogit-'));
  try {
    mkdirSync(join(dir, '.workflow'), { recursive: true });
    writeFileSync(join(dir, '.workflow', 'language.md'), '# Language\n');
    const res = runIn(dir);
    assert.equal(res.status, 3, res.stderr);
    assert.equal(res.stderr.trimEnd(), 'queue: not-a-git-repository');
    assert.equal(res.stdout, '');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('[R185-04] a Git repository with no .workflow folder exits 3', () => {
  const repo = tempRepo();
  try {
    repo.write('README.txt', 'hello\n');
    repo.commit('docs: start');
    const res = runIn(repo.dir);
    assert.equal(res.status, 3, res.stderr);
    assert.equal(res.stderr.trimEnd(), 'queue: no-workflow-folder: run /brain-storm to start.');
    assert.equal(res.stdout, '');
  } finally {
    repo.cleanup();
  }
});

test('[R185-05] a repository with no local main exits 3, then 0 after git branch main', () => {
  const repo = queueRepo();
  try {
    repo.git('branch', '-m', 'main', 'trunk');
    const res = repo.run();
    assert.equal(res.status, 3, res.stderr);
    assert.equal(res.stderr.trimEnd(), "queue: missing-main: /queue requires a local 'main' branch.");
    assert.equal(res.stdout, '');
    repo.git('branch', 'main');
    const again = repo.run();
    assert.equal(again.status, 0, again.stderr);
  } finally {
    repo.cleanup();
  }
});

test('[R185-06] no subcommand, an unknown subcommand, and extra arguments exit 2', () => {
  const repo = queueRepo();
  try {
    for (const args of [[], ['show'], ['status', 'extra']]) {
      const res = repo.run(args);
      const label = `args ${JSON.stringify(args)}`;
      assert.equal(res.status, 2, `${label}: ${res.stderr}`);
      const errLines = linesOf(res.stderr);
      assert.equal(errLines.length, 1, label);
      assert.ok(errLines[0].startsWith('usage: node queue.mjs '), `${label}: ${errLines[0]}`);
      assert.equal(res.stdout, '', label);
    }
  } finally {
    repo.cleanup();
  }
});

test('[R185-07] status twice is byte-identical and changes no index, HEAD, ref, or file', () => {
  const repo = queueRepo();
  try {
    repo.write('a.txt', 'a1\n');
    repo.write('b.txt', 'b1\n');
    repo.commit('docs: files');
    repo.write('a.txt', 'a2\n');
    repo.git('add', 'a.txt');
    repo.write('b.txt', 'b2\n');
    repo.write('c.txt', 'untracked\n');
    const snap = () => ({
      index: readFileSync(join(repo.dir, '.git', 'index')).toString('hex'),
      head: repo.git('rev-parse', 'HEAD'),
      refs: repo.git('for-each-ref'),
      files: fileSnapshot(repo.dir),
    });
    const before = snap();
    const first = repo.run();
    assert.equal(first.status, 0, first.stderr);
    const second = repo.run();
    assert.equal(second.status, 0, second.stderr);
    assert.equal(first.stdout, second.stdout);
    assert.equal(first.stderr, second.stderr);
    assert.deepEqual(snap(), before);
  } finally {
    repo.cleanup();
  }
});

test('[R186-01] parked Incubations are the incubating ones, sorted, with (no Status) for none', () => {
  const repo = queueRepo();
  try {
    const dir = '.workflow/incubations';
    repo.write(`${dir}/b.md`, '# Incubation - b\n\nStatus: incubating\n');
    repo.write(`${dir}/a.md`, '# Incubation - a\n\nStatus: incubating - waits for b\n');
    repo.write(`${dir}/c.md`, '# Incubation - c\n');
    repo.write(`${dir}/d.md`, '# Incubation - d\n\nStatus: graduated\n');
    repo.write(`${dir}/e.md`, '# Incubation - e\n\nStatus: dropped\n');
    repo.write(`${dir}/old/f.md`, '# Incubation - f\n\nStatus: incubating\n');
    repo.commit('docs: incubations');
    const res = repo.run();
    assert.equal(res.status, 0, res.stderr);
    assert.deepEqual(linesOf(res.stdout), [
      FIRST_EMPTY,
      'Parked Incubations: a, b, c (no Status)',
      NEXT_EMPTY,
    ]);
  } finally {
    repo.cleanup();
  }
});

const validFeature = (name, products, extra = {}) => ({
  name,
  products,
  source: `.workflow/incubations/${name}.md`,
  ...extra,
});

test('[R191-01] a Feature with empty products exits 1 and leaves the file as it was', () => {
  const repo = queueRepo();
  try {
    repo.queue({
      features: [
        validFeature('export', ['calc']),
        { name: 'dark-mode', products: [], focus: 'darker pages' },
      ],
    });
    repo.commit('docs: queue');
    const before = readFileSync(join(repo.dir, QUEUE_FILE)).toString('hex');
    const res = repo.run();
    assert.equal(res.status, 1, res.stderr);
    assert.equal(
      res.stderr,
      'queue: malformed: features[1].products is empty\n'
        + 'Repair .workflow/feature-queue.json by hand or restore it from git, then rerun.\n',
    );
    assert.equal(res.stdout, '');
    assert.equal(readFileSync(join(repo.dir, QUEUE_FILE)).toString('hex'), before);
  } finally {
    repo.cleanup();
  }
});

test('[R191-02] each kind of malformed Feature Queue exits 1 with its detail', () => {
  const valid = queueText({ features: [validFeature('export', ['calc'])] });
  const lf = valid.split('\n');
  const withMarkers = [lf[0], '<<<<<<< HEAD', ...lf.slice(1, -1), '=======', '>>>>>>> other', ''].join('\n');
  const cases = [
    { label: 'conflict markers', text: withMarkers, detail: 'holds conflict markers' },
    { label: 'not JSON', text: '{ "features": [\n', detail: 'not valid JSON' },
    {
      label: 'source and focus',
      text: queueText({ features: [validFeature('export', ['calc'], { focus: 'faster export' })] }),
      detail: 'features[0] needs exactly one of source or focus',
    },
    {
      label: 'repeated name',
      text: queueText({ features: [validFeature('export', ['calc']), validFeature('export', ['report'])] }),
      detail: 'features[1].name repeats export',
    },
    {
      label: 'unknown key',
      text: queueText({ features: [validFeature('export', ['calc'], { stage: 'building' })] }),
      detail: 'unknown key features[0].stage',
    },
    {
      label: 'relief route',
      text: queueText({
        features: [validFeature('export', ['calc'])],
        relief: { name: 'fix-total', product: 'calc', route: 'urgent', focus: 'total is wrong', phases: 1 },
      }),
      detail: 'relief.route is not defect or change',
    },
  ];
  for (const { label, text, detail } of cases) {
    const repo = queueRepo();
    try {
      repo.write(QUEUE_FILE, text);
      repo.commit('docs: queue');
      const res = repo.run();
      assert.equal(res.status, 1, `${label}: ${res.stderr}`);
      const errLines = linesOf(res.stderr);
      assert.ok(
        errLines.includes(`queue: malformed: ${detail}`),
        `${label}: expected "queue: malformed: ${detail}" in ${JSON.stringify(errLines)}`,
      );
      assert.equal(res.stdout, '', label);
    } finally {
      repo.cleanup();
    }
  }
});
