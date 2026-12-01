import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../support/harness.mjs';

const PULL_WORK = '.github/skills/pull-work/SKILL.md';

function dispatch() {
  const all = lines(PULL_WORK);
  const start = all.findIndex((l) => l === '## Dispatch' || l.startsWith('## Dispatch '));
  assert.ok(start !== -1, `${PULL_WORK} must have a "## Dispatch" heading`);
  let end = all.length;
  for (let i = start + 1; i < all.length; i += 1) {
    if (all[i].startsWith('## ')) {
      end = i;
      break;
    }
  }
  return all.slice(start + 1, end);
}

function hasLine(sec, markers) {
  return sec.some((l) => markers.every((m) => l.includes(m)));
}

test('[R97-06] Dispatch has a line naming `junior` and junior-engineer, and a line naming `senior` and senior-engineer', () => {
  const sec = dispatch();
  assert.ok(hasLine(sec, ['`junior`', 'junior-engineer']), '## Dispatch must have one line containing: `junior` | junior-engineer');
  assert.ok(hasLine(sec, ['`senior`', 'senior-engineer']), '## Dispatch must have one line containing: `senior` | senior-engineer');
});

test('[R97-07] Dispatch has a line naming `delegate` and `junior`', () => {
  assert.ok(hasLine(dispatch(), ['`delegate`', '`junior`']), '## Dispatch must have one line containing: `delegate` | `junior`');
});

test('[R97-08] Dispatch has no line containing coder', () => {
  const sec = dispatch();
  assert.ok(sec.length > 0, '## Dispatch must not be empty');
  const bad = sec.filter((l) => /\bcoder\b/.test(l));
  assert.deepEqual(bad, [], 'no ## Dispatch line may contain the word coder');
});

test('[R98-07] Dispatch has one line with Done when, the locked-test diff command, and card-check.mjs', () => {
  const markers = ['Done when', 'git diff --exit-code <Tests locked> -- <Oracle>', 'card-check.mjs <slug> <SNN>'];
  assert.ok(hasLine(dispatch(), markers), `## Dispatch must have one line containing: ${markers.join(' | ')}`);
});

test('[R98-08] the Dispatch line with fixture-leak.mjs names `junior` and `senior`', () => {
  const found = dispatch().filter((l) => l.includes('fixture-leak.mjs'));
  assert.ok(found.length > 0, '## Dispatch must have a line containing fixture-leak.mjs');
  assert.ok(
    found.some((l) => l.includes('`junior`') && l.includes('`senior`')),
    'the fixture-leak.mjs line must contain `junior` and `senior`',
  );
});

test('[Q-no-cold-start-on-small-work] Dispatch has one line naming `main`, inline, and no engineer agent', () => {
  const markers = ['`main`', 'inline', 'no engineer agent'];
  assert.ok(hasLine(dispatch(), markers), `## Dispatch must have one line containing: ${markers.join(' | ')}`);
});
