import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { lines, tempRepo } from '../../support/harness.mjs';

const AUDIT = 'core/skills/pull-work/scripts/landing-audit.mjs';
const SKILL = 'core/skills/pull-work/SKILL.md';
const AGENT = 'core/agents/phase-lead.agent.md';

const LEDGER_COPY = 'src/ledger/run.mjs';
const TOOLS_COPY = 'tools/old.mjs';

const specText = (slug) => `# Behavior Spec - ${slug}

## Requirements

### R1 - guard
- Rules:
  - v1
`;

const planText = (slug, { id, status, locked }) => `# Plan - ${slug}

- Spec: [${slug}-spec.md](../../specs/${slug}-spec.md)
- Lane: standard
- Next: plan P${String(Number(id.slice(1)) + 1).padStart(2, '0')}
- Tests locked: \`${locked}\`
- Oracle: \`tests/${slug}\`

## Phases

| # | Phase | Status | Covers | Detail |
|---|-------|--------|--------|--------|
| ${id} | guard | ${status} | R1 | [phase-${id.slice(1)}](phase-${id.slice(1)}.md) |
`;

const phaseText = (id, cards) => [`# ${id} - Guard`, '', '- **Covers:** R1', '', ...cards].join('\n');

const BUILD_CARD = '## S01 - Guard the path\n\n- **Kind:** build\n';
const FIX_CARD =
  '## S02 - Review round 1 fix: unquoted path\n\n- **Kind:** fix\n- **Files:** edit `src/calc/run.mjs`\n';

const CALC = { slug: 'calc', id: 'P04', locked: 'abc1234def', cards: [BUILD_CARD, FIX_CARD] };
const LEDGER = { slug: 'ledger', id: 'P02', locked: 'def5678abc', cards: [BUILD_CARD] };

const review = (pnn, kind, { sibling = 0, fix = 0 } = {}) =>
  `Audit-Review: ${pnn} ${kind} contract=0 trust=0 sibling=${sibling} fix=${fix} dropped=0`;

const followUp = (path, line, defect, owner) => `Audit-Follow-up: P04 ${path}:${line} - ${defect} - owner: ${owner}`;

const message = (subject, trailers) => `${subject}\n\n${trailers.join('\n')}`;

// The one commit of the base: a sweep round of P04 with one sibling copy and one fix Card.
const sweep = (...followUps) =>
  message('docs(calc): complete P04 review', [review('P04', 'sweep', { sibling: 1, fix: 1 }), ...followUps]);

function git(repo, ...args) {
  const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
  assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout;
}

// Runs `fn` on a Working Branch where each of `active` completed its Phase; `commits` are further branch commits.
function withBranch({ active = [CALC], commits }, fn) {
  const repo = tempRepo();
  try {
    repo.write('.workflow/language.md', '# Language\n');
    repo.write('.workflow/specs/calc-spec.md', specText('calc'));
    repo.write('.workflow/specs/ledger-spec.md', specText('ledger'));
    repo.write(
      '.workflow/product-map.json',
      `${JSON.stringify({ products: { calc: ['src/calc/'], ledger: ['src/ledger/'] } }, null, 2)}\n`,
    );
    for (const product of active) {
      repo.write(`.workflow/plans/${product.slug}/plan.md`, planText(product.slug, { ...product, status: 'planned' }));
    }
    repo.commit('docs: plans');
    git(repo, 'checkout', '-q', '-b', 'workflow/calc-p04');
    for (const product of active) {
      const dir = `.workflow/plans/${product.slug}`;
      repo.write(`${dir}/plan.md`, planText(product.slug, { ...product, status: 'completed' }));
      repo.write(`${dir}/phase-${product.id.slice(1)}.md`, phaseText(product.id, product.cards));
    }
    repo.commit('docs(calc): plan P04');
    for (const text of commits) repo.commit(text);
    fn(repo);
  } finally {
    repo.cleanup();
  }
}

