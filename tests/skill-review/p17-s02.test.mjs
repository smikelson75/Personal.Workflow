import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../core/tools/workflow-core/support/harness.mjs';

const SUITES = 'tests/skill-review';
const SELF = `${SUITES}/p17-s02.test.mjs`;
// The last commit on main before this Phase.
const BEFORE = 'c80e302';
const MAX = 2 ** 30;

const OLD = String.raw`\.(?:github|claude|codex)`;
const QUOTE = '[\'"`]';
const ROOT = '(?:repoRoot|REPO_ROOT|REPO|ROOT)';
// The helpers that read this repository, and `run`, also as a method of a fixture repository: it runs a script of this
// repository there. `f.read(...)` reads the fixture itself.
const READER = '(?:(?<![.\\w])(?:read|lines|files)|\\brun)';
const DIRECT = [
  new RegExp(String.raw`(?:\.\./)+${OLD}/`),
  new RegExp(String.raw`(?:\b${ROOT}|${QUOTE}\.\.${QUOTE})\s*,\s*${QUOTE}${OLD}(?=/|${QUOTE})`),
  new RegExp(String.raw`${READER}\(\s*${QUOTE}${OLD}/`),
];
const CONSTANT = new RegExp(String.raw`^(?:export )?const (\w+) =\s*${QUOTE}${OLD}/`);

function mjsFiles(root, rel) {
  return readdirSync(join(root, rel), { withFileTypes: true }).flatMap((entry) => {
    const child = `${rel}/${entry.name}`;
    if (entry.isDirectory()) return mjsFiles(root, child);
    return entry.name.endsWith('.mjs') ? [child] : [];
  });
}

// `<file>:<line>` of every place that names a source path of this repository in an old folder.
function oldSourcePaths(root) {
  return mjsFiles(root, SUITES).flatMap((rel) => {
    const text = readFileSync(join(root, rel), 'utf8');
    const reads = (name) => new RegExp(String.raw`(?:${READER}\(\s*|\b${ROOT}\s*,\s*)${name}\b`).test(text);
    return text.split(/\r?\n/).flatMap((line, i) => {
      const name = CONSTANT.exec(line)?.[1];
      const named = DIRECT.some((pattern) => pattern.test(line)) || (name !== undefined && reads(name));
      return named ? [`${rel}:${i + 1}`] : [];
    });
  });
}

test('[R184-07] no skill-review suite names a source path in an old folder', () => {
  assert.ok(mjsFiles(repoRoot, SUITES).length > 100, `${SUITES} holds the suites`);
  assert.deepEqual(oldSourcePaths(repoRoot), []);
});

test('[R184-08] the check names the file and line of each old source path, and no fixture path (failure)', () => {
  // Built in pieces, so this file holds no old source path itself.
  const old = `.${'github'}`;
  const up = "'..'";
  const skill = `${old}/skills/fix-cause/SKILL.md`;
  const faults = [
    [`// one\nimport { repoRoot } from '../../${old}/tools/workflow-core/support/harness.mjs';\n`, 2],
    [`const CLI = join(repoRoot, '${old}', 'tools', 'skill-review');\n`, 1],
    [`// one\n// two\nconst CLI = resolve(import.meta.dirname, ${up}, ${up}, '${old}', 'tools');\n`, 3],
    [`const SKILL = '${skill}';\nconst text = read(SKILL);\n`, 1],
    [`const NAME = '${skill}';\nconst text = readFileSync(join(REPO, NAME), 'utf8');\n`, 1],
  ];
  for (const [text, line] of faults) {
    const repo = tempRepo();
    try {
      repo.write(`${SUITES}/a.test.mjs`, text);
      assert.deepEqual(oldSourcePaths(repo.dir), [`${SUITES}/a.test.mjs:${line}`], text);
    } finally {
      repo.cleanup();
    }
  }

  const repo = tempRepo();
  try {
    const part = `${old}/skills/pull-work/SKILL.md`;
    repo.write(
      `${SUITES}/ok.test.mjs`,
      `const PART = '${part}';\nput(join(pw, PART), 'x');\nput(join(pw, '${old}', 'skills'), 'y');\nrepo.write('${part}', 'z');\nrepo.read(PART);\n`,
    );
    assert.deepEqual(oldSourcePaths(repo.dir), []);
  } finally {
    repo.cleanup();
  }
});

function git(...args) {
  const res = spawnSync('git', args, { cwd: repoRoot, encoding: 'utf8', maxBuffer: MAX });
  assert.equal(res.status, 0, `git ${args.slice(0, 2).join(' ')}: ${res.stderr}`);
  return res.stdout;
}

const TITLE = /\btest\(\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/g;

const suitesNow = () => mjsFiles(repoRoot, SUITES).map((path) => [path, readFileSync(join(repoRoot, path), 'utf8')]);

const suitesAt = (ref) =>
  git('ls-tree', '-r', '--name-only', ref, '--', SUITES)
    .split('\n')
    .filter((path) => path.endsWith('.mjs'))
    .map((path) => [path, git('show', `${ref}:${path}`)]);

const titlesIn = (suites) => suites.flatMap(([path, text]) => [...text.matchAll(TITLE)].map((m) => `${path}: ${m[2]}`));

// `<file>: <title>` of every test that `after` holds fewer times than `before`.
function lost(before, after) {
  const left = titlesIn(after);
  return titlesIn(before).filter((title) => {
    const at = left.indexOf(title);
    if (at !== -1) left.splice(at, 1);
    return at === -1;
  });
}

test('[R184-09] the switch to core/ keeps every test title of the skill-review suites (failure)', () => {
  const added = git('log', '--first-parent', '--diff-filter=A', '--format=%H', 'main', '--', SELF);
  const landing = added.trim().split('\n').at(-1);
  const before = suitesAt(BEFORE);
  assert.ok(titlesIn(before).length > 700, `${titlesIn(before).length} titles at ${BEFORE}`);
  assert.deepEqual(lost(before, landing === '' ? suitesNow() : suitesAt(landing)), []);

  const one = "test('[R1-01] a', () => {});\n";
  const two = `${one}test('[R1-02] b', () => {});\n`;
  assert.deepEqual(lost([['a.test.mjs', two]], [['a.test.mjs', one]]), ['a.test.mjs: [R1-02] b']);
});
