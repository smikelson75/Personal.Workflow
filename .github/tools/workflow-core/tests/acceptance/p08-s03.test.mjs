import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines, read } from '../../support/harness.mjs';

const FILE = '.github/skills/behavior-spec/SKILL.md';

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
  return all.slice(start + 1, end).join('\n');
}

test('[R117-01] behavior-spec handles sibling-spec collisions without silent edits, prints Run order, and redirects or escalates with drafted prompts', () => {
  const text = read(FILE);

  assert.match(
    text,
    /never\s+(?:silently\s+)?edits?\b[^\n.]*sibling\s+spec/i,
    `${FILE} must state that it never silently edits sibling specs`,
  );
  assert.match(
    text,
    /never\s+edits?\s+(?:any\s+)?`?plan\.md`?/i,
    `${FILE} must state that it never edits any plan.md`,
  );
  assert.ok(
    text.includes('Run order:') && text.includes('Run order: any order'),
    `${FILE} must document both \`Run order:\` and \`Run order: any order\``,
  );
  assert.match(
    text,
    /R#[\s\S]{0,240}\/brain-storm[\s\S]{0,240}prompt/i,
    `${FILE} must redirect to /brain-storm with a drafted prompt when an R# change is needed`,
  );
  assert.match(
    text,
    /escalat[\s\S]{0,300}\/behavior-spec\s+<sibling-slug>/i,
    `${FILE} must escalate with a drafted /behavior-spec <sibling-slug> prompt when within settled R# boundaries`,
  );
});

test('[R117-02] behavior-spec derives touchpoints and greps sibling .workflow/specs/*.md, opening only matching sections', () => {
  const text = read(FILE);

  assert.match(text, /\btouchpoints?\b/i, `${FILE} must mention deriving touchpoints`);
  assert.match(
    text,
    /grep[\s\S]{0,120}\.workflow\/specs\/\*\.md/i,
    `${FILE} must instruct grepping sibling .workflow/specs/*.md`,
  );
  assert.match(
    text,
    /open(?:s|ing)?\s+only\s+(?:the\s+)?matching\s+section/i,
    `${FILE} must instruct opening only the matching section(s) of sibling specs`,
  );
});

test('[Q-touchpoint-scoped-sibling-spec-read] behavior-spec opens 0 sibling spec files on 0 hits or no sibling specs and never full-reads all sibling specs', () => {
  const text = read(FILE);

  assert.match(
    text,
    /(?:no\s+sibling\s+spec|0\s+touchpoints?|0\s+(?:touchpoint\s+)?(?:grep\s+)?hits?)[\s\S]{0,120}0\s+sibling\s+spec/i,
    `${FILE} must state that 0 sibling spec files are opened when 0 touchpoints match or no sibling spec exists`,
  );
  assert.match(
    text,
    /(?:never|rather\s+than)\s+full-read(?:s|ing)?\s+all\s+sibling\s+specs?/i,
    `${FILE} must forbid full-reading all sibling specs`,
  );
  assert.match(
    text,
    /open(?:s|ing)?\s+only\s+(?:the\s+)?matching\s+section/i,
    `${FILE} must open only matching sections when hits occur`,
  );
});

test('[R118-01] behavior-spec Self-Check checks Shared-artifact conflict across all requirements including unchanged ones on an amendment and blocks writing', () => {
  const selfCheck = section(FILE, '## Self-Check');

  assert.ok(
    selfCheck.includes('**Shared-artifact conflict**'),
    `${FILE} ## Self-Check must include **Shared-artifact conflict**`,
  );
  assert.match(
    selfCheck,
    /unchanged[\s\S]{0,80}amendment|amendment[\s\S]{0,80}unchanged/i,
    `${FILE} ## Self-Check must cover unchanged requirements on an amendment`,
  );
  assert.match(
    selfCheck,
    /(?:not\s+written|do\s+not\s+write|block(?:s|ed)?\s+(?:from\s+)?writing)[\s\S]{0,120}(?:resolv|escalat)/i,
    `${FILE} ## Self-Check must block writing until resolved or escalated`,
  );
});

test('[R118-02] behavior-spec Self-Check checks Bounded retry/loop termination requiring bound/stop condition and terminal failure outcome before writing', () => {
  const selfCheck = section(FILE, '## Self-Check');

  assert.ok(
    selfCheck.includes('**Bounded retry/loop termination**'),
    `${FILE} ## Self-Check must include **Bounded retry/loop termination**`,
  );
  assert.match(
    selfCheck,
    /bound(?:\/stop\s+condition|\s+or\s+stop\s+condition)?/i,
    `${FILE} ## Self-Check must require a bound/stop condition`,
  );
  assert.match(
    selfCheck,
    /terminal\s+failure\s+outcome/i,
    `${FILE} ## Self-Check must require a terminal failure outcome before writing`,
  );
  assert.match(
    selfCheck,
    /(?:not\s+written|do\s+not\s+write|before\s+writing)/i,
    `${FILE} ## Self-Check must block writing until the check passes`,
  );
});
