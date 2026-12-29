import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const AUDIT = 'core/skills/pull-work/scripts/landing-audit.mjs';

const TOTAL_CHANGE = 'src/total.mjs: total(items) -> total({ items, currency })';

const planText = (slug, status) => `# Plan - ${slug}

- Spec: [${slug}-spec.md](../../specs/${slug}-spec.md)
- Lane: standard
- Next: plan P05
- Tests locked: \`abc1234\`
- Oracle: \`tests/${slug}\`

## Phases

| # | Phase | Status | Covers | Detail |
|---|-------|--------|--------|--------|
| P04 | totals | ${status} | R1 | [phase-04](phase-04.md) |
`;

const specText = (slug) => `# Behavior Spec - ${slug}

## Requirements

### R1 - totals
- Rules:
  - a total is the sum of its items
`;

const phaseText = (cards) => ['# P04 - Totals', '', '- **Covers:** R1', '', ...cards].join('\n');

const buildCard = (id, slug = 'calc') =>
  `## ${id} - Total the items\n\n- **Kind:** build\n- **Files:** edit \`src/${slug}/run.mjs\`\n`;

// A `Scope: call` Card as `/pull-work` writes it, with one Verdict line per entry of `verdicts`.
const callCard = (id, served, entries, verdicts = ['approve']) =>
  [
    `## ${id} - Changed calls for ${served}`,
    '',
    '- **Kind:** test-fix',
    '- **Scope:** call',
    '- **Restores:** R1-01',
    '- **Acceptance tests:** `tests/calc/unit/total.test.mjs`',
    '- **Changed calls:**',
    ...entries.map((entry) => `  - ${entry}`),
    ...verdicts.map((verdict) => `- **Verdict:** ${verdict}`),
    '',
  ].join('\n');

const fixCard = (id, title) =>
  [
    `## ${id} - ${title}`,
    '',
    '- **Kind:** fix',
    '- **Restores:** review - a negative length is accepted',
    '- **Pre-fix:** 1234abc',
    '- **Files:** edit `src/total.mjs`',
    '',
  ].join('\n');

const sweep = (slug) =>
  `docs(${slug}): complete P04 review\n\nAudit-Review: P04 sweep contract=0 trust=0 sibling=0 fix=0 dropped=0`;

function git(repo, ...args) {
  const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
  assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout;
}

// Runs the audit on a Working Branch where each Product of `products` (slug -> Cards) completed P04, and returns its
// lines. `commits` are further branch commits. The run must succeed and leave the tree as it was.
function audit(products, commits = []) {
  const repo = tempRepo();
  try {
    const slugs = Object.keys(products);
    repo.write('.workflow/language.md', '# Language\n');
    for (const slug of slugs) {
      repo.write(`.workflow/specs/${slug}-spec.md`, specText(slug));
      repo.write(`.workflow/plans/${slug}/plan.md`, planText(slug, 'planned'));
    }
    repo.commit('docs: plans');
    git(repo, 'checkout', '-q', '-b', 'workflow/calc-p04');
    for (const slug of slugs) {
      repo.write(`.workflow/plans/${slug}/plan.md`, planText(slug, 'completed'));
      repo.write(`.workflow/plans/${slug}/phase-04.md`, phaseText(products[slug]));
    }
    repo.commit('docs(calc): plan P04');
    for (const text of [...slugs.map(sweep), ...commits]) repo.commit(text);
    const res = repo.run(AUDIT);
    assert.equal(res.status, 0, res.stderr);
    assert.equal(git(repo, 'status', '--porcelain'), '');
    return res.stdout.split(/\r?\n/).filter((line) => line !== '');
  } finally {
    repo.cleanup();
  }
}

// The `Changed calls` part: its count line and the item lines below it.
function changedCallPart(output) {
  const start = output.findIndex((line) => line.startsWith('Changed calls:'));
  assert.notEqual(start, -1, `expected a Changed calls: line in\n${output.join('\n')}`);
  const end = output.findIndex((line, i) => i > start && !line.startsWith('- '));
  return output.slice(start, end === -1 ? output.length : end);
}

