import assert from 'node:assert/strict';
import test from 'node:test';
import { lines, read } from '../../support/harness.mjs';

const AGENTS = [
  '.github/agents/junior-engineer.agent.md',
  '.github/agents/senior-engineer.agent.md',
];

function reportItems(rel) {
  const all = lines(rel);
  const at = all.findIndex((l) => l.trim() === 'Report:');
  assert.ok(at >= 0, `${rel} has a "Report:" line`);
  const items = [];
  for (let i = at + 1; i < all.length; i += 1) {
    if (all[i].startsWith('- ')) items.push(all[i]);
    else if (all[i].trim() !== '' && items.length > 0) break;
  }
  return items;
}

test('[R152-06] each engineer has a Long runs line and Exit code report markers', () => {
  for (const rel of AGENTS) {
    const longRuns = lines(rel).filter((l) => l.startsWith('- **Long runs:**'));
    assert.equal(longRuns.length, 1, `${rel} has exactly one "- **Long runs:**" line`);
    for (const marker of ['timeout above', 'completion notice', 'never poll', 'does not grant']) {
      assert.ok(longRuns[0].includes(marker), `${rel} Long runs line contains "${marker}"`);
    }
    const exitItem = reportItems(rel).find(
      (l) => l.includes('`Exit code: <n>`') && l.includes('`Exit code: not read`'),
    );
    assert.ok(exitItem, `${rel} Report list has an item with both Exit code markers`);
  }
});

test('[R153-02] each engineer has a Mutation line forbidding the mutation tool', () => {
  for (const rel of AGENTS) {
    const hit = lines(rel).find(
      (l) =>
        l.startsWith('- **Mutation:**') &&
        l.includes('run the mutation gate or any mutation tool; /pull-work reruns it'),
    );
    assert.ok(hit, `${rel} has a "- **Mutation:**" line with the no-mutation-tool rule`);
  }
});

test('[Q-engine-only-in-gate] neither engineer names a mutation script', () => {
  for (const rel of AGENTS) {
    const text = read(rel);
    for (const name of ['mutation-run.mjs', 'mutation-round.mjs', 'mutation-gate.mjs']) {
      assert.ok(!text.includes(name), `${rel} does not contain ${name}`);
    }
  }
});
