import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { repoRoot, tempRepo } from '../../core/tools/workflow-core/support/harness.mjs';

const BASE_SOURCE = {
  'core/skills/demo/SKILL.md': '# demo\n',
  'core/agents/demo.agent.md': '---\nname: demo\nmodel:\n  - Claude Sonnet 5.5 (copilot)\nreasoning-effort: medium\n---\nDemo\n',
  'core/hooks/h.mjs': "import { join } from 'node:path';\nexport const h = join('a', 'b');\n",
  'core/tools/t/run.mjs': "import { h } from './helper.mjs';\nexport const run = h;\n",
  'core/tools/t/helper.mjs': 'export const h = 1;\n',
  'core/user-interaction.md': '# user interaction\n',
  'core/claude-settings.json': '{\n  "permissions": {\n    "deny": [\n      "PowerShell"\n    ]\n  }\n}\n',
  'language-addons/node-esm/stryker-node-esm/SKILL.md': '# stryker-node-esm\n',
  'home/launch.mjs': 'export const launch = 1;\n',
};

// Home Repo paths that BASE_SOURCE installs; a core/agents file lands in both agent folders.
const BASE_INSTALLED = [
  '.claude/skills/demo/SKILL.md',
  '.claude/agents/demo.agent.md',
  '.github/agents/demo.agent.md',
  '.workflow-core/hooks/h.mjs',
  '.workflow-core/tools/t/run.mjs',
  '.workflow-core/tools/t/helper.mjs',
  '.workflow-core/user-interaction.md',
  '.workflow-core/claude-settings.json',
  '.workflow-core/language-addons/node-esm/stryker-node-esm/SKILL.md',
  'launch.mjs',
];

const ADDON = 'language-addons/node-esm/eslint-node-esm';
const LINT_SCRIPT = [
  "import { join } from 'node:path';",
  "import { pathToFileURL } from 'node:url';",
  "const url = pathToFileURL(join(process.cwd(), 'node_modules', 'eslint', 'lib', 'api.js')).href;",
  'export const load = () => import(url);',
  '',
].join('\n');

function put(root, rel, text) {
  const target = join(root, rel);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, text);
}

function makeSource(extra = {}) {
  const src = realpathSync.native(mkdtempSync(join(tmpdir(), 'wfsrc-p19s07-')));
  mkdirSync(join(src, 'scripts'), { recursive: true });
  copyFileSync(join(repoRoot, 'scripts', 'update-home.mjs'), join(src, 'scripts', 'update-home.mjs'));
  for (const [rel, text] of Object.entries({ ...BASE_SOURCE, ...extra })) put(src, rel, text);
  return src;
}

function makeHome() {
  const repo = tempRepo();
  repo.write('AGENTS.md', '# Home\n\n- Pointer: see notes\n');
  repo.commit('init');
  return { repo, dir: realpathSync.native(repo.dir) };
}

function runUpdate(src, home) {
  const res = spawnSync(process.execPath, [join(src, 'scripts', 'update-home.mjs'), home], {
    cwd: src,
    encoding: 'utf8',
  });
  const lines = (res.stdout ?? '').split(/\r?\n/);
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  return { status: res.status, lines, stdout: res.stdout ?? '', stderr: res.stderr ?? '' };
}

// Every file in the Home Repo outside .git, as sorted `/` paths.
function homeFiles(home) {
  const found = [];
  const visit = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === '.git') continue;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) visit(full);
      else found.push(relative(home, full).replace(/\\/g, '/'));
    }
  };
  visit(home);
  return found.sort();
}

function readIfPresent(path) {
  return existsSync(path) ? readFileSync(path, 'utf8') : null;
}

test('[R132-10] installs eslint-node-esm and leaves every Lint Config and lint or format settings file out', () => {
  const src = makeSource({
    [`${ADDON}/SKILL.md`]: '# eslint-node-esm\n',
    [`${ADDON}/scripts/lint-check.mjs`]: LINT_SCRIPT,
    'lint.workflow.json': '{"addon":"eslint-node-esm"}\n',
    'eslint.config.mjs': 'export default [];\n',
    '.prettierrc.json': '{}\n',
    '.prettierignore': 'dist/\n',
    '.editorconfig': 'root = true\n',
    [`${ADDON}/eslint.config.mjs`]: "import { defineConfig } from 'eslint/config';\nexport default defineConfig([]);\n",
    'core/tools/t/.eslintrc.json': '{}\n',
    'core/skills/demo/prettier.config.mjs': 'export default {};\n',
    'core/hooks/lint.workflow.json': '{"addon":"eslint-node-esm"}\n',
  });
  const { repo, dir: home } = makeHome();
  try {
    const res = runUpdate(src, home);
    assert.doesNotMatch(`${res.stdout}${res.stderr}`, /third-party-import/);
    assert.equal(res.status, 0, `${res.stdout}${res.stderr}`);

    const installed = [
      ...BASE_INSTALLED,
      `.workflow-core/${ADDON}/SKILL.md`,
      `.workflow-core/${ADDON}/scripts/lint-check.mjs`,
    ];
    assert.deepEqual(homeFiles(home), ['AGENTS.md', ...installed].sort());
    assert.equal(res.lines[2], `Files: ${installed.length} installed, 0 replaced, 0 removed`);
  } finally {
    rmSync(src, { recursive: true, force: true });
    repo.cleanup();
  }
});

