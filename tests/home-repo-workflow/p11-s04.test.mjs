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

// A passing case: the overlay installs with exit 0 and its bytes reach the Home Repo unchanged.
function passCase(rel, installedRel, text) {
  const src = makeSource();
  const { repo, dir } = makeHome();
  try {
    put(src, rel, text);
    const res = update(src, [dir]);
    assert.equal(res.status, 0, res.stdout);
    assert.equal(outLines(res).some((l) => l.startsWith('update failed:')), false, res.stdout);
    const installed = join(dir, installedRel);
    assert.equal(existsSync(installed), true, `${installedRel} must be installed`);
    assert.equal(readFileSync(installed, 'utf8'), text);
  } finally {
    repo.cleanup();
    rmSync(src, { recursive: true, force: true });
  }
}

test('[R132-15] a static import with no space after import fails third-party-import', () => {
  failCase(
    { '.github/tools/t/run.mjs': "import{ a } from 'lodash';\nexport const run = a;\n" },
    'update failed: third-party-import: .github/tools/t/run.mjs: lodash',
  );
});

test('[R132-16] an unspaced export-star re-export fails third-party-import', () => {
  failCase(
    { '.github/tools/t/run.mjs': "export*from'lodash';\nexport const run = 1;\n" },
    'update failed: third-party-import: .github/tools/t/run.mjs: lodash',
  );
});

test('[R132-17] a dynamic import with an options argument fails third-party-import', () => {
  failCase(
    {
      '.github/tools/t/run.mjs':
        "export const run = 1;\nawait import('lodash', { with: { type: 'json' } });\n",
    },
    'update failed: third-party-import: .github/tools/t/run.mjs: lodash',
  );
});

test('[R132-18] the words import and export inside string literals install with exit 0', () => {
  passCase(
    '.github/tools/t/run.mjs',
    '.workflow-core/tools/t/run.mjs',
    "export const KEYWORDS = ['import', 'export'];\n",
  );
});

test('[R132-19] a comment reading copied from "upstream" inside an exported function installs with exit 0', () => {
  passCase(
    '.github/tools/t/run.mjs',
    '.workflow-core/tools/t/run.mjs',
    'export function run() {\n  // copied from "upstream"\n}\n',
  );
});
