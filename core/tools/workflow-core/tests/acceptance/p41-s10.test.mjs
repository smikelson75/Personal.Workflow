// P41 S10: on `main` with an open leading Working Branch, status reads Session ownership from that branch (R186 "What is read").
import assert from 'node:assert/strict';
import test from 'node:test';
import { linesOf, queueRepo } from '../support/queue-repo.mjs';

const SESSION = 'context-2026-12-21-0900.md';
const SOURCE = `.workflow/sessions/${SESSION}`;
const ROWS_OPEN = [['P01', 'completed'], ['P02', 'in progress']];

// Commits the Feature Queue on main with the one Feature `export`, which has either `source` or `focus`, never both.
function queueOnMain(repo, feature) {
  repo.queue({ features: [{ name: 'export', ...feature }] });
  repo.commit('chore: queue');
}

// Cuts `workflow/calc-p02` from main and commits, on it only, the final Session tagged `calc`, a `calc` spec that names
// the Session, and a `calc` Plan reconciled with that spec at `Next: P02 S03`, with P02 in progress and S03 a build Card.
// Leaves the branch checked out.
function calcBranch(repo) {
  repo.git('checkout', '-b', 'workflow/calc-p02');
  repo.session(SESSION, { tags: ['calc'] });
  repo.spec('calc', [SESSION]);
  repo.commit('docs(calc): session and spec');
  repo.plan('calc', { next: 'P02 S03', rows: ROWS_OPEN });
  repo.phase('calc', 'P02', [['S01', 'build'], ['S03', 'build']]);
  repo.commit('docs(calc): plan P02');
}

function run(repo) {
  const res = repo.run();
  assert.equal(res.status, 0, `status exit: ${res.stderr}`);
  return res.stdout;
}

test('[R186-20] on main a Session committed only on the leading branch is owned through source, as with the branch checked out', () => {
  const repo = queueRepo();
  try {
    queueOnMain(repo, { products: ['calc'], source: SOURCE });
    calcBranch(repo);
    const onBranch = run(repo);
    repo.git('checkout', 'main');
    const onMain = run(repo);
    const out = linesOf(onMain);
    assert.ok(out.includes('- calc: building (Next: P02 S03)'), out.join('\n'));
    assert.equal(onMain, onBranch);
  } finally {
    repo.cleanup();
  }
});

test('[R186-21] on main a source Session tagged only calc on the leading branch gives the lists-report Mismatch line', () => {
  const repo = queueRepo();
  try {
    queueOnMain(repo, { products: ['calc', 'report'], source: SOURCE });
    calcBranch(repo);
    repo.git('checkout', 'main');
    const out = linesOf(run(repo));
    assert.ok(
      out.includes('Mismatch: export lists report, but context-2026-12-21-0900.md has no requirement for it.'),
      out.join('\n'),
    );
  } finally {
    repo.cleanup();
  }
});

test('[R186-22] on main a Session first committed on the leading branch while export is current is owned by rule 3', () => {
  const repo = queueRepo();
  try {
    queueOnMain(repo, { products: ['calc'], focus: 'faster export' });
    calcBranch(repo);
    repo.git('checkout', 'main');
    const out = linesOf(run(repo));
    assert.ok(out.includes('- calc: building (Next: P02 S03)'), out.join('\n'));
  } finally {
    repo.cleanup();
  }
});
