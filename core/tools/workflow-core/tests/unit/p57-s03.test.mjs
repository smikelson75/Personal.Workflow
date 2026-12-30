// Locked unit suite for the status cases of P41 S02 to S04 and P43 S02 to S04, over an in-memory repository.
import assert from 'node:assert/strict';
import test from 'node:test';
import { memoryRepo } from '../support/queue-memory.mjs';
import { NEXT_ALL_DONE, NEXT_EMPTY, QUEUE_FILE } from '../support/queue-repo.mjs';

const core = await import('../../../../skills/queue/scripts/queue-live-core.mjs').catch(() => ({}));

// Moved from acceptance/p41-s02.test.mjs.
{
  const INC = (slug) => `.workflow/incubations/${slug}.md`;

  function start(repo, features, incubations = []) {
    repo.queue({ features });
    for (const slug of incubations) repo.incubation(slug, 'graduated');
    repo.commit('docs: queue');
  }

  function exportRepo() {
    const repo = memoryRepo();
    start(repo, [{ name: 'export', products: ['calc', 'report'], source: INC('export') }], ['export']);
    repo.spec('calc', []);
    repo.commit('docs(calc): spec');
    repo.plan('calc', { next: 'done' });
    repo.commit('docs(calc): plan');
    return repo;
  }

  function assertOrder(lines, expected) {
    let at = -1;
    for (const line of expected) {
      const found = lines.indexOf(line, at + 1);
      assert.ok(found > at, `line ${JSON.stringify(line)} after index ${at} in ${JSON.stringify(lines)}`);
      at = found;
    }
  }

  // The lines of a status run that must give exit code 0.
  function statusLines(repo) {
    const got = core.statusResult(repo.port, {});
    assert.equal(got.code, 0, `status exit code; lines: ${got.lines.join('\n')}`);
    return got.lines;
  }

  test('[R186-02] a final Session that the spec does not name gives needs spec and /behavior-spec', () => {
    const repo = memoryRepo();
    start(
      repo,
      [{ name: 'feature-queue', products: ['workflow-core'], source: INC('feature-queue') }],
      ['feature-queue'],
    );
    const session = 'context-2026-12-19-2243.md';
    repo.session(session, { names: INC('feature-queue') });
    repo.commit('docs: session');
    repo.spec('workflow-core', []);
    repo.commit('docs(workflow-core): spec');
    repo.plan('workflow-core', { next: 'done' });
    repo.commit('docs(workflow-core): plan');
    const lines = statusLines(repo);
    assert.equal(lines[0], 'Feature Queue: main');
    assertOrder(lines, ['Active: feature-queue', '- workflow-core: needs spec (Next: done)']);
    assert.equal(lines.at(-1), 'Next: /behavior-spec workflow-core');
  });

  test('[R186-04] Products with no Session are at needs session and the lead is the source', () => {
    const repo = exportRepo();
    const lines = statusLines(repo);
    assertOrder(lines, [
      'Active: export',
      '- calc: needs session (Next: done)',
      '- report: needs session (new Product)',
    ]);
    assert.equal(
      lines.at(-1),
      'Next: /brain-storm from .workflow/incubations/export.md - Feature export, Products: calc, report',
    );
  });

  test('[R186-05] a draft Session gives draft session and a finish-the-draft command', () => {
    const repo = exportRepo();
    repo.session('context-2026-12-21-0900.md', { status: 'draft', tags: ['calc'] });
    repo.commit('docs: draft session');
    const lines = statusLines(repo);
    assert.ok(lines.includes('- calc: draft session (Next: done)'), JSON.stringify(lines));
    assert.equal(
      lines.at(-1),
      'Next: /brain-storm finish the draft .workflow/sessions/context-2026-12-21-0900.md - Feature export, Products: calc',
    );
  });

  test('[R186-06] Next values map to the planning and building stages and commands', () => {
    const cases = [
      { next: 'plan P02', stage: 'planning', command: '/work-planner calc' },
      { next: 'phase review P02', stage: 'planning', command: '/work-planner calc' },
      { next: 'blocked S02 - cause', stage: 'planning', command: '/work-planner calc' },
      { next: 'P02 S01', cards: [['S01', 'setup']], stage: 'planning', command: '/work-planner calc' },
      { next: 'P02 S03', cards: [['S03', 'build']], stage: 'building', command: '/pull-work calc' },
      { next: 'gate P02', stage: 'building', command: '/pull-work calc' },
    ];
    for (const { next, cards, stage, command } of cases) {
      const repo = memoryRepo();
      start(repo, [{ name: 'calc-work', products: ['calc'], focus: 'calc work' }]);
      const session = 'context-2026-12-10-0900.md';
      repo.session(session);
      repo.commit('docs: session');
      repo.spec('calc', [session]);
      repo.commit('docs(calc): spec');
      repo.plan('calc', {
        next,
        rows: [
          ['P01', 'completed'],
          ['P02', 'in progress'],
        ],
      });
      if (cards) repo.phase('calc', 'P02', cards);
      repo.commit('docs(calc): plan');
      const lines = statusLines(repo);
      assert.ok(lines.includes(`- calc: ${stage} (Next: ${next})`), `${next}: ${JSON.stringify(lines)}`);
      assert.equal(lines.at(-1), `Next: ${command}`, next);
    }
  });

  test('[R186-07] a Session counts for the Products by its tags, then by the specs that name it, then for the first', () => {
    const session = 'context-2026-12-10-0900.md';
    const features = [{ name: 'both', products: ['calc', 'report'], focus: 'both products' }];

    // Tagged for calc and report: counts for both.
    let repo = memoryRepo();
    {
      start(repo, features);
      repo.session(session, { tags: ['calc', 'report'] });
      repo.commit('docs: session');
      const lines = statusLines(repo);
      assert.ok(lines.includes('- calc: needs spec (new Product)'), JSON.stringify(lines));
      assert.ok(lines.includes('- report: needs spec (new Product)'), JSON.stringify(lines));
    }

    // Untagged and named by the report spec: counts for report only.
    repo = memoryRepo();
    {
      start(repo, features);
      repo.session(session);
      repo.commit('docs: session');
      repo.spec('report', [session]);
      repo.commit('docs(report): spec');
      const lines = statusLines(repo);
      assert.ok(lines.includes('- calc: needs session (new Product)'), JSON.stringify(lines));
      assert.ok(lines.includes('- report: needs plan'), JSON.stringify(lines));
    }

    // Untagged and named by no spec: counts for calc only.
    repo = memoryRepo();
    {
      start(repo, features);
      repo.session(session);
      repo.commit('docs: session');
      const lines = statusLines(repo);
      assert.ok(lines.includes('- calc: needs spec (new Product)'), JSON.stringify(lines));
      assert.ok(lines.includes('- report: needs session (new Product)'), JSON.stringify(lines));
    }
  });

  test('[R186-08] a superseded Session is ignored, so the spec that names the newer one is enough', () => {
    const repo = memoryRepo();
    start(repo, [{ name: 'calc-work', products: ['calc'], focus: 'calc work' }]);
    const s1 = 'context-2026-12-10-0900.md';
    const s2 = 'context-2026-12-11-0900.md';
    repo.session(s1, { tags: ['calc'] });
    repo.commit('docs: first session');
    repo.session(s2, { tags: ['calc'], supersedes: s1 });
    repo.commit('docs: second session');
    repo.spec('calc', [s2]);
    repo.commit('docs(calc): spec');
    const lines = statusLines(repo);
    assert.ok(lines.includes('- calc: needs plan'), JSON.stringify(lines));
    assert.ok(!lines.some((line) => line.includes('needs spec')), JSON.stringify(lines));
  });

  test('[R187-01] the earliest stage goes first across the Products', () => {
    const repo = memoryRepo();
    start(repo, [{ name: 'export', products: ['calc', 'report'], focus: 'faster export' }]);
    const session = 'context-2026-12-10-0900.md';
    repo.session(session, { tags: ['calc', 'report'] });
    repo.commit('docs: session');
    repo.spec('calc', [session]);
    repo.commit('docs(calc): spec');
    const lines = statusLines(repo);
    assert.ok(lines.includes('- calc: needs plan'), JSON.stringify(lines));
    assert.ok(lines.includes('- report: needs spec (new Product)'), JSON.stringify(lines));
    assert.equal(lines.at(-1), 'Next: /behavior-spec report');
  });

  test('[R187-02] queued Features follow the Product lines and only 1 line starts Next:', () => {
    const repo = memoryRepo();
    start(repo, [
      { name: 'export', products: ['calc'], focus: 'faster export' },
      { name: 'dark-mode', products: ['calc'], focus: 'dark mode' },
      { name: 'themes', products: ['calc', 'report'], focus: 'themes' },
    ]);
    const lines = statusLines(repo);
    assert.deepEqual(lines, [
      'Feature Queue: main',
      'Active: export',
      '- calc: needs session (new Product)',
      'Queued:',
      '2. dark-mode - calc',
      '3. themes - calc, report',
      'Next: /brain-storm faster export - Feature export, Products: calc',
    ]);
    assert.equal(lines.filter((line) => line.startsWith('Next: ')).length, 1);
  });

  test('[R187-03] a focus with no Session is the lead of the brain-storm command', () => {
    const repo = memoryRepo();
    start(repo, [{ name: 'export', products: ['calc'], focus: 'faster export' }]);
    const lines = statusLines(repo);
    assert.equal(lines.at(-1), 'Next: /brain-storm faster export - Feature export, Products: calc');
  });
}

