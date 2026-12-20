import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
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

function put(root, rel, text) {
  const target = join(root, rel);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, text);
}

function makeSource(extra = {}) {
  const src = realpathSync.native(mkdtempSync(join(tmpdir(), 'wfsrc-p11s02-')));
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

test('[R132-04] rejects static third-party import before writing anything to the Home Repo', () => {
  const gatePath = 'language-addons/node-esm/stryker-node-esm/scripts/mutation-gate.mjs';
  const src = makeSource({
    [gatePath]: "import { Stryker } from '@stryker-mutator/core';\nexport const run = Stryker;\n",
  });
  const { repo, dir: home } = makeHome();
  try {
    const res = runUpdate(src, home);
    assert.notEqual(res.status, 0);
    assert.equal(res.lines[0], `update failed: third-party-import: ${gatePath}: @stryker-mutator/core`);
    assert.equal(existsSync(join(home, '.claude')), false, 'no files should be written on failure');
    assert.equal(existsSync(join(home, '.workflow-core')), false, 'no files should be written on failure');
    assert.equal(existsSync(join(home, '.git', 'personal-workflow', 'manifest.json')), false, 'manifest must not be written');
    assert.equal(readFileSync(join(home, 'AGENTS.md'), 'utf8'), '# Home\n\n- Pointer: see notes\n');
  } finally {
    rmSync(src, { recursive: true, force: true });
    repo.cleanup();
  }
});

test('[R132-05] rejects dynamic import, side-effect import, and re-export of package specifiers', () => {
  const cases = [
    {
      rel: 'core/tools/t/dyn.mjs',
      code: "export async function load() { return await import('lodash'); }\n",
      specifier: 'lodash',
    },
    {
      rel: 'core/tools/t/side.mjs',
      code: "import 'chalk';\nexport const ok = true;\n",
      specifier: 'chalk',
    },
    {
      rel: 'core/tools/t/reexp.mjs',
      code: "export { x } from 'pkg/sub';\n",
      specifier: 'pkg/sub',
    },
  ];

  for (const { rel, code, specifier } of cases) {
    const src = makeSource({ [rel]: code });
    const { repo, dir: home } = makeHome();
    try {
      const res = runUpdate(src, home);
      assert.notEqual(res.status, 0, `${rel} must fail`);
      assert.equal(res.lines[0], `update failed: third-party-import: ${rel}: ${specifier}`);
      assert.equal(existsSync(join(home, '.workflow-core')), false, 'Home Repo must stay unchanged');
      assert.equal(existsSync(join(home, '.git', 'personal-workflow', 'manifest.json')), false);
    } finally {
      rmSync(src, { recursive: true, force: true });
      repo.cleanup();
    }
  }
});

test('[R132-06] allows node: and relative imports, ignores comments/strings/regexes, and skips excluded .mjs files', () => {
  const validMjs = [
    "import { readFileSync } from 'node:fs';",
    "import { h } from './helper.mjs';",
    "import { launch } from '../t/helper.mjs';",
    "// import { nope } from 'comment-pkg';",
    "/* import 'block-comment-pkg'; await import('block-dyn'); */",
    "const msg = \"import { Stryker } from '@stryker-mutator/core'\";",
    "const tpl = `await import('template-pkg')`;",
    "const re = /import\\s+from\\s+'regex-pkg'/;",
    "const obj = { import(x) { return x; } };",
    "export const out = [readFileSync, h, launch, msg, tpl, re, obj.import('method-arg')];",
    '',
  ].join('\n');

  const src = makeSource({
    'core/tools/t/valid.mjs': validMjs,
    'language-addons/node-esm/stryker.config.mjs': "import pkg from 'stryker-pkg';\nexport default pkg;\n",
    'language-addons/node-esm/node_modules/pkg/index.mjs': "import other from 'other-pkg';\nexport default other;\n",
  });
  const { repo, dir: home } = makeHome();
  try {
    const res = runUpdate(src, home);
    assert.equal(res.status, 0, `${res.stdout}${res.stderr}`);
    assert.equal(existsSync(join(home, '.workflow-core', 'tools', 't', 'valid.mjs')), true);
    assert.equal(existsSync(join(home, '.workflow-core', 'language-addons', 'node-esm', 'stryker.config.mjs')), false);
    assert.equal(existsSync(join(home, '.workflow-core', 'language-addons', 'node-esm', 'node_modules', 'pkg', 'index.mjs')), false);
  } finally {
    rmSync(src, { recursive: true, force: true });
    repo.cleanup();
  }
});
