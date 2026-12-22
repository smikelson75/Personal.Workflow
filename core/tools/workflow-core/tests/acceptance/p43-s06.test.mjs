// P43 S06: the /queue skill triage section proposes a Relief for harm that happens now, and extends or reroutes one.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../support/harness.mjs';

const SKILL_FILE = join(repoRoot, 'core/skills/queue/SKILL.md');

function textLines(text) {
  return text.split('\n').map((l) => (l.endsWith('\r') ? l.slice(0, -1) : l));
}

// The lines of the `## Triage` section, without its heading.
function triage() {
  assert.ok(existsSync(SKILL_FILE), 'core/skills/queue/SKILL.md exists');
  const all = textLines(readFileSync(SKILL_FILE, 'utf8'));
  const start = all.indexOf('## Triage');
  assert.ok(start >= 0, 'SKILL.md holds a `## Triage` heading');
  let end = all.length;
  for (let i = start + 1; i < all.length; i += 1) {
    if (all[i].startsWith('## ')) {
      end = i;
      break;
    }
  }
  return all.slice(start + 1, end);
}

// The block of one step: its line and the lines after it, up to the next step, rule line, or heading.
function stepBlock(section, label) {
  const at = section.findIndex((l) => l.startsWith(label));
  assert.ok(at >= 0, `the Triage section holds a line that starts ${label}`);
  const out = [section[at]];
  for (let i = at + 1; i < section.length; i += 1) {
    const l = section[i];
    if (/^\d+\. /.test(l) || /^- [A-Z][A-Za-z ]*:/.test(l) || l.startsWith('#')) break;
    out.push(l);
  }
  return out.join('\n');
}

function ruleLine(section, label) {
  const found = section.filter((l) => l.startsWith(label));
  assert.equal(found.length, 1, `the Triage section holds one line that starts ${label}`);
  return found[0];
}

// `words` are matched as whole words, so `now` is not found in `known` and `1` is not found in `10`.
function assertHolds(text, words, where) {
  for (const word of words) assert.match(text, new RegExp(`(?<![\\w-])${word}(?![\\w-])`), `${where} holds ${word}`);
}

test('[R188-12] step 2 holds the Relief changes and fields, and Urgent need says when to propose a Relief', () => {
  const section = triage();
  assertHolds(stepBlock(section, '2. Changes:'), ['add-relief', 'amend-relief', 'route', 'phases'], 'step 2');
  assertHolds(ruleLine(section, '- Urgent need:'), ['Relief', 'Feature', 'now', 'one line'], '- Urgent need:');
});

test('[R190-15] Relief changes names how to extend or reroute, and Pending Relief names Branch Landing', () => {
  const section = triage();
  assertHolds(ruleLine(section, '- Relief changes:'), ['amend-relief', 'phases', '1', 'route'], '- Relief changes:');
  assertHolds(ruleLine(section, '- Pending Relief:'), ['Branch Landing'], '- Pending Relief:');
});
