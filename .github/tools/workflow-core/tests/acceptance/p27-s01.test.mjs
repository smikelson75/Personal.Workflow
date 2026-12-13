import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { tempRepo } from '../../support/harness.mjs';

const AUDIT = '.github/skills/pull-work/scripts/landing-audit.mjs';

const specText = (slug) => `# Behavior Spec - ${slug}

## Requirements

### R1 - a
- Rules:
  - v1
`;

const planText = (slug, phases, testsLocked) => `# Plan - ${slug}

- Spec: [${slug}-spec.md](../../specs/${slug}-spec.md)
- Lane: standard
- Next: plan P${String(Number(phases[phases.length - 1][0].slice(1)) + 1).padStart(2, '0')}
${testsLocked ? `- Tests locked: \`${testsLocked}\`\n` : ''}
## Phases

| # | Phase | Status | Covers | Detail |
|---|-------|--------|--------|--------|
${phases.map(([num, status]) => `| ${num} | phase ${num} | ${status} | R1 | [phase-${num.slice(1)}](phase-${num.slice(1)}.md) |`).join('\n')}
`;

const card = (id, title, lines = []) => `## ${id} - ${title}

- **Kind:** build
${lines.map((line) => `${line}\n`).join('')}`;

const phaseText = (num, cards) => `# ${num} - phase\n\n- **Covers:** R1\n\n${cards.join('\n')}`;

const CLEAN = (pnn) => `Audit-Review: ${pnn} sweep contract=0 trust=0 sibling=0 fix=0 dropped=0`;

function git(repo, ...args) {
  const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
  assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout;
}

// products: { slug: { main: [[PNN, status]], branch: [[PNN, status]], testsLocked, phaseFiles: { NN: text } } }
// commits: branch commits, each a full message; mainBody: extra body for the last main commit.
function setup({ products, commits, mainBody = '' }) {
  const repo = tempRepo();
  git(repo, 'config', 'user.name', 't');
  git(repo, 'config', 'user.email', 't@t');
  repo.write('README.md', 'demo\n');
  repo.write('.workflow/language.md', '# Language\n\n- `Working Branch` - plain Git branch cut off `main`.\n');
  for (const [slug, p] of Object.entries(products)) {
    repo.write(`.workflow/specs/${slug}-spec.md`, specText(slug));
    repo.write(`.workflow/plans/${slug}/plan.md`, planText(slug, p.main, p.testsLocked));
  }
  repo.commit(`docs: plans${mainBody ? `\n\n${mainBody}` : ''}`);
  git(repo, 'checkout', '-q', '-b', 'workflow/calc-p04');
  for (const [slug, p] of Object.entries(products)) {
    repo.write(`.workflow/plans/${slug}/plan.md`, planText(slug, p.branch, p.testsLocked));
    for (const [nn, text] of Object.entries(p.phaseFiles ?? {})) {
      repo.write(`.workflow/plans/${slug}/phase-${nn}.md`, text);
    }
  }
  repo.commit('docs(calc): plan P04');
  for (const message of commits) repo.commit(message);
  return repo;
}

const out = (res) => res.stdout.split(/\r?\n/).filter((line) => line !== '');

const cleanCalc = () => ({
  calc: {
    main: [['P04', 'planned']],
    branch: [['P04', 'completed']],
    testsLocked: 'abc1234def',
    phaseFiles: { '04': phaseText('P04', [card('S01', 'Totals'), card('S02', 'Report')]) },
  },
});

const busyRepo = () =>
  setup({
    products: {
      calc: {
        main: [['P04', 'planned']],
        branch: [['P04', 'completed']],
        testsLocked: 'abc1234def',
        phaseFiles: {
          '04': phaseText('P04', [
            card('S01', 'Totals'),
            card('S03', 'Repair fixtures for S05', ['- **Verdict:** approve']),
            card('S05', 'Report', ['- **Retry 1:** missing Files entry for src/report.mjs']),
            card('S07', 'Review round 1 fix: parser misses empty input', [
              '- **Files:** edit `src/a.mjs`; edit `src/b.mjs`; edit `src/c.mjs`; create `src/d.mjs`',
            ]),
          ]),
        },
      },
    },
    commits: [
      [
        'docs(calc): plan P04 review round 1',
        '',
        'Audit-Review: P04 sweep contract=3 trust=2 sibling=2 fix=1 dropped=2',
        'Audit-Dropped: P04 src/parser.mjs:42 - checked, holds (probe: node -e parse(""))',
        'Audit-Dropped: P04 src/total.mjs:9 - no failing input or proof',
        'Audit-Sibling: P04 S07',
      ].join('\n'),
      `docs(calc): complete P04\n\nAudit-Review: P04 refix contract=0 trust=0 sibling=0 fix=0 dropped=0`,
    ],
  });

