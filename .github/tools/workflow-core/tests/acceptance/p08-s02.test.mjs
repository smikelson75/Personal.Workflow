import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines, read } from '../../support/harness.mjs';

const SKILL = '.github/skills/behavior-spec/SKILL.md';

function section(rel, heading) {
  const all = lines(rel);
  const start = all.findIndex((l) => l === heading || l.startsWith(`${heading} `));
  assert.ok(start !== -1, `${rel} must have a "${heading}" heading`);
  let end = all.length;
  for (let i = start + 1; i < all.length; i += 1) {
    if (all[i].startsWith('## ')) {
      end = i;
      break;
    }
  }
  return all.slice(start + 1, end);
}

test('[R115-03] behavior-spec Inputs filters multi-product amend Sessions by target slug', () => {
  const inputs = section(SKILL, '## Inputs').join('\n');

  assert.match(inputs, /multi-product\s+`?amend`?/i, '## Inputs must cover multi-product amend Sessions');
  assert.match(inputs, /`<(?:artifact-)?slug>`:/, '## Inputs must specify the `<slug>:` prefix for multi-product amend entries');
  assert.match(inputs, /\buntagged\b/i, '## Inputs must include untagged R# entries in ancestry');
  assert.match(inputs, /\bretire/i, '## Inputs must include retirements in ancestry');
  assert.match(inputs, /\bancest/i, '## Inputs must scope untagged entries and retirements to the target slug ancestry');
  assert.match(inputs, /\bother\s+products?/i, '## Inputs must leave other Products entries out of the current run');
  assert.match(inputs, /\/behavior-spec/i, '## Inputs must leave other Products R# entries to their own /behavior-spec runs');
});

test('[R116-01] behavior-spec Self-Check verifies examples against Product Interfaces and redirects to /brain-storm if missing', () => {
  const selfCheck = section(SKILL, '## Self-Check').join('\n');

  assert.match(selfCheck, /##\s*Product Interfaces/, '## Self-Check must reference ## Product Interfaces');
  assert.match(selfCheck, /\bwhen\b/i, '## Self-Check must check the example when clause');
  assert.match(selfCheck, /\breject/i, '## Self-Check must reject invalid examples');
  assert.match(selfCheck, /\binternal\b/i, '## Self-Check must reject examples driving an internal helper');
  assert.match(selfCheck, /\bunverified\b/i, '## Self-Check must reject examples driving an unverified entry point');
  assert.match(selfCheck, /\bredirect/i, '## Self-Check must redirect when a required interface is missing');
  assert.match(selfCheck, /\/brain-storm/i, '## Self-Check must redirect to /brain-storm when an interface is missing');
});

test('[R116-02] behavior-spec inspects real samples or renderers for external formats and stays read-only on sessions and blind to plans', () => {
  const text = read(SKILL);
  const skillLines = lines(SKILL);

  assert.match(text, /\bexternal(?:ly\s+imposed)?\s+format/i, 'SKILL.md must address external formats');
  assert.match(text, /\breal\s+sample\b/i, 'SKILL.md must require inspecting at least one real sample');
  assert.match(text, /\brenderer\b/i, 'SKILL.md must allow inspecting an existing renderer');
  assert.match(text, /\bparser\b/i, 'SKILL.md must allow inspecting an existing parser');

  assert.ok(
    skillLines.some((l) => l.includes('.workflow/sessions/') && /read-only|never\s+(?:edit|modify|write)/i.test(l)),
    'SKILL.md must state that .workflow/sessions/ is read-only',
  );
  assert.ok(
    skillLines.some((l) => l.includes('.workflow/plans/') && /(?:do\s+not|never)\s+read/i.test(l)),
    'SKILL.md must forbid reading .workflow/plans/',
  );
  assert.ok(
    skillLines.some(
      (l) => (l.includes('.workflow/plans/') || l.includes('plan.md')) && /(?:never|do\s+not)\s+.*edit/i.test(l),
    ),
    'SKILL.md must forbid editing .workflow/plans/ or plan.md',
  );
});
