import assert from 'node:assert/strict';
import { test } from 'node:test';
import { files, lines } from '../../support/harness.mjs';

function stale(line) {
  if (/\bcoder\b/i.test(line)) return true;
  return (line.includes('`delegate`') || line.includes('Tier: delegate')) && !line.includes('junior');
}

test('[R100-02] live docs under .github name the engineers, not coder or stale delegate', () => {
  const targets = files('.github').filter((p) => !p.includes('/tests/'));
  const offenders = [];
  for (const path of targets) {
    lines(path).forEach((line, i) => {
      if (stale(line)) offenders.push(`${path}:${i + 1}`);
    });
  }
  assert.deepEqual(offenders, [], `stale coder/delegate at ${offenders.length} lines: ${offenders.join(', ')}`);
});
