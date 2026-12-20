import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { repoRoot } from '../../core/tools/workflow-core/support/harness.mjs';

const SCAFFOLD = join(repoRoot, 'core', 'skills', 'addon-author', 'scripts', 'scaffold.mjs');
const ROLE_ARGS = ['--id', 'sql-schema', '--code-style', 'sqlfluff|sqlfluff lint .'];
const README_TEXT = [
  '# Language Add-ons',
  '',
  '## Available Stacks',
  '',
  '### csharp (`language-addons/csharp/`)',
  '',
  '| Skill | Purpose | Key Outputs in Target Repo |',
  '| --- | --- | --- |',
  '| code style | not applicable: not used by this stack | none |',
  '',
].join('\n');

function put(root, rel, text) {
  const target = join(root, rel);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, text);
}

function withDir(files, fn) {
  const dir = realpathSync.native(mkdtempSync(join(tmpdir(), 'wfp17s05-')));
  try {
    for (const [rel, text] of Object.entries(files)) put(dir, rel, text);
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function snapshot(root) {
  const out = {};
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) {
        out[relative(root, full).replace(/\\/g, '/') + '/'] = '';
        walk(full);
      } else {
        out[relative(root, full).replace(/\\/g, '/')] = readFileSync(full).toString('base64');
      }
    }
  };
  walk(root);
  return out;
}

function scaffold(cwd) {
  const res = spawnSync(process.execPath, [SCAFFOLD, ...ROLE_ARGS], { cwd, encoding: 'utf8' });
  const lines = (res.stdout ?? '').split(/\r?\n/);
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  return { status: res.status, stdout: res.stdout ?? '', stderr: res.stderr ?? '', lines };
}

const NOT_SOURCE =
  'addon-author failed: not-a-workflow-source: run it in a Personal.Workflow source (Workflow Core plus language-addons/)';

test('[R45-14] a repo without core/skills/pull-work/SKILL.md plus language-addons/README.md fails with not-a-workflow-source and changes no file', () => {
  const cases = {
    'own core/index.ts, no language-addons': { 'core/index.ts': 'export {};\n' },
    'core pull-work skill, no language-addons': { 'core/skills/pull-work/SKILL.md': '# pull-work\n' },
    'pre-move checkout with .github and no core': {
      '.github/skills/pull-work/SKILL.md': '# pull-work\n',
      'language-addons/README.md': README_TEXT,
    },
  };
  for (const [name, files] of Object.entries(cases)) {
    withDir(files, (dir) => {
      const before = snapshot(dir);
      const res = scaffold(dir);
      assert.equal(res.status, 1, `${name}: ${res.stdout}${res.stderr}`);
      assert.deepEqual(res.lines, [NOT_SOURCE], name);
      assert.deepEqual(snapshot(dir), before, `${name}: files changed`);
    });
  }
});

test('[R45-15] a core/ source without .github/ scaffolds sql-schema and touches only its folder and the README', () => {
  withDir(
    {
      'core/skills/pull-work/SKILL.md': '# pull-work\n',
      'language-addons/README.md': README_TEXT,
    },
    (dir) => {
      const before = snapshot(dir);
      const res = scaffold(dir);
      assert.equal(res.status, 0, res.stdout + res.stderr);
      const after = snapshot(dir);
      const changed = Object.keys(after).filter((k) => !(k in before) || after[k] !== before[k]);
      const removed = Object.keys(before).filter((k) => !(k in after));
      assert.deepEqual(removed, []);
      assert.ok(changed.includes('language-addons/README.md'), 'README not changed');
      assert.ok(changed.includes('language-addons/sql-schema/'), 'sql-schema folder missing');
      for (const k of changed) {
        assert.ok(
          k === 'language-addons/README.md' || k.startsWith('language-addons/sql-schema/'),
          `unexpected change: ${k}`,
        );
      }
      const readme = readFileSync(join(dir, 'language-addons/README.md'), 'utf8');
      assert.ok(
        readme.split(/\r?\n/).includes('### sql-schema (`language-addons/sql-schema/`)'),
        'sql-schema section missing',
      );
      assert.ok(
        readme.split(/\r?\n/).some((l) => l.startsWith('| [sqlfluff-sql-schema]')),
        'sql-schema row missing',
      );
    },
  );
});

test('[R45-16] the addon-author Where It Runs section names the core/ and README markers and no .github/ path', () => {
  const text = readFileSync(join(repoRoot, 'core', 'skills', 'addon-author', 'SKILL.md'), 'utf8');
  const lines = text.split(/\r?\n/);
  const start = lines.indexOf('## Where It Runs');
  assert.ok(start >= 0, 'Where It Runs heading missing');
  const next = lines.findIndex((l, i) => i > start && l.startsWith('## '));
  const section = lines.slice(start + 1, next < 0 ? undefined : next).join('\n');
  assert.ok(section.includes('`core/skills/pull-work/SKILL.md`'), 'core marker code span missing');
  assert.ok(section.includes('`language-addons/README.md`'), 'README marker code span missing');
  assert.ok(!section.includes('.github/'), 'section names a .github/ path');
});
