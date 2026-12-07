import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { repoRoot, tempRepo } from '../../.github/tools/workflow-core/support/harness.mjs';

function put(root, rel, text) {
  const target = join(root, rel);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, text);
}

// A source tree: the real script copied in (when it exists), plus a valid, import-clean fixture.
function makeSource() {
  const src = realpathSync.native(mkdtempSync(join(tmpdir(), 'wfsrc-')));
  const real = join(repoRoot, 'scripts', 'update-home.mjs');
  if (existsSync(real)) {
    mkdirSync(join(src, 'scripts'), { recursive: true });
    copyFileSync(real, join(src, 'scripts', 'update-home.mjs'));
  }
  const content = {
    '.github/skills/demo/SKILL.md': '# demo skill\n',
    '.github/agents/demo.agent.md': '---\nname: demo\n---\nDemo agent\n',
    '.github/agents/README.md': '# agents readme\n',
    '.github/hooks/h.mjs': 'export const h = 1;\n',
    '.github/tools/t/run.mjs': 'export const run = 1;\n',
    '.github/tools/t/tests/x.test.mjs': "import 'node:test';\n",
    '.github/user-interaction.md': '# user interaction\n',
    'language-addons/stk/ad/SKILL.md': '# addon\n',
    'home/launch.mjs': 'export const launch = 1;\n',
  };
  for (const [rel, text] of Object.entries(content)) put(src, rel, text);
  return src;
}

function makeHome() {
  const repo = tempRepo();
  repo.write('AGENTS.md', '# Home\n');
  repo.commit('home');
  return { repo, dir: realpathSync.native(repo.dir) };
}

function update(src, args, cwd) {
  const res = spawnSync(process.execPath, [join(src, 'scripts', 'update-home.mjs'), ...args], {
    cwd,
    encoding: 'utf8',
  });
  return { status: res.status, stdout: res.stdout ?? '' };
}

function outLines(res) {
  return res.stdout.split(/\r?\n/).filter((l) => l.length > 0);
}

function porcelain(dir) {
  const res = spawnSync('git', ['-C', dir, 'status', '--porcelain'], { encoding: 'utf8' });
  return res.stdout;
}

// All files outside .git, with content, plus the git metadata the Update Script may write.
function snapshot(dir) {
  const out = {};
  const walk = (abs, rel) => {
    for (const entry of readdirSync(abs, { withFileTypes: true })) {
      if (rel === '' && entry.name === '.git') continue;
      const childRel = rel === '' ? entry.name : `${rel}/${entry.name}`;
      if (entry.isDirectory()) {
        out[`${childRel}/`] = 'dir';
        walk(join(abs, entry.name), childRel);
      } else {
        out[childRel] = readFileSync(join(abs, entry.name)).toString('base64');
      }
    }
  };
  walk(dir, '');
  out['porcelain'] = porcelain(dir);
  const git = join(dir, '.git');
  if (existsSync(git)) {
    out['.git/personal-workflow'] = existsSync(join(git, 'personal-workflow'));
    const manifest = join(git, 'personal-workflow', 'manifest.json');
    out['.git/personal-workflow/manifest.json'] = existsSync(manifest)
      ? readFileSync(manifest).toString('base64')
      : null;
    const exclude = join(git, 'info', 'exclude');
    out['.git/info/exclude'] = existsSync(exclude) ? readFileSync(exclude).toString('base64') : null;
  }
  return out;
}

function assertFailure(res, expectedLine) {
  assert.equal(res.status, 1, res.stdout);
  assert.deepEqual(outLines(res), [expectedLine]);
}

function assertNothingChanged(home, before, statusBefore) {
  assert.equal(porcelain(home), statusBefore);
  assert.equal(existsSync(join(home, '.git', 'personal-workflow')), false);
  assert.equal(existsSync(join(home, '.git', 'personal-workflow', 'manifest.json')), false);
  assert.deepEqual(snapshot(home), before);
}

// One fault per fixture: the base source is import-clean; `files` overlays the offending content.
function failCase(files, expectedLine) {
  const src = makeSource();
  const { repo, dir } = makeHome();
  try {
    for (const [rel, text] of Object.entries(files)) put(src, rel, text);
    const before = snapshot(dir);
    const statusBefore = porcelain(dir);
    const res = update(src, [dir]);
    assertFailure(res, expectedLine);
    assertNothingChanged(dir, before, statusBefore);
  } finally {
    repo.cleanup();
    rmSync(src, { recursive: true, force: true });
  }
}