const BUSY_LINES = [
  'Landing Audit:',
  'Review: P04: 7 findings (3 contract, 2 trust, 2 sibling) -> 1 fix Cards, 2 dropped, 1 re-review rounds',
  '- dropped src/parser.mjs:42 - checked, holds (probe: node -e parse(""))',
  '- dropped src/total.mjs:9 - no failing input or proof',
  'Fixes: 1 fix Cards (S07), 1 sibling sweeps, 1 senior retries',
  '- S07: parser misses empty input (4 files)',
  '- S05: senior retry 1 - missing Files entry for src/report.mjs',
  'Oracle: 1 autonomous edits, test-reviewer approve 1/1',
  '- S03: fixture repair - approve',
];

test('[R149-01] a clean Phase prints exactly 4 audit lines', () => {
  const repo = setup({ products: cleanCalc(), commits: [`docs(calc): complete P04\n\n${CLEAN('P04')}`] });
  try {
    const res = repo.run(AUDIT);
    assert.equal(res.status, 0, res.stderr);
    assert.deepEqual(out(res), [
      'Landing Audit:',
      'Review: P04: clean (3 lenses, 0 findings)',
      'Fixes: none',
      'Oracle: unchanged since abc1234',
    ]);
  } finally {
    repo.cleanup();
  }
});

test('[R149-02] findings, drops, a sibling-sweep fix, a senior retry, and an Oracle edit are each listed', () => {
  const repo = busyRepo();
  try {
    const res = repo.run(AUDIT);
    assert.equal(res.status, 0, res.stderr);
    assert.deepEqual(out(res), BUSY_LINES);
  } finally {
    repo.cleanup();
  }
});

test('[R149-03] a completed Phase with no audit facts shows not recorded', () => {
  const products = cleanCalc();
  products.calc.main = [['P03', 'planned'], ['P04', 'planned']];
  products.calc.branch = [['P03', 'completed'], ['P04', 'completed']];
  products.calc.phaseFiles['03'] = phaseText('P03', [card('S01', 'Legacy')]);
  const repo = setup({ products, commits: ['docs(calc): complete P03', `docs(calc): complete P04\n\n${CLEAN('P04')}`] });
  try {
    const res = repo.run(AUDIT);
    assert.equal(res.status, 0, res.stderr);
    assert.deepEqual(out(res), [
      'Landing Audit:',
      'Review: P04: clean (3 lenses, 0 findings)',
      'Review: P03: not recorded',
      'Fixes: none',
      'Oracle: unchanged since abc1234',
    ]);
  } finally {
    repo.cleanup();
  }
});

test('[R149-04] with 2 modified Products every item line starts with its slug', () => {
  const products = cleanCalc();
  products.ledger = {
    main: [['P02', 'planned']],
    branch: [['P02', 'completed']],
    testsLocked: 'def5678abc',
    phaseFiles: {
      '02': phaseText('P02', [
        card('S02', 'Post', ['- **Retry 1:** flaky temp path']),
        card('S04', 'Regression cases for S02', ['- **Verdict:** reject']),
      ]),
    },
  };
  const repo = setup({
    products,
    commits: [`docs(calc): complete P04\n\n${CLEAN('P04')}`, `docs(ledger): complete P02\n\n${CLEAN('P02')}`],
  });
  try {
    const res = repo.run(AUDIT);
    assert.equal(res.status, 0, res.stderr);
    assert.deepEqual(out(res), [
      'Landing Audit:',
      'Review: calc P04, ledger P02: clean (3 lenses, 0 findings)',
      'Fixes: 0 fix Cards, 0 sibling sweeps, 1 senior retries',
      '- ledger S02: senior retry 1 - flaky temp path',
      'Oracle: 1 autonomous edits, test-reviewer approve 0/1',
      '- ledger S04: regression case - reject',
    ]);
  } finally {
    repo.cleanup();
  }
});