// Moved from acceptance/p41-s03.test.mjs.
{
  const S1 = 'context-2026-12-01-0900.md';

  const S2 = 'context-2026-12-02-0900.md';

  const feature = (name, products, focus = `work ${name}`) => ({ name, products, focus });

  function withRepo(body) {
    return body(memoryRepo());
  }

  function r18610Repo(repo) {
    repo.queue({ features: [feature('a', ['calc'])] });
    repo.commit('queue: a');
    repo.session(S1, { status: 'final' });
    repo.commit('session: S1');
    repo.land('calc', [S1]);
    repo.queue({ features: [feature('a', ['calc']), feature('b', ['calc'])] });
    repo.commit('queue: a, b');
    repo.session(S2, { status: 'final' });
    repo.commit('session: S2');
    repo.spec('calc', [S1, S2]);
    repo.commit('spec: calc names S1 and S2');
  }

  function r18611Repo(repo, next) {
    repo.queue({ features: [feature('export', ['report', 'calc'])] });
    repo.commit('queue: export');
    repo.session(S1, { status: 'final', tags: ['report', 'calc'] });
    repo.commit('session: S1');
    repo.land('report', [S1], { next });
    repo.spec('calc', [S1]);
    repo.commit('spec: calc names S1');
  }

  // The lines of a status run that must give exit code 0.
  function statusOf(repo) {
    const got = core.statusResult(repo.port, {});
    assert.equal(got.code, 0, `status exit code; lines: ${got.lines.join('\n')}`);
    return { lines: got.lines };
  }

  test('[R186-11] carry-forward counts as landed, and the Feature is done once every Product has landed', () => {
    withRepo((repo) => {
      r18611Repo(repo, 'carry-forward');
      const first = statusOf(repo).lines;
      assert.ok(first.includes('- report: landed (Next: carry-forward)'), first.join('\n'));
      assert.equal(first.at(-1), 'Next: /work-planner calc');
      repo.land('calc', [S1]);
      const second = statusOf(repo).lines;
      assert.equal(second.at(-1), NEXT_ALL_DONE);
    });
  });

  test('[R186-12] carry-forward with a Phase number does not count as landed', () => {
    withRepo((repo) => {
      r18611Repo(repo, 'carry-forward P02');
      const { lines } = statusOf(repo);
      assert.ok(lines.includes('- report: planning (Next: carry-forward P02)'), lines.join('\n'));
    });
  });

  test('[R186-13] a Session stays with the Entry that was current when it was first committed', () => {
    withRepo((repo) => {
      // Queue file [a, b] first, then S1 (a is current), a lands (a is done), then S2 (b is current).
      repo.queue({ features: [feature('a', ['calc']), feature('b', ['calc'])] });
      repo.commit('queue: a, b');
      repo.session(S1, { status: 'final' });
      repo.commit('session: S1');
      repo.land('calc', [S1]);
      repo.session(S2, { status: 'final' });
      repo.commit('session: S2');
      const { lines } = statusOf(repo);
      assert.ok(lines.includes('Active: b'), lines.join('\n'));
      assert.ok(lines.includes('- calc: needs spec (Next: done)'), lines.join('\n'));
    });
  });

  test('[R186-13] a Session committed before the Feature Queue file existed belongs to no Entry', () => {
    withRepo((repo) => {
      // S2 is committed first, with no queue file. Then the queue file [a, b], then S1 (a is current), then a lands.
      repo.session(S2, { status: 'final' });
      repo.commit('session: S2 before the queue file');
      repo.queue({ features: [feature('a', ['calc']), feature('b', ['calc'])] });
      repo.commit('queue: a, b');
      repo.session(S1, { status: 'final' });
      repo.commit('session: S1');
      repo.land('calc', [S1]);
      const { lines } = statusOf(repo);
      assert.ok(lines.includes('Active: b'), lines.join('\n'));
      assert.ok(lines.includes('- calc: needs session (Next: done)'), lines.join('\n'));
    });
  });

  test('[R186-14] later work on the Product of a done Feature never reopens it', () => {
    withRepo((repo) => {
      repo.queue({ features: [feature('a', ['calc'])] });
      repo.commit('queue: a');
      repo.session(S1, { status: 'final' });
      repo.commit('session: S1');
      repo.land('calc', [S1]);
      // After a is done: a new Session, a changed spec, then the Plan moves to Next: P05 S01.
      repo.session(S2, { status: 'final' });
      repo.commit('session: S2');
      repo.spec('calc', [S1, S2]);
      repo.commit('spec: calc names S1 and S2');
      repo.plan('calc', {
        next: 'P05 S01',
        rows: [
          ['P01', 'completed'],
          ['P05', 'in progress'],
        ],
      });
      repo.commit('plan: P05 S01');
      const { lines } = statusOf(repo);
      assert.ok(lines[0].endsWith(' - empty'), lines[0]);
      assert.equal(lines.at(-1), NEXT_ALL_DONE);
    });
  });

  test('[R186-15] removing a done Feature from the file does not change the status output', () => {
    withRepo((repo) => {
      r18610Repo(repo);
      const before = statusOf(repo);
      repo.queue({ features: [feature('b', ['calc'])] });
      repo.commit('queue: remove a');
      const after = statusOf(repo);
      assert.deepEqual(after.lines, before.lines);
      assert.ok(after.lines.includes('Active: b'), after.lines.join('\n'));
    });
  });

  test('[R186-16] a second final Session for a landed Product reopens its stage to needs spec', () => {
    withRepo((repo) => {
      repo.queue({ features: [feature('export', ['calc', 'report'])] });
      repo.commit('queue: export');
      repo.session(S1, { status: 'final', tags: ['calc', 'report'] });
      repo.commit('session: S1');
      repo.land('calc', [S1]);
      const before = statusOf(repo).lines;
      assert.ok(before.includes('- calc: landed (Next: done)'), before.join('\n'));
      repo.session(S2, { status: 'final', tags: ['calc'] });
      repo.commit('session: S2 for calc');
      const { lines } = statusOf(repo);
      assert.ok(lines.includes('- calc: needs spec (Next: done)'), lines.join('\n'));
      assert.equal(lines.filter((line) => line.startsWith('- calc: landed')).length, 0);
    });
  });

  test('[R187-04] with every Feature done and one parked Incubation, status prints exactly 3 lines', () => {
    withRepo((repo) => {
      repo.queue({ features: [feature('a', ['calc'])] });
      repo.commit('queue: a');
      repo.session(S1, { status: 'final' });
      repo.commit('session: S1');
      repo.land('calc', [S1]);
      repo.incubation('dark-mode', 'incubating');
      repo.commit('incubation: dark-mode');
      const { lines } = statusOf(repo);
      assert.deepEqual(lines, ['Feature Queue: main - empty', 'Parked Incubations: dark-mode', NEXT_ALL_DONE]);
    });
  });
}

