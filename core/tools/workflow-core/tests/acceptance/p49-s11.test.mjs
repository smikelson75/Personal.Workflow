// P49 S11: `landing-checks.mjs` prints the lines of R207 for the Working Branch from the local records.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { read, repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = 'core/skills/pull-work/scripts/landing-checks.mjs';
const SUITE = 'node --test "tests/unit/*.test.mjs"';
const ENABLED = 'acme-mut (node-esm)';

const scoreOfValue = (value, verdict, limit = false) => ({ value, limit, verdict });
const MEETS = 'meets the 90% target';
const BELOW = 'below the 90% target';

function planText(slug, phase, lane) {
  const file = `phase-${phase.slice(1)}`;
  return [
    `# ${slug} plan`,
    '',
    `- Spec: [${slug}-spec.md](../../specs/${slug}-spec.md)`,
    `- Lane: ${lane}`,
    '- Next: done',
    lane === 'small' ? '- Tests locked: none (small lane)' : '- Tests locked: `1a2b3c4`',
    '- Oracle: `tests/acceptance`',
    '',
    '## Phases',
    '',
    '| # | Phase | Status | Covers | Detail |',
    '|---|-------|--------|--------|--------|',
    `| ${phase} | work | completed | R3 | [${file}](${file}.md) |`,
    '',
  ].join('\n');
}

function phaseText(slug, phase, mutation, lateCards) {
  const cards = lateCards.flatMap((card, i) => [
    `## ${card} - Repair a suite break in ${slug}`,
    '',
    '- **Kind:** fix',
    `- **Late Fix:** round ${i + 1}`,
    '- **Depends on:** none',
    '- **Tier:** junior - one guard',
    `- **Files:** edit \`src/${slug}.mjs\``,
    '',
  ]);
  return [
    `# ${phase} - work`,
    '',
    '- **Outcome:** work',
    '- **Gate:**',
    `  - suite: \`${SUITE}\``,
    `  - mutation: ${mutation}`,
    '',
    '## S01 - Build the total',
    '',
    '- **Kind:** build',
    '- **Depends on:** none',
    '- **Tier:** junior - one function',
    `- **Files:** edit \`src/${slug}.mjs\``,
    '',
    ...cards,
  ].join('\n');
}

