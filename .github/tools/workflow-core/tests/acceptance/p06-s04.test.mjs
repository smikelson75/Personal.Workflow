import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../support/harness.mjs';

const WORK_PLANNER = '.github/skills/work-planner/SKILL.md';

function sectionByPrefix(rel, headingPrefix) {
  const all = lines(rel);
  const start = all.findIndex((l) => l.startsWith(headingPrefix));
  assert.ok(start !== -1, `${rel} must have a heading starting "${headingPrefix}"`);
  let end = all.length;
  for (let i = start + 1; i < all.length; i += 1) {
    if (/^#{1,6} /.test(all[i])) {
      end = i;
      break;
    }
  }
  return all.slice(start + 1, end);
}

const setup = () => sectionByPrefix(WORK_PLANNER, '### Setup Build');

function lineStarting(sec, prefix, markers) {
  const found = sec.find((l) => l.startsWith(prefix));
  assert.ok(found !== undefined, `### Setup Build must have a line starting "${prefix}"`);
  for (const m of markers) {
    assert.ok(found.includes(m), `line starting "${prefix}" must contain "${m}"`);
  }
  return found;
}

test('[R96-01] Setup Build Dispatch line names senior-engineer and Done when; no coder.agent.md or "in this session"', () => {
  const sec = setup();
  lineStarting(sec, '- Dispatch:', ['senior-engineer', 'Done when']);
  for (const bad of ['coder.agent.md', 'in this session']) {
    const hit = sec.find((l) => l.includes(bad));
    assert.ok(hit === undefined, `no line of ### Setup Build may contain "${bad}": ${hit}`);
  }
});

test('[R96-02] Setup Build Pass line names card-check.mjs <slug> <SNN> and the build commit message', () => {
  lineStarting(setup(), '- Pass:', ['card-check.mjs <slug> <SNN>', 'build(<slug>): <slice name>']);
});

test('[R96-03] Setup Build Stop line names card-check.mjs <slug> <SNN> --revert', () => {
  lineStarting(setup(), '- Stop:', ['card-check.mjs <slug> <SNN> --revert']);
});

test('[R96-04] Setup Build Retry and Blocked lines carry their markers', () => {
  const sec = setup();
  lineStarting(sec, '- Retry:', ['once more', 'network']);
  lineStarting(sec, '- Blocked:', [
    'Diagnosis',
    'Next: blocked SNN',
    'Continue: run /work-planner <slug> in a fresh Conversation.',
  ]);
});

test('[R96-05] Setup Build Then line names Phase Review; Commits table has the setup Card blocked row', () => {
  lineStarting(setup(), '- Then:', ['Phase Review']);
  const commits = sectionByPrefix(WORK_PLANNER, '## Commits');
  const row = commits.find(
    (l) => l.startsWith('|') && l.includes('setup Card blocked') && l.includes('docs(<slug>): block SNN'),
  );
  assert.ok(row !== undefined, '## Commits table must have a row containing "setup Card blocked" and "docs(<slug>): block SNN"');
});