// Moved from acceptance/p41-s04.test.mjs.
{
  const SESSION = 'context-2026-12-21-0900.md';

  const RETIRE = ['/retire', 'product'].join('-');

  const ROWS_OPEN = [
    ['P01', 'completed'],
    ['P02', 'in progress'],
  ];

  const ROWS_DONE = [
    ['P01', 'completed'],
    ['P02', 'completed'],
  ];

  function base(repo, { products, specs, tags = products, name = 'export' }) {
    repo.queue({ features: [{ name, products, focus: 'faster export' }] });
    repo.commit('chore: queue');
    repo.session(SESSION, { tags });
    repo.commit('docs: session');
    for (const slug of specs) repo.spec(slug, [SESSION]);
    repo.commit('docs: specs');
  }

  function branch(repo, name, fn) {
    repo.branch(name);
    repo.checkout(name);
    fn();
    repo.commit(`work: ${name}`);
  }

  const toMain = (repo) => repo.checkout('main');

  const first = (out) => out[0];

  const last = (out) => out[out.length - 1];

  // The lines of a status run that must give exit code 0.
  function run(repo) {
    const got = core.statusResult(repo.port, {});
    assert.equal(got.code, 0, `status exit code; lines: ${got.lines.join('\n')}`);
    return got.lines;
  }

  test('[R187-06] a green Plan on an open branch is ready to land on main and on the branch', () => {
    const repo = memoryRepo();
    base(repo, { products: ['calc'], specs: ['calc'] });
    branch(repo, 'workflow/calc-p02', () => {
      repo.plan('calc', { next: 'plan P03', rows: ROWS_DONE });
    });
    toMain(repo);
    const onMain = run(repo);
    repo.checkout('workflow/calc-p02');
    const onBranch = run(repo);
    for (const out of [onMain, onBranch]) {
      assert.equal(first(out), 'Feature Queue: workflow/calc-p02');
      assert.ok(out.includes('- calc: ready to land (Next: plan P03)'), out.join('\n'));
      assert.equal(last(out), 'Next: /pull-work calc');
    }
  });

  test('[R187-07] a branch that changes only an Incubation and docs changes nothing in the output', () => {
    const repo = memoryRepo();
    base(repo, { products: ['calc'], specs: [], tags: [] });
    const before = run(repo);
    assert.equal(first(before), 'Feature Queue: main');
    assert.equal(last(before), 'Next: /behavior-spec calc');
    branch(repo, 'workflow/notes', () => {
      repo.incubation('notes', 'incubating');
      repo.write('docs/notes.md', '# Notes\n');
    });
    toMain(repo);
    const after = run(repo);
    assert.deepEqual(after, before);
  });

  test('[R187-08] two open branches: the one with a Product of the Feature leads and a Warning lists both', () => {
    const repo = memoryRepo();
    base(repo, { products: ['report'], specs: ['report'] });
    repo.spec('calc', []);
    repo.commit('docs: calc spec');
    branch(repo, 'workflow/calc-p02', () => {
      repo.plan('calc', { next: 'P02 S03', rows: ROWS_OPEN });
      repo.phase('calc', 'P02', [['S03', 'build']]);
    });
    toMain(repo);
    branch(repo, 'workflow/report-p01', () => {
      repo.plan('report', { next: 'P01 S02', rows: [['P01', 'in progress']] });
      repo.phase('report', 'P01', [
        ['S01', 'build'],
        ['S02', 'build'],
      ]);
    });
    toMain(repo);
    const out = run(repo);
    assert.equal(first(out), 'Feature Queue: workflow/report-p01');
    assert.equal(out[out.length - 2], 'Warning: open Working Branches: workflow/calc-p02, workflow/report-p01');
    assert.equal(last(out), 'Next: /pull-work report');
  });

  test('[R187-11] a retire branch with no change is open and prints the retire command', () => {
    const repo = memoryRepo();
    base(repo, { products: ['calc'], specs: ['calc'] });
    repo.branch('workflow/retire-calc');
    const onMain = run(repo);
    assert.equal(first(onMain), 'Feature Queue: workflow/retire-calc');
    assert.equal(last(onMain), `Next: ${RETIRE} calc`);
    repo.checkout('workflow/retire-calc');
    const onBranch = run(repo);
    assert.equal(first(onBranch), 'Feature Queue: workflow/retire-calc');
    assert.equal(last(onBranch), `Next: ${RETIRE} calc`);
  });

  test('[R187-12] mid-Phase planning due gives /work-planner; a branch that adds only a spec gives /work-planner', () => {
    const one = memoryRepo();
    {
      base(one, { products: ['calc'], specs: ['calc'] });
      branch(one, 'workflow/calc-p02', () => {
        one.plan('calc', { next: 'phase review P02', rows: ROWS_OPEN });
        one.phase('calc', 'P02', [['S01', 'build']]);
      });
      toMain(one);
      const out = run(one);
      assert.equal(first(out), 'Feature Queue: workflow/calc-p02');
      assert.equal(last(out), 'Next: /work-planner calc');
    }
    const two = memoryRepo();
    {
      base(two, { products: ['report'], specs: [] });
      branch(two, 'workflow/report-spec', () => {
        two.spec('report', [SESSION]);
      });
      toMain(two);
      const out = run(two);
      assert.equal(first(out), 'Feature Queue: workflow/report-spec');
      assert.equal(last(out), 'Next: /work-planner report');
    }
  });

  test('[R187-13] a mid-Phase Product leads over a green one; with both green the first declared leads', () => {
    const one = memoryRepo();
    {
      base(one, { products: ['calc', 'report'], specs: ['calc', 'report'] });
      branch(one, 'workflow/export-p01', () => {
        one.plan('calc', { next: 'done', rows: [['P01', 'completed']] });
        one.plan('report', { next: 'P01 S02', rows: [['P01', 'in progress']] });
        one.phase('report', 'P01', [
          ['S01', 'build'],
          ['S02', 'build'],
        ]);
      });
      toMain(one);
      const out = run(one);
      assert.equal(first(out), 'Feature Queue: workflow/export-p01');
      assert.equal(last(out), 'Next: /pull-work report');
    }
    const two = memoryRepo();
    {
      base(two, { products: ['calc', 'report'], specs: ['calc', 'report'] });
      branch(two, 'workflow/export-p01', () => {
        two.plan('calc', { next: 'done', rows: [['P01', 'completed']] });
        two.plan('report', { next: 'done', rows: [['P01', 'completed']] });
      });
      toMain(two);
      const out = run(two);
      assert.equal(first(out), 'Feature Queue: workflow/export-p01');
      assert.equal(last(out), 'Next: /pull-work calc');
    }
  });

  test('[R187-14] a checked-out branch with no Plan or spec change is read; another open branch is not', () => {
    const repo = memoryRepo();
    base(repo, { products: ['calc'], specs: [], tags: [] });
    branch(repo, 'workflow/calc-p02', () => {
      repo.spec('calc', [SESSION]);
      repo.plan('calc', { next: 'P02 S03', rows: ROWS_OPEN });
      repo.phase('calc', 'P02', [['S03', 'build']]);
    });
    toMain(repo);
    branch(repo, 'incubate/notes', () => {
      repo.write('docs/notes.md', '# Notes\n');
    });
    const out = run(repo);
    assert.equal(first(out), 'Feature Queue: incubate/notes');
    assert.equal(last(out), 'Next: /behavior-spec calc');
  });
}

