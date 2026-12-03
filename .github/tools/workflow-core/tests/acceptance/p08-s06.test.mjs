import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines, read } from '../../support/harness.mjs';

const PULL_WORK = '.github/skills/pull-work/SKILL.md';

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

test('[R120-03] pull-work never deletes Carry-forward entries and routes final Phase completion by Carry-forward state', () => {
  const text = read(PULL_WORK);
  const routeText = section(PULL_WORK, '## Route').join('\n');
  const reviewText = section(PULL_WORK, '## Review').join('\n');
  const briefText = section(PULL_WORK, '## Brief').join('\n');

  assert.match(
    text,
    /(?:never|not)\s+(?:delete|deletes|clear|clears|remove|removes)[^.\n]*Carry-forward|Carry-forward[^.\n]*(?:never|not)\s+(?:delete|deletes|clear|clears|remove|removes)/i,
    `${PULL_WORK} must state that /pull-work never deletes or clears entries from ## Carry-forward`,
  );

  assert.match(
    reviewText,
    /(?:Next:\s*carry-forward|`carry-forward`)/,
    `${PULL_WORK} ## Review must set Next: carry-forward when ## Carry-forward is non-empty at final Phase completion`,
  );
  assert.match(
    reviewText,
    /(?:Next:\s*done|`done`)/,
    `${PULL_WORK} ## Review must set Next: done when ## Carry-forward is empty at final Phase completion`,
  );

  assert.match(
    routeText,
    /carry-forward/,
    `${PULL_WORK} ## Route must include carry-forward in the Continue stop conditions`,
  );
  assert.match(
    briefText,
    /carry-forward/,
    `${PULL_WORK} ## Brief must include carry-forward in the Continue: line conditions`,
  );
  assert.match(
    briefText,
    /^Continue:\s*run \/work-planner <slug> in a fresh Conversation\.$/m,
    `${PULL_WORK} ## Brief must preserve the exact /work-planner Continue: line`,
  );
  assert.match(
    briefText,
    /Next:\s*done.*no Continue line|with `Next:\s*done`,\s*print no Continue line/i,
    `${PULL_WORK} ## Brief must print no Continue line when Next: done`,
  );
});

test('[Q-clean-plan-closing-overhead] empty Carry-forward at final Phase completion sets Next: done in the completion commit with zero extra overhead', () => {
  const reviewText = section(PULL_WORK, '## Review').join('\n');
  const routeText = section(PULL_WORK, '## Route').join('\n');
  const briefText = section(PULL_WORK, '## Brief').join('\n');
  const escalateText = section(PULL_WORK, '## Escalate Only').join('\n');
  const commitsText = section(PULL_WORK, '## Commits').join('\n');

  assert.match(
    reviewText,
    /Carry-forward[^.\n]*(?:empty|omitted)[^.\n]*Next:\s*done|Next:\s*done[^.\n]*Carry-forward[^.\n]*(?:empty|omitted)/i,
    `${PULL_WORK} ## Review must set Next: done directly when ## Carry-forward is empty/omitted`,
  );
  assert.match(
    commitsText,
    /phase completed/i,
    `${PULL_WORK} ## Commits must cover phase completed in a single transition commit`,
  );
  assert.match(
    routeText,
    /Next`\s*is\s*`done`:\s*give the brief with no Continue line/i,
    `${PULL_WORK} ## Route must stop at Next: done without a /work-planner Continue line`,
  );
  assert.match(
    briefText,
    /with `Next:\s*done`,\s*print no Continue line/i,
    `${PULL_WORK} ## Brief must emit no Continue line for Next: done`,
  );
  assert.doesNotMatch(
    escalateText,
    /Next:\s*done|final Phase completion/i,
    `${PULL_WORK} ## Escalate Only must not require a Developer question to close a clean Plan`,
  );
});

test('[R121-01] pull-work prints casual manual smoke probes once without tracking them or blocking Next: done', () => {
  const text = read(PULL_WORK);
  const briefText = section(PULL_WORK, '## Brief').join('\n');

  assert.ok(
    briefText.includes('Manual smoke probes (optional):'),
    `${PULL_WORK} ## Brief must include the exact marker "Manual smoke probes (optional):"`,
  );
  assert.ok(
    text.includes('/work-planner <slug> bug: <description>'),
    `${PULL_WORK} must include the exact marker "/work-planner <slug> bug: <description>"`,
  );
  assert.match(
    text,
    /smoke probe[^.\n]*(?:never|not)[^.\n]*Carry-forward|Carry-forward[^.\n]*(?:never|not)[^.\n]*smoke probe/i,
    `${PULL_WORK} must state that casual manual smoke probes never enter ## Carry-forward`,
  );
  assert.match(
    text,
    /smoke probe[^.\n]*(?:never|not)[^.\n]*(?:tracked|plan\.md|phase-NN\.md)/i,
    `${PULL_WORK} must state that casual manual smoke probes never enter tracked files`,
  );
  assert.match(
    text,
    /smoke probe[^.\n]*(?:never|not)[^.\n]*block[^.\n]*Next:\s*done/i,
    `${PULL_WORK} must state that casual manual smoke probes never block Next: done`,
  );
});