// The audit's lines; the run must succeed and leave the tree as it was.
function audit(repo) {
  const res = repo.run(AUDIT);
  assert.equal(res.status, 0, res.stderr);
  assert.equal(git(repo, 'status', '--porcelain'), '');
  return res.stdout.split(/\r?\n/).filter((line) => line !== '');
}

// The `Follow-ups` part and everything after it.
function followUpPart(output) {
  const start = output.findIndex((line) => line.startsWith('Follow-ups:'));
  assert.notEqual(start, -1, `expected a Follow-ups: line in\n${output.join('\n')}`);
  return output.slice(start);
}

function section(path, heading) {
  const all = lines(path);
  const start = all.findIndex((line) => line.startsWith(heading));
  assert.notEqual(start, -1, `expected a line starting \`${heading}\` in ${path}`);
  let fenced = false;
  const end = all.findIndex((line, i) => {
    if (i <= start) return false;
    if (line.startsWith('```')) fenced = !fenced;
    return !fenced && line.startsWith('## ');
  });
  return all.slice(start, end === -1 ? all.length : end);
}

// The one line of `part` that starts with `prefix`; it must hold every marker.
function assertLine(part, prefix, markers) {
  const hits = part.filter((line) => line.startsWith(prefix));
  assert.equal(hits.length, 1, `expected exactly one line starting \`${prefix}\``);
  for (const marker of markers) {
    assert.ok(hits[0].includes(marker), `expected the \`${prefix}\` line to contain \`${marker}\``);
  }
}

test('[R145-12] phase-lead states the owner rule and the Follow-up output line', () => {
  assertLine(section(AGENT, '## Review round'), '- Owner:', [
    'product-map.mjs owner',
    'No Product Map',
    'Product Map not valid',
    'owner: unknown',
    'Follow-up:',
  ]);
  assert.ok(
    section(AGENT, '## Rejected claims')
      .slice(1)
      .some((line) => line.includes('Owner')),
    'expected `## Rejected claims` to name `Owner`',
  );
  const output = section(AGENT, '## Output');
  const open = output.findIndex((line) => line.startsWith('```'));
  const close = output.findIndex((line, i) => i > open && line.startsWith('```'));
  assert.ok(open !== -1 && close !== -1, 'expected a fenced block under `## Output`');
  const expected = 'Follow-up: M<n> - <path>:<line> - <defect class> - owner: <slug>[, <slug>...]|none|unknown';
  assert.ok(output.slice(open + 1, close).includes(expected), `expected the Output block to hold \`${expected}\``);
});

test('[R145-13] pull-work hands Phase Lead the owner command and records follow-ups as trailers', () => {
  const reviewPart = section(SKILL, '## Review (');
  assertLine(reviewPart, '- Phase Lead:', ['product-map.mjs owner', 'Follow-up:']);
  assertLine(reviewPart, '- Audit:', ['Audit-Follow-up: <PNN> <path>:<line> - <defect class> - owner: <owners>']);
  assertLine(reviewPart, '- Audit commit:', ['follow-ups']);
  assertLine(section(SKILL, '## Mutation Fix Rounds'), '- Settle:', [
    'product-map.mjs owner',
    'review-scope.mjs sweep',
    'Audit-Follow-up:',
    'docs(<slug>): record PNN claim follow-ups',
  ]);
});

test('[R149-22] the audit ends with one line per follow-up after the Oracle line', () => {
  const commits = [
    sweep(followUp(LEDGER_COPY, 41, 'unquoted path', 'ledger'), followUp(TOOLS_COPY, 18, 'unquoted path', 'none')),
  ];
  withBranch({ commits }, (repo) => {
    assert.deepEqual(audit(repo), [
      'Landing Audit:',
      'Review: P04: 1 findings (0 contract, 0 trust, 1 sibling) -> 1 fix Cards, 0 dropped, 0 re-review rounds',
      'Fixes: 1 fix Cards (S02), 0 sibling sweeps, 0 senior retries',
      '- S02: unquoted path (1 files)',
      'Oracle: unchanged since abc1234',
      'Follow-ups: 2',
      '- src/ledger/run.mjs:41 - unquoted path - owner: ledger',
      '- tools/old.mjs:18 - unquoted path - owner: none',
    ]);
  });
});