test('[R149-27] an approved call Card is an autonomous edit and its changed call has one line before Follow-ups', () => {
  const followUp = [
    'docs(calc): record P04 claim follow-ups',
    '',
    'Audit-Follow-up: P04 tools/old.mjs:18 - unquoted path - owner: none',
  ].join('\n');
  const output = audit({ calc: [buildCard('S04'), callCard('S10', 'S04', [TOTAL_CHANGE])] }, [followUp]);
  assert.deepEqual(output, [
    'Landing Audit:',
    'Review: P04: clean (3 lenses, 0 findings)',
    'Fixes: none',
    'Oracle: 1 autonomous edits, test-reviewer approve 1/1',
    '- S10: changed call - approve',
    'Changed calls: 1',
    '- S04: src/total.mjs: total(items) -> total({ items, currency })',
    'Follow-ups: 1',
    '- tools/old.mjs:18 - unquoted path - owner: none',
  ]);
});

test('[R149-28] no call Card, or one whose last verdict is reject, gives no Changed calls line', () => {
  const cases = {
    'no call Card': [buildCard('S04')],
    'a rejected call Card': [buildCard('S04'), callCard('S10', 'S04', [TOTAL_CHANGE], ['reject'])],
    'a call Card approved and then rejected': [
      buildCard('S04'),
      callCard('S10', 'S04', [TOTAL_CHANGE], ['approve', 'reject']),
    ],
  };
  for (const [name, cards] of Object.entries(cases)) {
    const output = audit({ calc: cards });
    assert.equal(output[0], 'Landing Audit:', name);
    assert.deepEqual(
      output.filter((line) => line.startsWith('Changed calls:')),
      [],
      name,
    );
  }
});

test('[R149-29] a Claim fix Card counts as a fix Card and only its line ends with no Review', () => {
  const claim = fixCard('S09', 'Claim fix: negative length');
  const alone = audit({ calc: [buildCard('S04'), claim] });
  assert.ok(alone.includes('Fixes: 1 fix Cards (S09), 0 sibling sweeps, 0 senior retries'), alone.join('\n'));
  assert.ok(alone.includes('- S09: negative length (1 files), no Review'), alone.join('\n'));

  const beside = audit({ calc: [buildCard('S04'), fixCard('S07', 'Review round 1 fix: unquoted path'), claim] });
  assert.ok(beside.includes('Fixes: 2 fix Cards (S07, S09), 0 sibling sweeps, 0 senior retries'), beside.join('\n'));
  assert.ok(beside.includes('- S07: unquoted path (1 files)'), beside.join('\n'));
  assert.ok(beside.includes('- S09: negative length (1 files), no Review'), beside.join('\n'));
});

test('[R149-30] with two modified Products a changed call line starts with its Product', () => {
  const output = audit({
    calc: [buildCard('S04'), callCard('S10', 'S04', [TOTAL_CHANGE])],
    ledger: [buildCard('S01', 'ledger')],
  });
  assert.deepEqual(changedCallPart(output), [
    'Changed calls: 1',
    '- calc S04: src/total.mjs: total(items) -> total({ items, currency })',
  ]);
});

test('[R149-31] two changes of one function are one line, and two functions of a file are two lines', () => {
  const first = 'src/total.mjs: total(items) -> total({ items })';
  const second = 'src/total.mjs: total({ items }) -> total({ items, currency })';
  const average = 'src/total.mjs: average(values) -> average({ values })';
  const cards = (firstEntries, secondEntries) => [
    buildCard('S04'),
    buildCard('S06'),
    callCard('S10', 'S04', firstEntries),
    callCard('S12', 'S06', secondEntries),
  ];

  assert.deepEqual(changedCallPart(audit({ calc: cards([first], [second]) })), [
    'Changed calls: 1',
    '- S04: src/total.mjs: total(items) -> total({ items, currency })',
  ]);

  assert.deepEqual(changedCallPart(audit({ calc: cards([first], [average]) })), [
    'Changed calls: 2',
    '- S04: src/total.mjs: total(items) -> total({ items })',
    '- S06: src/total.mjs: average(values) -> average({ values })',
  ]);

  // The joined line keeps the place of the earlier one.
  assert.deepEqual(changedCallPart(audit({ calc: cards([first, average], [second]) })), [
    'Changed calls: 2',
    '- S04: src/total.mjs: total(items) -> total({ items, currency })',
    '- S04: src/total.mjs: average(values) -> average({ values })',
  ]);
});