test('[R149-05] trailers for other Phases, malformed trailers, and main commits do not count', () => {
  const repo = setup({
    products: cleanCalc(),
    mainBody: 'Audit-Review: P04 sweep contract=4 trust=0 sibling=0 fix=0 dropped=0',
    commits: [
      [
        'docs(calc): complete P04',
        '',
        'Audit-Review: P09 sweep contract=5 trust=0 sibling=0 fix=0 dropped=0',
        'Audit-Review: P04 sweep contract=x',
        CLEAN('P04'),
      ].join('\n'),
    ],
  });
  try {
    const res = repo.run(AUDIT);
    assert.equal(res.status, 0, res.stderr);
    assert.equal(out(res)[1], 'Review: P04: clean (3 lenses, 0 findings)');
    assert.equal(out(res).length, 4);
  } finally {
    repo.cleanup();
  }
});

test('[R149-06] an argument is a usage error and HEAD on main stops', () => {
  const repo = setup({ products: cleanCalc(), commits: [`docs(calc): complete P04\n\n${CLEAN('P04')}`] });
  try {
    const usage = repo.run(AUDIT, ['extra']);
    assert.equal(usage.status, 2);
    assert.equal(usage.stderr.trim(), 'usage: node landing-audit.mjs');
    assert.equal(usage.stdout, '');
    git(repo, 'checkout', '-q', 'main');
    const onMain = repo.run(AUDIT);
    assert.equal(onMain.status, 3);
    assert.deepEqual(out(onMain), ['Landing Audit: HEAD is on main.']);
  } finally {
    repo.cleanup();
  }
});

test('[R149-07] a re-offer in a later Conversation prints the same audit and leaves the tree clean', () => {
  const repo = busyRepo();
  try {
    const first = repo.run(AUDIT);
    assert.equal(first.status, 0, first.stderr);
    assert.equal(git(repo, 'status', '--porcelain', '--untracked-files=all'), '');
    const second = repo.run(AUDIT);
    assert.equal(second.status, 0, second.stderr);
    assert.equal(second.stdout, first.stdout);
    assert.deepEqual(out(second), BUSY_LINES);
    assert.equal(git(repo, 'status', '--porcelain', '--untracked-files=all'), '');
  } finally {
    repo.cleanup();
  }
});

test('[Q-terse-audit] a clean audit is one line per part and writes nothing', () => {
  const repo = setup({ products: cleanCalc(), commits: [`docs(calc): complete P04\n\n${CLEAN('P04')}`] });
  try {
    repo.write('notes.txt', 'scratch\n');
    repo.write('README.md', 'demo changed\n');
    const listWorkflow = () => {
      const all = [];
      const walk = (abs, rel) => {
        for (const e of readdirSync(abs, { withFileTypes: true })) {
          if (e.isDirectory()) walk(join(abs, e.name), `${rel}/${e.name}`);
          else all.push(`${rel}/${e.name}`);
        }
      };
      walk(join(repo.dir, '.workflow'), '.workflow');
      return all.sort();
    };
    const before = {
      status: git(repo, 'status', '--porcelain', '--untracked-files=all'),
      head: git(repo, 'rev-parse', 'HEAD'),
      branches: git(repo, 'branch', '--list'),
      workflow: listWorkflow(),
    };
    const res = repo.run(AUDIT);
    assert.equal(res.status, 0, res.stderr);
    const lines = out(res);
    assert.equal(lines.length, 4);
    assert.equal(lines.filter((l) => l.startsWith('Review:')).length, 1);
    assert.equal(lines.filter((l) => l.startsWith('Fixes:')).length, 1);
    assert.equal(lines.filter((l) => l.startsWith('Oracle:')).length, 1);
    assert.deepEqual(
      {
        status: git(repo, 'status', '--porcelain', '--untracked-files=all'),
        head: git(repo, 'rev-parse', 'HEAD'),
        branches: git(repo, 'branch', '--list'),
        workflow: listWorkflow(),
      },
      before,
    );
  } finally {
    repo.cleanup();
  }
});