// `products` is [{ slug, phase, lane?, mutation?, late? }], all of them completed on `workflow/calc-p04`.
function branchRepo(products = [{ slug: 'calc', phase: 'P04' }]) {
  const repo = tempRepo();
  const git = (...args) => {
    const res = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], {
      cwd: repo.dir,
      encoding: 'utf8',
    });
    if (res.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${res.stderr}`);
    return res.stdout.trim();
  };
  const marker = join(repo.dir, '.git', 'test-ran');
  repo.write('.workflow/language.md', '# Language\n');
  repo.write(
    'tests/unit/total.test.mjs',
    [
      "import { writeFileSync } from 'node:fs';",
      "import { test } from 'node:test';",
      `writeFileSync(${JSON.stringify(marker)}, 'ran');`,
      "test('total adds', () => {});",
      '',
    ].join('\n'),
  );
  repo.commit('docs: start main');
  git('switch', '-c', 'workflow/calc-p04');
  for (const { slug, phase, lane = 'standard', mutation = ENABLED, late = [] } of products) {
    repo.write(`.workflow/plans/${slug}/plan.md`, planText(slug, phase, lane));
    repo.write(`.workflow/plans/${slug}/phase-${phase.slice(1)}.md`, phaseText(slug, phase, mutation, late));
  }
  repo.commit('docs: plan the work');

  const phaseOf = (slug) => products.find((product) => product.slug === slug).phase;
  return {
    dir: repo.dir,
    git,
    marker,
    // Commits the Phase's product change and its review; returns HEAD, where the steps of the Phase end.
    build(slug) {
      repo.write(`src/${slug}.mjs`, `export const ${slug} = 1;\n`);
      repo.commit(`feat(${slug}): build`);
      return repo.commit(`docs(${slug}): complete ${phaseOf(slug)} review`);
    },
    lateFix(slug, card) {
      repo.write(`src/${slug}.mjs`, `export const ${slug} = 1;\nexport const ${card} = 2;\n`);
      return repo.commit(`fix(${slug}): repair ${card}\n\nLate-Fix: ${phaseOf(slug)} ${card}`);
    },
    statePath(slug) {
      const folder = git('rev-parse', '--git-path', `workflow-core/gate/${slug}-${phaseOf(slug)}`);
      return join(repo.dir, folder, 'state.json');
    },
    save(slug, record) {
      const path = this.statePath(slug);
      mkdirSync(join(path, '..'), { recursive: true });
      writeFileSync(path, JSON.stringify({ version: 2, mutation: null, suite: null, late: null, ...record }));
    },
    checks() {
      const env = { ...process.env };
      delete env.WORKFLOW_HOME;
      delete env.NODE_OPTIONS;
      const res = spawnSync(process.execPath, [join(repoRoot, SCRIPT)], { cwd: repo.dir, encoding: 'utf8', env });
      return {
        status: res.status,
        stderr: res.stderr,
        lines: res.stdout.split(/\r?\n/).filter((line) => line !== ''),
      };
    },
    cleanup() {
      rmSync(marker, { force: true });
      repo.cleanup();
    },
  };
}

function assertLines(repo, expected) {
  const out = repo.checks();
  assert.deepEqual(out.lines, expected, out.stderr);
  assert.equal(out.status, 0, out.stderr);
}

// `record.mutation` of an ended step. `targets` and `closed` are counts, null when no fix round ran.
function step(head, { score, targets = null, closed = null, unproven = [], questions = [] }) {
  return {
    head,
    addon: 'acme-mut',
    state: 'ended',
    files: ['src/total.mjs'],
    killed: 41,
    score,
    targets,
    closed,
    unproven,
    claims: [],
    questions,
  };
}

const suite = (head, alone = []) => ({
  head,
  command: SUITE,
  files: ['tests/unit/total.test.mjs'],
  ended: true,
  breaks: [],
  alone,
  unnamed: false,
});

const passedAlone = (name) => ({ path: 'tests/unit/total.test.mjs', title: name, id: null });

const lateRecord = (sha, { survivors = [], notMeasured = [] } = {}) => ({
  measured: sha,
  survivors,
  notMeasured,
  rerun: sha,
  noList: false,
});

// Two Products on one branch; the step of `last` ends after everything of the other one.
function twoProducts(last) {
  const repo = branchRepo([
    { slug: 'calc', phase: 'P04', late: ['S14'] },
    { slug: 'ledger', phase: 'P02', late: ['S08'] },
  ]);
  const cards = { calc: 'S14', ledger: 'S08' };
  const values = {
    calc: { score: scoreOfValue('84.2', BELOW), alone: ['calc one'] },
    ledger: { score: scoreOfValue('93.5', MEETS), alone: ['ledger one', 'ledger two'] },
  };
  const first = last === 'calc' ? 'ledger' : 'calc';
  for (const slug of [first, last]) {
    const head = repo.build(slug);
    const fix = repo.lateFix(slug, cards[slug]);
    repo.save(slug, {
      mutation: step(head, { score: values[slug].score }),
      suite: suite(head, values[slug].alone.map(passedAlone)),
      // The earlier Product's survivor is from a Late Fix before the last step, so that step covers it.
      late: lateRecord(fix, { survivors: slug === first ? ['stale-1'] : [] }),
    });
  }
  return repo;
}

test('[R207-05] the Mutation line comes from the step that ended last and the other counts are summed', () => {
  const calcLast = twoProducts('calc');
  const ledgerLast = twoProducts('ledger');
  try {
    const summed = ['Tests that passed only by themselves: 3', 'Late Fixes: 2 (calc S14, ledger S08)'];
    assertLines(calcLast, ['Mutation: score 84.2% on changed lines - below the 90% target; 0 unproven', ...summed]);
    assertLines(ledgerLast, ['Mutation: score 93.5% on changed lines - meets the 90% target; 0 unproven', ...summed]);
  } finally {
    calcLast.cleanup();
    ledgerLast.cleanup();
  }
});

test('[R207-07] a second run prints the same lines, runs no test, and writes nothing', () => {
  const repo = branchRepo();
  try {
    const head = repo.build('calc');
    repo.save('calc', {
      mutation: step(head, { score: scoreOfValue('100.0', MEETS) }),
      suite: suite(head, [passedAlone('total adds')]),
    });
    const saved = readFileSync(repo.statePath('calc'), 'utf8');
    const expected = [
      'Mutation: score 100.0% on changed lines - meets the 90% target; 0 unproven',
      'Tests that passed only by themselves: 1',
    ];
    assertLines(repo, expected);
    assertLines(repo, expected);
    assert.equal(existsSync(repo.marker), false, 'a test ran');
    assert.equal(repo.git('status', '--porcelain'), '');
    assert.equal(repo.git('rev-parse', 'HEAD'), head);
    assert.equal(readFileSync(repo.statePath('calc'), 'utf8'), saved);
    assert.equal(read('core/skills/retire-product/SKILL.md').includes('landing-checks.mjs'), false);
  } finally {
    repo.cleanup();
  }
});
