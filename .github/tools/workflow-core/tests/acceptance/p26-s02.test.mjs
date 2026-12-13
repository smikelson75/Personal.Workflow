import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../support/harness.mjs';

const AGENT = '.github/agents/phase-lead.agent.md';

function section(heading) {
  const all = lines(AGENT);
  const start = all.findIndex((l) => l === heading || l.startsWith(`${heading} `));
  assert.ok(start !== -1, `${AGENT} must have a "${heading}" section`);
  let end = all.length;
  for (let i = start + 1; i < all.length; i += 1) {
    if (all[i].startsWith('## ')) {
      end = i;
      break;
    }
  }
  return all.slice(start + 1, end);
}

function fenced(sectionLines) {
  const out = [];
  let inside = false;
  for (const line of sectionLines) {
    if (/^\s*```/.test(line)) {
      inside = !inside;
      continue;
    }
    if (inside) out.push(line);
  }
  return out;
}

function hasAll(row, markers) {
  return markers.every((m) => row.includes(m));
}

function outputLine(prefix) {
  const row = fenced(section('## Output')).find((l) => l.startsWith(prefix));
  assert.ok(row !== undefined, `## Output block must have a line starting ${JSON.stringify(prefix)}`);
  return row;
}

test('[R99-12] phase-lead has a Senior stop section and Output lines for the three outcomes', () => {
  section('## Senior stop');
  for (const prefix of ['Outcome: retry - ', 'Files add: ', 'Decisions add: ', 'Outcome: fixture repair - ', 'Outcome: stop - ']) {
    outputLine(prefix);
  }
});

test('[R99-13] Senior stop returns exactly one outcome, names the stop triggers, and never adds Oracle or .workflow/ paths', () => {
  const s = section('## Senior stop');
  assert.ok(
    s.some((l) => l.includes('exactly one')),
    'Senior stop must have a line containing "exactly one"',
  );
  assert.ok(
    s.some((l) => hasAll(l, ['spec-gap', 'weakened-assertion', 'adr-candidate'])),
    'Senior stop must have a line containing spec-gap, weakened-assertion, and adr-candidate',
  );
  assert.ok(
    s.some((l) => l.startsWith('- Never') && hasAll(l, ['Oracle', '.workflow/'])),
    'Senior stop must have a "- Never" line containing Oracle and .workflow/',
  );
});

test('[R145-09] Senior stop Input line names the stop report, check output, diff, spec path, and Glossary', () => {
  const row = section('## Senior stop').find((l) => l.startsWith('- Input:'));
  assert.ok(row !== undefined, 'Senior stop must have a line starting "- Input:"');
  for (const m of ['stop report', 'check output', 'diff', 'spec path', '.workflow/language.md']) {
    assert.ok(row.includes(m), `line starting "- Input:" must contain: ${m}`);
  }
});

test('[R147-09] Senior stop defines fixture repair as zero assert change and the Output line names test paths and the change', () => {
  const s = section('## Senior stop');
  assert.ok(
    s.some((l) => hasAll(l, ['fixture repair', 'zero', 'assert'])),
    'Senior stop must have a line containing fixture repair, zero, and assert',
  );
  const row = outputLine('Outcome: fixture repair - ');
  for (const m of ['<test paths>', '<what changes and why>']) {
    assert.ok(row.includes(m), `Outcome: fixture repair line must contain: ${m}`);
  }
});

test('[R147-10] Review round specifies regression cases and Output has a Regression line', () => {
  const s = section('## Review round');
  assert.ok(
    s.some((l) => hasAll(l, ['Regression:', 'black-box', 'pin'])),
    'Review round must have a line containing Regression:, black-box, and pin',
  );
  outputLine('Regression: M<n> - <scenario ID> - <test path> - <failing input>');
});