// Moved from acceptance/p43-s02.test.mjs.
{
  const SESSION = 'context-2026-12-21-0900.md';

  const RELIEF_LINE = 'Relief: fix-total on calc (defect) - active';

  const BUG_NEXT = 'Next: /work-planner calc bug: total ignores negative rows';

  const EXPORT = { name: 'export', products: ['calc'], focus: 'faster export' };

  const fixTotal = (phases = 1) => ({
    name: 'fix-total',
    product: 'calc',
    route: 'defect',
    focus: 'total ignores negative rows',
    phases,
  });

  function rows(completed, last = 'planned') {
    const done = Array.from({ length: completed }, (_, i) => [`P0${i + 1}`, 'completed']);
    return [...done, [`P0${completed + 1}`, last]];
  }

  function exportBase(repo, plan = { next: 'plan P03', rows: rows(2) }) {
    repo.queue({ features: [EXPORT] });
    repo.commit('chore: queue');
    repo.session(SESSION);
    repo.commit('docs: session');
    repo.land('calc', [SESSION], plan);
  }

  function addRelief(repo, { features = [EXPORT], phases = 1 } = {}) {
    repo.queue({ features, relief: fixTotal(phases) });
    repo.commit('chore: add relief');
  }

  function completePhases(repo, completed) {
    repo.plan('calc', { next: `plan P0${completed + 1}`, rows: rows(completed) });
    repo.commit(`docs(calc): P0${completed} completed`);
  }

  const startsNone = (lines, prefix) =>
    assert.deepEqual(
      lines.filter((line) => line.startsWith(prefix)),
      [],
      lines.join('\n'),
    );

  function assertActive(lines) {
    assert.ok(lines.includes(RELIEF_LINE), lines.join('\n'));
    assert.ok(lines.includes('Paused: export'), lines.join('\n'));
    startsNone(lines, 'Active:');
  }

  function withRepo(body) {
    return body(memoryRepo());
  }

  // The lines of a status run that must give exit code 0.
  function statusOf(repo) {
    const got = core.statusResult(repo.port, {});
    assert.equal(got.code, 0, `status exit code; lines: ${got.lines.join('\n')}`);
    return { lines: got.lines };
  }

  test('[R190-02] a completed Phase only on an open Working Branch does not end the Relief', () => {
    withRepo((repo) => {
      exportBase(repo);
      addRelief(repo);
      repo.branch('workflow/calc-p03');
      repo.checkout('workflow/calc-p03');
      completePhases(repo, 3);
      const onBranch = statusOf(repo).lines;
      repo.checkout('main');
      const onMain = statusOf(repo).lines;
      for (const lines of [onBranch, onMain]) {
        assertActive(lines);
        assert.equal(lines.at(-1), 'Next: /pull-work calc');
      }
    });
  });

  test('[R190-03] a Relief with phases 2 is done after the second new completed Phase, not after the first', () => {
    withRepo((repo) => {
      exportBase(repo);
      addRelief(repo, { phases: 2 });
      completePhases(repo, 3);
      const first = statusOf(repo).lines;
      assertActive(first);
      assert.equal(first.at(-1), BUG_NEXT);
      completePhases(repo, 4);
      const second = statusOf(repo).lines;
      startsNone(second, 'Relief:');
      assert.ok(second.includes('Active: export'), second.join('\n'));
      assert.equal(second.at(-1), 'Next: /work-planner calc');
    });
  });

  test('[R190-04] a Phase completed in the commit that adds the Relief does not count', () => {
    withRepo((repo) => {
      exportBase(repo, { next: 'P03 S01', rows: rows(2, 'in progress') });
      repo.queue({ features: [EXPORT], relief: fixTotal() });
      repo.plan('calc', { next: 'plan P04', rows: rows(3) });
      repo.commit('chore: add relief and complete P03');
      const { lines } = statusOf(repo);
      assertActive(lines);
      assert.equal(lines.at(-1), BUG_NEXT);
    });
  });

  test('[R190-05] raising phases on a done Relief that is still in the file makes it active again', () => {
    withRepo((repo) => {
      exportBase(repo);
      addRelief(repo);
      completePhases(repo, 3);
      const done = statusOf(repo).lines;
      startsNone(done, 'Relief:');
      repo.queue({ features: [EXPORT], relief: fixTotal(2) });
      repo.commit('chore: extend relief');
      assertActive(statusOf(repo).lines);
    });
  });

  test('[R190-06] with no Feature and a done Relief, status says that the Feature Queue is empty', () => {
    withRepo((repo) => {
      repo.land('calc', [], { next: 'plan P03', rows: rows(2) });
      addRelief(repo, { features: [] });
      const active = statusOf(repo).lines;
      assert.ok(active.includes(RELIEF_LINE), active.join('\n'));
      completePhases(repo, 3);
      const { lines } = statusOf(repo);
      assert.deepEqual(lines, ['Feature Queue: main - empty', NEXT_EMPTY]);
    });
  });
}