test('[R132-11] rejects a lint script that imports the eslint package and leaves the Home Repo unchanged', () => {
  const script = `${ADDON}/scripts/lint-check.mjs`;
  const src = makeSource({
    [`${ADDON}/SKILL.md`]: '# eslint-node-esm\n',
    [script]: "export const load = async () => await import('eslint');\n",
  });
  const { repo, dir: home } = makeHome();
  try {
    const exclude = join(home, '.git', 'info', 'exclude');
    const excludeBefore = readIfPresent(exclude);

    const res = runUpdate(src, home);
    assert.notEqual(res.status, 0, `${res.stdout}${res.stderr}`);
    assert.deepEqual(res.lines, [`update failed: third-party-import: ${script}: eslint`]);

    assert.deepEqual(homeFiles(home), ['AGENTS.md']);
    assert.equal(readFileSync(join(home, 'AGENTS.md'), 'utf8'), '# Home\n\n- Pointer: see notes\n');
    assert.equal(existsSync(join(home, '.git', 'personal-workflow', 'manifest.json')), false);
    assert.equal(readIfPresent(exclude), excludeBefore);
  } finally {
    rmSync(src, { recursive: true, force: true });
    repo.cleanup();
  }
});

test('[R132-12] settings files do not change the workflow version and the mirror removes an older installed one', () => {
  const legacyRel = '.workflow-core/language-addons/stk/.prettierrc.json';
  const addon = { 'language-addons/stk/SKILL.md': '# stk\n' };
  const cleanSrc = makeSource(addon);
  const settingsSrc = makeSource({
    ...addon,
    'lint.workflow.json': '{"addon":"stk"}\n',
    'eslint.config.mjs': 'export default [];\n',
    'language-addons/stk/.prettierrc.json': '{}\n',
    'language-addons/stk/.prettierignore': 'dist/\n',
    'language-addons/stk/.editorconfig': 'root = true\n',
    'language-addons/stk/eslint.config.mjs': 'export default [];\n',
    'core/tools/t/.eslintrc.json': '{}\n',
    'core/skills/demo/prettier.config.mjs': 'export default {};\n',
    'core/hooks/lint.workflow.json': '{"addon":"stk"}\n',
  });
  const homeA = makeHome();
  const homeB = makeHome();
  try {
    const a = runUpdate(cleanSrc, homeA.dir);
    const b = runUpdate(settingsSrc, homeB.dir);
    assert.equal(a.status, 0, `${a.stdout}${a.stderr}`);
    assert.equal(b.status, 0, `${b.stdout}${b.stderr}`);
    assert.match(a.lines[1], /^Workflow version: none -> [0-9a-f]{7}$/);
    assert.equal(b.lines[1], a.lines[1], 'workflow version must be identical with or without settings files');

    // Simulate an older install that had placed .prettierrc.json in the Home Repo and manifest.
    put(homeB.dir, legacyRel, '{}\n');
    const manifestPath = join(homeB.dir, '.git', 'personal-workflow', 'manifest.json');
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    if (!manifest.files.includes(legacyRel)) {
      manifest.files.push(legacyRel);
      manifest.files.sort();
      writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
    }

    const second = runUpdate(settingsSrc, homeB.dir);
    assert.equal(second.status, 0, `${second.stdout}${second.stderr}`);
    assert.equal(existsSync(join(homeB.dir, legacyRel)), false, 'legacy settings file must be removed');
    assert.equal(second.lines[2], 'Files: 0 installed, 0 replaced, 1 removed');
  } finally {
    rmSync(cleanSrc, { recursive: true, force: true });
    rmSync(settingsSrc, { recursive: true, force: true });
    homeA.repo.cleanup();
    homeB.repo.cleanup();
  }
});