test('[R132-07] a package import in a Language Add-on script fails third-party-import and changes nothing', () => {
  failCase(
    {
      'language-addons/node-esm/stryker-node-esm/scripts/mutation-gate.mjs':
        "import { Stryker } from '@stryker-mutator/core';\n",
    },
    'update failed: third-party-import: language-addons/node-esm/stryker-node-esm/scripts/mutation-gate.mjs: @stryker-mutator/core',
  );
});

test('[R36-21] a package import added after a successful install fails and leaves the Home Repo byte-identical', () => {
  const src = makeSource();
  const { repo, dir } = makeHome();
  try {
    const first = update(src, [dir]);
    assert.equal(first.status, 0, first.stdout);
    const before = snapshot(dir);
    const statusBefore = porcelain(dir);
    assert.notEqual(before['.git/personal-workflow/manifest.json'], null);
    put(src, '.github/tools/t/run.mjs', "export const run = 1;\nexport { a } from 'lodash';\n");
    const res = update(src, [dir]);
    assertFailure(res, 'update failed: third-party-import: .github/tools/t/run.mjs: lodash');
    assert.equal(porcelain(dir), statusBefore);
    assert.deepEqual(snapshot(dir), before);
  } finally {
    repo.cleanup();
    rmSync(src, { recursive: true, force: true });
  }
});

test('[R132-08] a dynamic import of a package fails third-party-import', () => {
  failCase(
    { '.github/skills/demo/scripts/a.mjs': "const m = await import('chalk');\nexport default m;\n" },
    'update failed: third-party-import: .github/skills/demo/scripts/a.mjs: chalk',
  );
});

test('[R132-09] a side-effect import of a package subpath fails third-party-import', () => {
  failCase(
    { 'home/launch.mjs': "import 'zx/globals';\n" },
    'update failed: third-party-import: home/launch.mjs: zx/globals',
  );
});

test('[R132-10] a multi-line static import of a scoped package fails third-party-import', () => {
  failCase(
    { '.github/hooks/h.mjs': 'import {\n  a,\n  b\n} from "@scope/pkg";\n' },
    'update failed: third-party-import: .github/hooks/h.mjs: @scope/pkg',
  );
});

test('[R132-11] a built-in imported without the node: prefix fails third-party-import', () => {
  failCase(
    { '.github/tools/t/run.mjs': "import fs from 'fs';\nexport const run = fs;\n" },
    'update failed: third-party-import: .github/tools/t/run.mjs: fs',
  );
});

test('[R132-12] with two offending files only the first source path in sorted order is named', () => {
  failCase(
    {
      'language-addons/stk/ad/scripts/z.mjs': "import z from 'zeta';\nexport default z;\n",
      '.github/tools/t/run.mjs': "import a from 'alpha';\nexport default a;\n",
    },
    'update failed: third-party-import: .github/tools/t/run.mjs: alpha',
  );
});

test('[R132-13] allowed import forms and non-code text install with exit 0', () => {
  const src = makeSource();
  const { repo, dir } = makeHome();
  try {
    const files = {
      '.github/tools/t/main.mjs':
        "import fs from 'node:fs';\nimport './a.mjs';\nexport * from '../b.mjs';\nconst c = await import('./c.mjs');\nexport { fs, c };\n",
      '.github/tools/t/a.mjs': 'export const a = 1;\n',
      '.github/tools/b.mjs': 'export const b = 1;\n',
      '.github/tools/t/c.mjs': 'export const c = 1;\n',
      '.github/tools/t/resolve.mjs':
        "import { createRequire } from 'node:module';\nexport const p = createRequire(import.meta.url).resolve('@stryker-mutator/core/package.json');\n",
      '.github/tools/t/notes.md': "import x from 'pkg'\n",
    };
    for (const [rel, text] of Object.entries(files)) put(src, rel, text);
    const res = update(src, [dir]);
    assert.equal(res.status, 0, res.stdout);
    for (const rel of [
      '.workflow-core/tools/t/main.mjs',
      '.workflow-core/tools/t/a.mjs',
      '.workflow-core/tools/b.mjs',
      '.workflow-core/tools/t/c.mjs',
      '.workflow-core/tools/t/resolve.mjs',
      '.workflow-core/tools/t/notes.md',
    ]) {
      assert.equal(existsSync(join(dir, rel)), true, `${rel} must be installed`);
    }
  } finally {
    repo.cleanup();
    rmSync(src, { recursive: true, force: true });
  }
});

test("[R132-14] this repository's own update script runs against a fresh Home Repo with exit 0", () => {
  const { repo, dir } = makeHome();
  try {
    const res = update(repoRoot, [dir]);
    assert.equal(res.status, 0, res.stdout);
  } finally {
    repo.cleanup();
  }
});
