import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

// tests/skill-review/ is locked by the skill-review plan and is not checked here.
const FOLDERS = [
  'tests/unit',
  'tests/integration',
  'tests/cli',
  'tests/home-repo-workflow',
  'core/tools/workflow-check/tests',
  'core/tools/workflow-core/tests',
  'core/tools/workflow-core/support',
  'scripts',
  'home',
];

const OLD = String.raw`\.(?:github|claude|codex)`;
const QUOTE = '[\'"`]';
const ROOT = '(?:repoRoot|REPO_ROOT|REPO|ROOT)';
const READER = '(?:read|lines|files|run)';
const DIRECT = [
  new RegExp(String.raw`(?:\.\./)+${OLD}/`),
  new RegExp(String.raw`\b${ROOT}\s*,\s*${QUOTE}${OLD}(?=/|${QUOTE})`),
  new RegExp(String.raw`\b${READER}\(\s*${QUOTE}${OLD}/`),
];
const CONSTANT = new RegExp(String.raw`^(export )?const (\w+) =\s*${QUOTE}${OLD}/`);

function mjsFiles(root, rel) {
  if (!existsSync(join(root, rel))) return [];
  return readdirSync(join(root, rel), { withFileTypes: true }).flatMap((entry) => {
    const child = `${rel}/${entry.name}`;
    if (entry.isDirectory()) return mjsFiles(root, child);
    return entry.name.endsWith('.mjs') ? [child] : [];
  });
}

// `<file>:<line>` of every place that names a source path in an old folder.
function oldSourcePaths(root) {
  const found = [];
  for (const rel of FOLDERS.flatMap((folder) => mjsFiles(root, folder))) {
    const text = readFileSync(join(root, rel), 'utf8');
    text.split(/\r?\n/).forEach((line, i) => {
      const constant = CONSTANT.exec(line);
      const used =
        constant !== null &&
        (constant[1] !== undefined ||
          new RegExp(String.raw`\b(?:${READER}\(\s*|${ROOT}\s*,\s*)${constant[2]}\b`).test(text));
      if (used || DIRECT.some((pattern) => pattern.test(line))) found.push(`${rel}:${i + 1}`);
    });
  }
  return found;
}

test('[R184-01] no live suite, support file, or script names a source path in an old folder', () => {
  for (const folder of FOLDERS) assert.ok(mjsFiles(repoRoot, folder).length > 0, `${folder} holds .mjs files`);
  assert.deepEqual(oldSourcePaths(repoRoot), []);
});

test('[R184-02] the check names the file and line of each old source path, and no fixture path (failure)', () => {
  const old = `.${'github'}`;
  const script = `${old}/skills/pull-work/scripts/route.mjs`;
  const faults = [
    ['tests/unit/a.test.mjs', `// one\nimport { a } from '../../${old}/skills/pull-work/scripts/a.mjs';\n`, 2],
    ['tests/cli/b.test.mjs', `const url = new URL('../../${old}/skills/b.mjs', import.meta.url);\n`, 1],
    ['core/tools/workflow-core/tests/acceptance/c.test.mjs', `// one\n// two\nconst C = join(repoRoot, '${old}', 'skills');\n`, 3],
    ['tests/home-repo-workflow/d.test.mjs', `const ROUTE = '${script}';\nconst res = repo.run(ROUTE, []);\n`, 1],
    ['tests/integration/e.test.mjs', `const text = read('${script}');\n`, 1],
    ['core/tools/workflow-core/support/gate-repo.mjs', `export const SCRIPT = '${script}';\n`, 1],
  ];
  for (const [path, text, line] of faults) {
    const repo = tempRepo();
    try {
      repo.write(path, text);
      assert.deepEqual(oldSourcePaths(repo.dir), [`${path}:${line}`]);
    } finally {
      repo.cleanup();
    }
  }

  const repo = tempRepo();
  try {
    repo.write(
      'tests/unit/ok.test.mjs',
      [
        `const SKILL = '${old}/skills/pull-work/SKILL.md';`,
        "repo.write(SKILL, 'x');",
        `repo.write('${old}/skills/pull-work/SKILL.md', 'y');`,
        `assert.ok(text.includes('node ${script}'));`,
        '',
      ].join('\n'),
    );
    assert.deepEqual(oldSourcePaths(repo.dir), []);
  } finally {
    repo.cleanup();
  }
});
