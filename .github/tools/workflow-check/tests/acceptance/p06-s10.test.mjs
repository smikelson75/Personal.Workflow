import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runCheck } from '../support/harness.mjs';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..');
const GLOSSARY = '.workflow/language.md';

const EXPECTED_TERMS = [
  "- `Session Chain` - the final, non-superseded Sessions that together hold current truth for a product.",
  "- `Workflow Folder` - the `.workflow/` directory a run reads. Code: `.workflow/`",
  "- `Project Pointer` - one entry in the Home Repo's AGENTS.md naming a Project Repo and its role: `co-changed`, `read-only reference`, or `peer-impact`. Avoid: sibling pointer.",
  "- `Launch Script` - the Home Repo script that starts a Harness in a Project Repo with the Home Repo and the stack's Language Add-on, or prints the workflow version. Avoid: wrapper, start script.",
  "- `Update Script` - the script shipped in `Personal.Workflow` that copies Workflow Core and Language Add-ons into a Home Repo and prints the version. Avoid: sync script, installer.",
  "- `Coordination Playbook` - the Workflow Core document describing needs-first ordering of changes across Project Repos with existing skills. Avoid: runbook.",
];
const EXPECTED_RETIRED = [
  "- `Apply Observation` -> `Fix Cause` - the fixable record is now a Cause. Retired by `context-2026-11-28-2052.md`.",
  "- `Ledger` -> `Review Record` - state now held in the Review Record; changes reported in the Executive Summary. Retired by `context-2026-11-28-1748.md`.",
];

function section(lines, heading) {
  const start = lines.findIndex((l) => l.trim() === heading);
  assert.notEqual(start, -1, `no ${heading} heading`);
  const out = [];
  for (let i = start + 1; i < lines.length; i++) {
    if (/^## /.test(lines[i])) break;
    out.push(lines[i]);
  }
  return out;
}

function readGlossaryLines() {
  return readFileSync(resolve(REPO_ROOT, GLOSSARY), 'utf8').split(/\r?\n/).map((l) => l.trimEnd());
}

// Read-only run of the CLI against the real repo folder.
function runRepo() {
  return runCheck({ cwd: REPO_ROOT });
}

test('[R88-01] repo Glossary holds the six Terms and exactly the two Retired lines, with no error Finding at it', () => {
  const lines = readGlossaryLines();
  const terms = section(lines, '## Terms');
  for (const expected of EXPECTED_TERMS) {
    assert.ok(terms.includes(expected), `missing Term line: ${expected}`);
  }
  const retired = section(lines, '## Retired').filter((l) => l.trim() !== '');
  assert.deepEqual(retired, EXPECTED_RETIRED);

  const result = runRepo();
  const errs = result.stdout.split(/\r?\n/).filter((l) => l.startsWith(`${GLOSSARY}:`) && /: error: /.test(l));
  assert.deepEqual(errs, [], `error Findings at ${GLOSSARY}:\n${errs.join('\n')}`);
});

test('[Q-repo-baseline-r85-r91] repo Workflow Folder has 0 errors, 0 glossary-size, 0 retired-term at or before the retiring Session', () => {
  const live = new Map();
  for (const l of section(readGlossaryLines(), '## Retired')) {
    const m = /^- `([^`]+)` -> .*Retired by `([^`]+)`/.exec(l);
    if (m) live.set(m[1], m[2]);
  }
  assert.equal(live.size, 2, 'expected two Retired lines');

  const result = runRepo();
  const out = result.stdout.split(/\r?\n/);

  const errors = out.filter((l) => /^\S+:\d+: error: /.test(l));
  assert.deepEqual(errors, [], `error Findings:\n${errors.join('\n')}`);

  const size = out.filter((l) => /: warning: excess\/glossary-size:/.test(l));
  assert.deepEqual(size, [], `glossary-size warnings:\n${size.join('\n')}`);

  const bad = [];
  for (const l of out) {
    const m = /^(\S+?):\d+: warning: vocabulary\/retired-term: (.*)$/.exec(l);
    if (!m) continue;
    const file = m[1].split('/').pop();
    for (const [term, by] of live) {
      if (m[2].includes(term) && file <= by) bad.push(l);
    }
  }
  assert.deepEqual(bad, [], `retired-term warnings at or before the retiring Session:\n${bad.join('\n')}`);
});
