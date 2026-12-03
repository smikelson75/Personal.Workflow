import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines, read } from '../../support/harness.mjs';

const SKILL_MD = '.github/skills/brain-storm/SKILL.md';
const CONTEXT_FORMAT = '.github/skills/brain-storm/references/CONTEXT-FORMAT.md';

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

test('[R115-01] brain-storm Ground First traces to Product Interfaces and checks sibling specs by touchpoint', () => {
  const groundFirst = section(SKILL_MD, '## 1. Ground First').join('\n');

  assert.ok(groundFirst.includes('explore'), 'Ground First must instruct the explore subagent');
  assert.ok(
    groundFirst.includes('## Product Interfaces'),
    'Ground First must trace referenced flags/behaviors to ## Product Interfaces',
  );
  assert.match(
    groundFirst,
    /unexposed|internal-only|dead/i,
    'Ground First must report unexposed, internal-only, or dead flags/behaviors',
  );
  assert.match(groundFirst, /\bQ1\b/, 'Ground First must report unexposed/dead items before Q1');

  assert.match(
    groundFirst,
    /\.workflow\/specs\/\*\.md|\.workflow\/specs\//,
    'Ground First must check sibling .workflow/specs/*.md',
  );
  assert.match(groundFirst, /touchpoint/i, 'Ground First must check sibling specs by touchpoint');
  assert.match(
    groundFirst,
    /full[- ]read/i,
    'Ground First must instruct checking sibling specs without full-reading every spec',
  );
  assert.match(
    groundFirst,
    /\bnone\b/i,
    'Ground First must state that sibling-spec check reports none when .workflow/specs/ is absent',
  );
});

test('[R115-02] CONTEXT-FORMAT.md and brain-storm SKILL.md document multi-product amend syntax and Run order exit brief', () => {
  const formatText = read(CONTEXT_FORMAT);
  const skillText = read(SKILL_MD);

  assert.match(
    formatText,
    /multi-product/i,
    'CONTEXT-FORMAT.md must document multi-product amend syntax',
  );
  assert.match(
    formatText,
    /Builds on:.*`[^`]+`,\s*`[^`]+`/,
    'CONTEXT-FORMAT.md must document comma-separated backticked Builds on: files',
  );
  assert.match(
    formatText,
    /-\s*R(?:<n>|\d+)\s*-\s*`[^`]+`:\s*.*Accept:/,
    'CONTEXT-FORMAT.md must document per-requirement - R<n> - `<slug>`: <behavior>. Accept: <signal>. syntax',
  );
  assert.match(
    formatText,
    /single-product/i,
    'CONTEXT-FORMAT.md must document that single-product Sessions omit the slug prefix',
  );
  assert.match(
    formatText,
    /retired/i,
    'CONTEXT-FORMAT.md must document that retired requirement lines remain unprefixed',
  );

  assert.match(
    skillText,
    /multi-product/i,
    'brain-storm SKILL.md must document multi-product amend Sessions',
  );
  assert.match(
    skillText,
    /Run order:\s*1\.\s*\/behavior-spec/,
    'brain-storm SKILL.md exit brief must document Run order: 1. /behavior-spec ...',
  );
  assert.ok(
    skillText.includes('Run order: any order'),
    'brain-storm SKILL.md exit brief must document Run order: any order',
  );
});
