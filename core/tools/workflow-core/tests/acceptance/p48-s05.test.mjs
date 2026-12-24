import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../support/harness.mjs';

const PULL = 'core/skills/pull-work/SKILL.md';
const CODE_REVIEW = 'core/agents/code-review.agent.md';
const PHASE_LEAD = 'core/agents/phase-lead.agent.md';

const BULLET = '- Lint Exceptions:';
const FINDING_FORM =
  '<path>:<line> - Contract & Edge Cases - avoidable Lint Exception <rule> - proof: <the change that satisfies the rule and keeps the behavior>';

const plain = (line) => line.replaceAll('`', '');

function section(path, heading) {
  const all = lines(path);
  const start = all.findIndex((line) => line === heading || line.startsWith(`${heading} `));
  assert.notEqual(start, -1, `${path} lacks the "${heading}" section`);
  let end = all.findIndex((line, i) => i > start && line.startsWith('## '));
  if (end === -1) end = all.length;
  return all.slice(start + 1, end);
}

function only(where, sectionLines, matches, what) {
  const found = sectionLines.filter(matches);
  assert.equal(found.length, 1, `${where}: expected exactly one ${what}, found ${found.length}`);
  return found[0];
}

function starting(where, sectionLines, start) {
  return only(where, sectionLines, (line) => line.startsWith(start), `line starting "${start}"`);
}

function holds(where, line, markers) {
  for (const marker of markers) {
    assert.ok(plain(line).includes(plain(marker)), `${where} must hold: ${marker}`);
  }
}

const review = () => section(PULL, '## Review');
const lintBullet = () => starting(`${PULL} ## Review`, review(), BULLET);

test('[R198-07] Review has one Lint Exceptions bullet before step 2 and Branch Landing step 1 names it', () => {
  const all = review();
  const bullet = lintBullet();
  const formatting = starting(`${PULL} ## Review`, all, '- Formatting commits:');
  const step2 = starting(`${PULL} ## Review`, all, '2.');
  assert.ok(
    all.indexOf(formatting) < all.indexOf(bullet) && all.indexOf(bullet) < all.indexOf(step2),
    'the - Lint Exceptions: bullet must stand after - Formatting commits: and before step 2',
  );
  holds('the - Lint Exceptions: bullet', bullet, [
    'node .github/skills/pull-work/scripts/review-exceptions.mjs',
    'sweep',
    'refix',
    'merge',
    'Contract & Edge Cases',
    'no other lens',
  ]);
  // The marker may open a sentence ("Exit 3 stops ...").
  assert.match(bullet, /\bexit 3\b/i, 'the - Lint Exceptions: bullet must hold: exit 3');

  const landing = starting(`${PULL} ## Branch Landing`, section(PULL, '## Branch Landing'), '1.');
  holds('step 1 of ## Branch Landing', landing, [BULLET]);
});

test('[R198-08] Review step 4 drops an avoidable Lint Exception note that has no proof', () => {
  const step4 = starting(`${PULL} ## Review`, review(), '4. Drop every note');
  holds('step 4 of ## Review', step4, ['avoidable Lint Exception', 'proof:', 'no failing input or proof']);
});

test('[R198-09] phase-lead has an Avoidable Lint Exception bullet and the Exit 0 line names the finding', () => {
  const bullet = starting(
    `${PHASE_LEAD} ## Review round`,
    section(PHASE_LEAD, '## Review round'),
    '- Avoidable Lint Exception:',
  );
  holds('the - Avoidable Lint Exception: bullet', bullet, [
    'removes the comment',
    'locked test',
    'Regression:',
    'planned',
  ]);
  const exit0 = only(
    `${PULL} ## Review`,
    review(),
    (line) => line.trimStart().startsWith('- Exit 0: write one'),
    '"Exit 0: write one" line',
  );
  holds('the Exit 0: write one line', exit0, ['avoidable Lint Exception']);
});

test('[R198-10] with the Lint Exceptions bullet, Review still dispatches exactly three lenses in one batch', () => {
  lintBullet();

  const all = review();
  const lenses = starting(`${PULL} ## Review`, all, '- Lenses:');
  holds('the - Lenses: line', lenses, ['three', 'one parallel batch']);

  const bullets = [];
  for (let i = all.indexOf(lenses) + 1; i < all.length && /^\s+- /.test(all[i]); i += 1) {
    bullets.push(all[i]);
  }
  assert.equal(bullets.length, 3, `expected exactly three indented lens bullets, found ${bullets.length}`);
});

test('[R122-14] code-review and the lens prompt state the Lint Exception finding form as the one exception', () => {
  const agent = lines(CODE_REVIEW).join('\n');
  const prompt = only(
    `${PULL} ## Review`,
    review(),
    (line) => line.trimStart().startsWith('Every lens prompt'),
    '"Every lens prompt" line',
  );
  holds(CODE_REVIEW, agent, [FINDING_FORM, 'the one exception', 'Skip style, naming, and preference']);
  holds('the Every lens prompt line', prompt, [FINDING_FORM, 'the one exception']);
});