// Moved from acceptance/p43-s03.test.mjs.
{
  const SESSION = 'context-2026-12-21-0900.md';

  const FIX = { name: 'fix-total', product: 'calc', route: 'defect', focus: 'total ignores negative rows', phases: 1 };

  const ACTIVE = 'Relief: fix-total on calc (defect) - active';

  const DONE_TWO = [
    ['P01', 'completed'],
    ['P02', 'completed'],
  ];

  const exportOn = (slug) => ({ name: 'export', products: [slug], focus: 'faster export' });

  function base(repo, product = 'calc') {
    repo.queue({ features: [exportOn(product)] });
    repo.commit('chore: queue');
    repo.session(SESSION, { tags: [product] });
    repo.commit('docs: session');
    repo.land(product, [SESSION], { next: 'plan P03', rows: [...DONE_TWO, ['P03', 'planned']] });
  }

  function addRelief(repo, product = 'calc') {
    repo.queue({ features: [exportOn(product)], relief: FIX });
    repo.commit('docs(workflow): update feature queue');
  }

  function branch(repo, name, fn) {
    repo.branch(name);
    repo.checkout(name);
    fn();
    repo.commit(`work: ${name}`);
  }

  const toMain = (repo) => repo.checkout('main');

  function midPhase(repo, slug, phase, done = []) {
    repo.plan(slug, { next: `${phase} S01`, rows: [...done, [phase, 'in progress']] });
    repo.phase(slug, phase, [['S01', 'build']]);
  }

  const first = (out) => out[0];

  const last = (out) => out[out.length - 1];

  const reliefLines = (out) => out.filter((line) => line.startsWith('Relief:'));

  function assertHas(out, line) {
    assert.ok(out.includes(line), `missing "${line}" in:\n${out.join('\n')}`);
  }

  function threeBranches(repo) {
    base(repo, 'report');
    repo.land('aaa', [], { next: 'plan P02', rows: [['P01', 'completed']] });
    repo.land('calc', [], { next: 'plan P03', rows: [...DONE_TWO, ['P03', 'planned']] });
    addRelief(repo, 'report');
    branch(repo, 'workflow/aaa-p01', () => midPhase(repo, 'aaa', 'P02', [['P01', 'completed']]));
    toMain(repo);
    branch(repo, 'workflow/calc-p03', () => midPhase(repo, 'calc', 'P03', DONE_TWO));
    toMain(repo);
    branch(repo, 'workflow/report-p01', () => midPhase(repo, 'report', 'P03', DONE_TWO));
    toMain(repo);
  }

  // The lines of a status run that must give exit code 0.
  function run(repo) {
    const got = core.statusResult(repo.port, {});
    assert.equal(got.code, 0, `status exit code; lines: ${got.lines.join('\n')}`);
    return got.lines;
  }

  test('[R189-07] a branch cut from a main commit that holds the Relief leaves it active', () => {
    const repo = memoryRepo();
    base(repo);
    addRelief(repo);
    branch(repo, 'workflow/calc-p03', () => midPhase(repo, 'calc', 'P03', DONE_TWO));
    const onBranch = run(repo);
    toMain(repo);
    const onMain = run(repo);
    for (const out of [onBranch, onMain]) {
      assert.deepEqual(reliefLines(out), [ACTIVE], out.join('\n'));
      assertHas(out, 'Paused: export');
      assert.equal(last(out), 'Next: /pull-work calc');
    }
  });

  test("[R187-15] with 3 open branches the one that changes the active Relief's Product leads", () => {
    const repo = memoryRepo();
    threeBranches(repo);
    const out = run(repo);
    assert.equal(first(out), 'Feature Queue: workflow/calc-p03', out.join('\n'));
    assert.equal(last(out), 'Next: /pull-work calc');
  });

  test("[R191-24] preview on main names the branch of the active Relief's Product and changes nothing", () => {
    const repo = memoryRepo();
    threeBranches(repo);
    const snap = () => ({ file: repo.port.read(QUEUE_FILE), head: repo.hash() });
    const before = snap();
    const current = repo.port.read(QUEUE_FILE);
    const got = core.branchStop(repo.port, current);
    assert.equal(got?.code, 3, JSON.stringify(got));
    assert.deepEqual(got.lines.slice(0, 1), ['queue: open-working-branch: switch to workflow/calc-p03, then rerun.']);
    assert.deepEqual(snap(), before, 'preview changed the repository');
  });
}