test('[R149-23] the audit has a Follow-ups line only when a follow-up trailer exists', () => {
  withBranch({ commits: [sweep()] }, (repo) => {
    const clean = audit(repo);
    assert.equal(clean.at(-1), 'Oracle: unchanged since abc1234');
    assert.ok(!clean.some((line) => line.includes('Follow-ups')), 'expected no line holding `Follow-ups`');
    repo.commit(
      message('docs(calc): record P04 merge review', [
        review('P04', 'merge', { sibling: 1 }),
        followUp(LEDGER_COPY, 41, 'unquoted path', 'ledger'),
      ]),
    );
    assert.deepEqual(followUpPart(audit(repo)), [
      'Follow-ups: 1',
      '- src/ledger/run.mjs:41 - unquoted path - owner: ledger',
    ]);
  });
});

test('[R149-24] one path and defect class is one follow-up that names the last line', () => {
  const commits = [
    sweep(followUp(LEDGER_COPY, 41, 'unquoted path', 'ledger'), followUp(LEDGER_COPY, 60, 'missing timeout', 'ledger')),
    message('docs(calc): record P04 merge review', [
      review('P04', 'merge', { sibling: 1 }),
      followUp(LEDGER_COPY, 44, 'unquoted path', 'ledger'),
    ]),
  ];
  withBranch({ commits }, (repo) => {
    assert.deepEqual(followUpPart(audit(repo)), [
      'Follow-ups: 2',
      '- src/ledger/run.mjs:44 - unquoted path - owner: ledger',
      '- src/ledger/run.mjs:60 - missing timeout - owner: ledger',
    ]);
  });
});

test('[R149-25] a follow-up keeps a path with a space, a dashed defect class, and its owners', () => {
  const commits = [
    sweep(
      'Audit-Follow-up: P04 src/my file.mjs:7 - quoting - no escape - owner: ledger, tax',
      'Audit-Follow-up: P04 src/a.mjs:9 - quoting - owner: unknown',
    ),
  ];
  withBranch({ commits }, (repo) => {
    assert.deepEqual(followUpPart(audit(repo)), [
      'Follow-ups: 2',
      '- src/my file.mjs:7 - quoting - no escape - owner: ledger, tax',
      '- src/a.mjs:9 - quoting - owner: unknown',
    ]);
  });
});

test('[R149-26] with two modified Products a follow-up line starts with its Product', () => {
  const commits = [
    sweep(followUp(LEDGER_COPY, 41, 'unquoted path', 'ledger')),
    message('docs(ledger): complete P02 review', [review('P02', 'sweep')]),
  ];
  withBranch({ active: [CALC, LEDGER], commits }, (repo) => {
    assert.deepEqual(followUpPart(audit(repo)), [
      'Follow-ups: 1',
      '- calc src/ledger/run.mjs:41 - unquoted path - owner: ledger',
    ]);
  });
});

test('[Q-no-edits-across-products] every copy left in another Product has 1 audit line and no fix Card', () => {
  const commits = [
    sweep(),
    message('docs(calc): record P04 merge review', [
      review('P04', 'merge', { sibling: 2 }),
      followUp(LEDGER_COPY, 41, 'unquoted path', 'ledger'),
      followUp(TOOLS_COPY, 18, 'unquoted path', 'none'),
    ]),
  ];
  withBranch({ commits }, (repo) => {
    const output = audit(repo);
    for (const copy of [LEDGER_COPY, TOOLS_COPY]) {
      assert.equal(output.filter((line) => line.includes(copy)).length, 1, `expected 1 audit line for ${copy}`);
    }
  });
  assertLine(section(AGENT, '## Review round'), '- Owner:', ['Follow-up:', 'Fix card:', 'Regression:']);
});
