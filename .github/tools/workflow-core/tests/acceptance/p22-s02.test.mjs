import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { lines, repoRoot } from '../../support/harness.mjs';

const OLD_FOLDER = 'language-' + 'skills';

const TERMS = [
  'Behavior Spec', 'Plan', 'Phase', 'Slice', 'Card', 'Scenario', 'Tier', 'Gate',
  'Phase Review', 'Setup-Card Approval', 'Oracle', 'Traceability', 'ADR',
];

function termsSection() {
  const all = lines('.workflow/language.md');
  const start = all.findIndex((l) => l.trim() === '## Terms');
  assert.notEqual(start, -1, '.workflow/language.md has a ## Terms heading');
  let end = all.length;
  for (let i = start + 1; i < all.length; i += 1) {
    if (/^##\s/.test(all[i])) { end = i; break; }
  }
  return all.slice(start + 1, end);
}

const entryOf = (section, term) => section.filter((l) => l.startsWith(`- \`${term}\` -`));

test('[R29-01] the Glossary defines the 13 workflow terms once each, with Slice and Card separate', () => {
  const section = termsSection();
  for (const term of TERMS) {
    assert.equal(entryOf(section, term).length, 1, `exactly one entry for ${term}`);
  }
  assert.equal(entryOf(section, 'Slice Card').length, 0, 'no merged Slice Card entry');
  const addon = entryOf(section, 'Language Add-on');
  assert.equal(addon.length, 1, 'one Language Add-on entry');
  assert.ok(addon[0].includes('Code: `language-addons/`'), 'Language Add-on records Code: `language-addons/`');
});

test('[R29-02] workflow-check exits 0 with 0 errors on this repository', () => {
  const res = spawnSync(process.execPath, ['.github/tools/workflow-check/bin/workflow-check.mjs'], {
    cwd: repoRoot,
    encoding: 'utf8',
  });
  assert.equal(res.status, 0, `exit 0; stderr: ${res.stderr}`);
  const out = res.stdout.trimEnd().split(/\r?\n/);
  assert.ok(out[out.length - 1].startsWith('workflow-check: 0 errors'), `last line: ${out[out.length - 1]}`);
});

test('[R30-01] the stack Language Add-ons live under language-addons and the old folder is gone', () => {
  for (const stack of ['csharp', 'node-javascript', 'node-typescript']) {
    const abs = join(repoRoot, 'language-addons', stack);
    assert.ok(existsSync(abs) && statSync(abs).isDirectory(), `language-addons/${stack}/ is a folder`);
  }
  assert.equal(existsSync(join(repoRoot, OLD_FOLDER)), false, 'the old add-on folder does not exist');
});

test('[R30-02] no tracked file outside Sessions and Specs names the old add-on folder', () => {
  const res = spawnSync(
    'git',
    ['grep', '-l', '-F', OLD_FOLDER, '--', '.', ':!.workflow/sessions/', ':!.workflow/specs/'],
    { cwd: repoRoot, encoding: 'utf8' },
  );
  assert.equal(res.status, 1, `git grep finds no match (exit 1); stdout: ${res.stdout} stderr: ${res.stderr}`);
  assert.equal(res.stdout.trim(), '', 'no file listed');
});

test('[R30-03] the four prior Session files each have exactly one commit', () => {
  const sessions = [
    'context-2026-11-20-1124.md',
    'context-2026-11-21-1442.md',
    'context-2026-11-21-1750.md',
    'context-2026-11-21-1859.md',
  ];
  for (const name of sessions) {
    const res = spawnSync('git', ['log', '--format=%H', '--', `.workflow/sessions/${name}`], {
      cwd: repoRoot,
      encoding: 'utf8',
    });
    assert.equal(res.status, 0, `git log runs for ${name}`);
    const commits = res.stdout.trim().split(/\r?\n/).filter(Boolean);
    assert.equal(commits.length, 1, `${name} has exactly 1 commit`);
  }
});