// Moved from acceptance/p43-s04.test.mjs.
{
  const S1 = 'context-2026-12-01-0900.md';

  const S2 = 'context-2026-12-21-0900.md';

  const EXPORT = { name: 'export', products: ['calc'], focus: 'faster export' };

  const capRows = (route = 'change') => ({
    name: 'cap-rows',
    product: 'calc',
    route,
    focus: 'cap rows at 1000',
    phases: 1,
  });

  const P03_PLANNED = [
    ['P01', 'completed'],
    ['P02', 'completed'],
    ['P03', 'planned'],
  ];

  const P03_COMPLETED = [
    ['P01', 'completed'],
    ['P02', 'completed'],
    ['P03', 'completed'],
    ['P04', 'planned'],
  ];

  const FIRST = 'Feature Queue: main';

  const RELIEF_CHANGE = 'Relief: cap-rows on calc (change) - active';

  const RELIEF_DEFECT = 'Relief: cap-rows on calc (defect) - active';

  const PAUSED = 'Paused: export';

  const EXPORT_PLANNING = '- calc: planning (Next: plan P03)';

  const NEXT_BRAIN_STORM = 'Next: /brain-storm cap rows at 1000 - Relief cap-rows, Product: calc, one Phase only';

  function withRepo(body) {
    return body(memoryRepo());
  }

  function baseRepo(repo) {
    repo.queue({ features: [EXPORT] });
    repo.commit('queue: export');
    repo.session(S1);
    repo.commit('session: S1');
    repo.land('calc', [S1], { next: 'plan P03', rows: P03_PLANNED });
  }

  function reliefRepo(repo, route) {
    baseRepo(repo);
    repo.queue({ features: [EXPORT], relief: capRows(route) });
    repo.commit('queue: cap-rows');
  }

  // The lines of a status run that must give exit code 0.
  function statusLines(repo) {
    const got = core.statusResult(repo.port, {});
    assert.equal(got.code, 0, `status exit code; lines: ${got.lines.join('\n')}`);
    return got.lines;
  }

  test('[R190-07] a change Relief with no Session needs one and gives the /brain-storm command with its focus', () => {
    withRepo((repo) => {
      reliefRepo(repo);
      assert.deepEqual(statusLines(repo), [
        FIRST,
        RELIEF_CHANGE,
        '- calc: needs session (Next: plan P03)',
        PAUSED,
        EXPORT_PLANNING,
        NEXT_BRAIN_STORM,
      ]);
    });
  });

  test('[R190-09] a draft Session of the Relief gives the command that finishes the draft', () => {
    withRepo((repo) => {
      reliefRepo(repo);
      repo.session(S2, { status: 'draft' });
      repo.commit('session: S2 draft');
      assert.deepEqual(statusLines(repo), [
        FIRST,
        RELIEF_CHANGE,
        '- calc: draft session (Next: plan P03)',
        PAUSED,
        EXPORT_PLANNING,
        'Next: /brain-storm finish the draft .workflow/sessions/context-2026-12-21-0900.md - Relief cap-rows, Product: calc, one Phase only',
      ]);
    });
  });

  test('[R190-10] a spec that names the Session and is not reconciled gives needs plan and /work-planner', () => {
    withRepo((repo) => {
      reliefRepo(repo);
      repo.session(S2);
      repo.commit('session: S2');
      repo.spec('calc', [S1, S2]);
      repo.commit('docs(calc): spec names S2');
      const lines = statusLines(repo);
      assert.deepEqual(
        lines.slice(0, 4),
        [FIRST, RELIEF_CHANGE, '- calc: needs plan (Next: plan P03)', PAUSED],
        lines.join('\n'),
      );
      assert.equal(lines.at(-1), 'Next: /work-planner calc');
    });
  });

  test('[R190-11] a defect Relief with a Session follows the change stages and prints no bug: command', () => {
    withRepo((repo) => {
      reliefRepo(repo, 'defect');
      repo.session(S2);
      repo.commit('session: S2');
      const lines = statusLines(repo);
      assert.deepEqual(lines, [
        FIRST,
        RELIEF_DEFECT,
        '- calc: needs spec (Next: plan P03)',
        PAUSED,
        EXPORT_PLANNING,
        'Next: /behavior-spec calc',
      ]);
      assert.equal(lines.filter((line) => line.includes('bug:')).length, 0, lines.join('\n'));
    });
  });

  test('[R190-12] a Session committed with the first commit of the Relief, or after it is done, belongs to the Feature', () => {
    withRepo((repo) => {
      baseRepo(repo);
      repo.queue({ features: [EXPORT], relief: capRows() });
      repo.session(S2);
      repo.commit('queue: cap-rows, session: S2');
      assert.deepEqual(
        statusLines(repo),
        [
          FIRST,
          RELIEF_CHANGE,
          '- calc: needs session (Next: plan P03)',
          PAUSED,
          '- calc: needs spec (Next: plan P03)',
          NEXT_BRAIN_STORM,
        ],
        'S2 in the commit that first holds cap-rows',
      );
    });
    withRepo((repo) => {
      reliefRepo(repo);
      repo.plan('calc', { next: 'plan P04', rows: P03_COMPLETED });
      repo.commit('docs(calc): P03 completed');
      repo.session(S2);
      repo.commit('session: S2');
      assert.deepEqual(
        statusLines(repo),
        [FIRST, 'Active: export', '- calc: needs spec (Next: plan P04)', 'Next: /behavior-spec calc'],
        'S2 after cap-rows is done',
      );
    });
  });

  test('[R186-26] a tag that the Relief does not list gives a Mismatch: line that names the Relief', () => {
    withRepo((repo) => {
      reliefRepo(repo);
      repo.session(S2, { tags: ['calc', 'report'] });
      repo.commit('session: S2');
      assert.deepEqual(statusLines(repo), [
        FIRST,
        RELIEF_CHANGE,
        '- calc: needs spec (Next: plan P03)',
        PAUSED,
        EXPORT_PLANNING,
        'Mismatch: context-2026-12-21-0900.md names report, which cap-rows does not list.',
        'Next: /behavior-spec calc',
      ]);
    });
  });
}
