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
  'core/tools/t/helper.mjs': 'export const h = 1;\n',
  'core/user-interaction.md': '# user interaction\n',
  'core/claude-settings.json': '{\n  "permissions": {\n    "deny": [\n      "PowerShell"\n    ]\n  }\n}\n',
  'language-addons/node-esm/stryker-node-esm/SKILL.md': '# stryker-node-esm\n',
  'home/launch.mjs': 'export const launch = 1;\n',
};

const HOME_AGENTS = '# Home\n\n- Pointer: see notes\n';

function put(root, rel, text) {
  const target = join(root, rel);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, text);
}

function makeSource(extra) {
  const src = realpathSync.native(mkdtempSync(join(tmpdir(), 'wfsrc-p11s03-')));
  mkdirSync(join(src, 'scripts'), { recursive: true });
  copyFileSync(join(repoRoot, 'scripts', 'update-home.mjs'), join(src, 'scripts', 'update-home.mjs'));
  for (const [rel, text] of Object.entries({ ...BASE_SOURCE, ...extra })) put(src, rel, text);
  return src;
}

function makeHome() {
  const repo = tempRepo();
  repo.write('AGENTS.md', HOME_AGENTS);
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

function assertRejected(rel, code) {
  const src = makeSource({ [rel]: code });
  const { repo, dir: home } = makeHome();
  try {
    const res = runUpdate(src, home);
    assert.notEqual(res.status, 0, `${rel} must fail\n${res.stdout}${res.stderr}`);
    assert.deepEqual(res.lines, [`update failed: third-party-import: ${rel}: lodash`]);
    assert.equal(existsSync(join(home, '.claude')), false, 'no files should be written on failure');
    assert.equal(existsSync(join(home, '.workflow-core')), false, 'no files should be written on failure');
    assert.equal(existsSync(join(home, '.git', 'personal-workflow', 'manifest.json')), false, 'manifest must not be written');
    assert.equal(readFileSync(join(home, 'AGENTS.md'), 'utf8'), HOME_AGENTS);
  } finally {
    rmSync(src, { recursive: true, force: true });
    repo.cleanup();
  }
}

test('[R132-07] finds a package import after a division that follows await (...)', () => {
  assertRejected(
    'core/tools/t/await-div.mjs',
    "const a = 4;\nconst n = await (a) / 2; const m = await import('lodash'); const k = n / 2;\nexport { m, k };\n",
  );
});

test('[R132-08] finds a package import after a division that follows a .with(...) call', () => {
  assertRejected(
    'core/tools/t/with-div.mjs',
    "const a = [1, 2];\nconst n = a.with(0, 1) / 2; const m = await import('lodash'); const k = n / 2;\nexport { m, k };\n",
  );
});

test('[R132-09] still reads a regex literal after a for await (...) head', () => {
  const rel = 'core/tools/t/for-await-regex.mjs';
  const src = makeSource({
    [rel]: "const xs = ['a'];\nfor await (const x of xs) /import 'fake-pkg'/.test(x);\nexport { xs };\n",
  });
  const { repo, dir: home } = makeHome();
  try {
    const res = runUpdate(src, home);
    assert.equal(res.status, 0, `${res.stdout}${res.stderr}`);
    assert.equal(existsSync(join(home, '.workflow-core', 'tools', 't', 'for-await-regex.mjs')), true);
  } finally {
    rmSync(src, { recursive: true, force: true });
    repo.cleanup();
  }
});
