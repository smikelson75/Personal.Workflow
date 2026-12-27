// Acceptance tests for P41 S02: live stages and the next command of the active Feature, through `queue.mjs status`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { QUEUE_FILE, linesOf, queueRepo } from '../support/queue-repo.mjs';

const INC = (slug) => `.workflow/incubations/${slug}.md`;

// Runs status, asserts exit 0 first, and returns the stdout lines.
function statusLines(repo) {
  const res = repo.run(['status']);
  assert.equal(res.status, 0, `status exit code (stderr: ${res.stderr})`);
  return linesOf(res.stdout);
}

// Writes and commits the Feature Queue (and graduated Incubations) before anything that belongs to its Features.
function start(repo, features, incubations = []) {
  repo.queue({ features });
  for (const slug of incubations) repo.incubation(slug, 'graduated');
  repo.commit('docs: queue');
}

// The `export` Feature of R186-04 and R186-05: a source, `calc` and `report`, a calc spec and Plan at Next: done.
function exportRepo() {
  const repo = queueRepo();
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

test('[R186-02] a final Session that the spec does not name gives needs spec and /behavior-spec', () => {
  const repo = queueRepo();
  try {
    start(repo, [{ name: 'feature-queue', products: ['workflow-core'], source: INC('feature-queue') }], ['feature-queue']);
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
  } finally {
    repo.cleanup();
  }
});

test('[R186-03] after the spec names the Session the stage is needs plan and the queue file is unchanged', () => {
  const repo = queueRepo();
  try {
    start(repo, [{ name: 'feature-queue', products: ['workflow-core'], source: INC('feature-queue') }], ['feature-queue']);
    const session = 'context-2026-12-19-2243.md';
    repo.session(session, { names: INC('feature-queue') });
    repo.commit('docs: session');
    repo.spec('workflow-core', []);
    repo.commit('docs(workflow-core): spec');
    repo.plan('workflow-core', { next: 'done' });
    repo.commit('docs(workflow-core): plan');
    repo.spec('workflow-core', [session], { note: 'names the session' });
    repo.commit('docs(workflow-core): name the session');
    const before = readFileSync(join(repo.dir, QUEUE_FILE), 'utf8');
    const lines = statusLines(repo);
    assertOrder(lines, ['Active: feature-queue', '- workflow-core: needs plan (Next: done)']);
    assert.equal(lines.at(-1), 'Next: /work-planner workflow-core');
    assert.equal(readFileSync(join(repo.dir, QUEUE_FILE), 'utf8'), before);
  } finally {
    repo.cleanup();
  }
});

test('[R186-04] Products with no Session are at needs session and the lead is the source', () => {
  const repo = exportRepo();
  try {
    const lines = statusLines(repo);
    assertOrder(lines, ['Active: export', '- calc: needs session (Next: done)', '- report: needs session (new Product)']);
    assert.equal(
      lines.at(-1),
      'Next: /brain-storm from .workflow/incubations/export.md - Feature export, Products: calc, report',
    );
  } finally {
    repo.cleanup();
  }
});

test('[R186-05] a draft Session gives draft session and a finish-the-draft command', () => {
  const repo = exportRepo();
  try {
    repo.session('context-2026-12-21-0900.md', { status: 'draft', tags: ['calc'] });
    repo.commit('docs: draft session');
    const lines = statusLines(repo);
    assert.ok(lines.includes('- calc: draft session (Next: done)'), JSON.stringify(lines));
    assert.equal(
      lines.at(-1),
      'Next: /brain-storm finish the draft .workflow/sessions/context-2026-12-21-0900.md - Feature export, Products: calc',
    );
  } finally {
    repo.cleanup();
  }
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
    const repo = queueRepo();
    try {
      start(repo, [{ name: 'calc-work', products: ['calc'], focus: 'calc work' }]);
      const session = 'context-2026-12-10-0900.md';
      repo.session(session);
      repo.commit('docs: session');
      repo.spec('calc', [session]);
      repo.commit('docs(calc): spec');
      repo.plan('calc', { next, rows: [['P01', 'completed'], ['P02', 'in progress']] });
      if (cards) repo.phase('calc', 'P02', cards);
      repo.commit('docs(calc): plan');
      const lines = statusLines(repo);
      assert.ok(lines.includes(`- calc: ${stage} (Next: ${next})`), `${next}: ${JSON.stringify(lines)}`);
      assert.equal(lines.at(-1), `Next: ${command}`, next);
    } finally {
      repo.cleanup();
    }
  }
});

test('[R186-07] a Session counts for the Products by its tags, then by the specs that name it, then for the first', () => {
  const session = 'context-2026-12-10-0900.md';
  const features = [{ name: 'both', products: ['calc', 'report'], focus: 'both products' }];

  // Tagged for calc and report: counts for both.
  let repo = queueRepo();
  try {
    start(repo, features);
    repo.session(session, { tags: ['calc', 'report'] });
    repo.commit('docs: session');
    const lines = statusLines(repo);
    assert.ok(lines.includes('- calc: needs spec (new Product)'), JSON.stringify(lines));
    assert.ok(lines.includes('- report: needs spec (new Product)'), JSON.stringify(lines));
  } finally {
    repo.cleanup();
  }

  // Untagged and named by the report spec: counts for report only.
  repo = queueRepo();
  try {
    start(repo, features);
    repo.session(session);
    repo.commit('docs: session');
    repo.spec('report', [session]);
    repo.commit('docs(report): spec');
    const lines = statusLines(repo);
    assert.ok(lines.includes('- calc: needs session (new Product)'), JSON.stringify(lines));
    assert.ok(lines.includes('- report: needs plan'), JSON.stringify(lines));
  } finally {
    repo.cleanup();
  }

  // Untagged and named by no spec: counts for calc only.
  repo = queueRepo();
  try {
    start(repo, features);
    repo.session(session);
    repo.commit('docs: session');
    const lines = statusLines(repo);
    assert.ok(lines.includes('- calc: needs spec (new Product)'), JSON.stringify(lines));
    assert.ok(lines.includes('- report: needs session (new Product)'), JSON.stringify(lines));
  } finally {
    repo.cleanup();
  }
});

test('[R186-08] a superseded Session is ignored, so the spec that names the newer one is enough', () => {
  const repo = queueRepo();
  try {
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
  } finally {
    repo.cleanup();
  }
});

test('[R186-09] an uncommitted final Session that names no Incubation belongs to the active Feature', () => {
  const repo = queueRepo();
  try {
    start(repo, [{ name: 'export', products: ['calc'], focus: 'faster export' }]);
    repo.spec('calc', []);
    repo.commit('docs(calc): spec');
    repo.plan('calc', { next: 'done' });
    repo.commit('docs(calc): plan');
    repo.session('context-2026-12-21-0900.md');
    const lines = statusLines(repo);
    assertOrder(lines, ['Active: export', '- calc: needs spec (Next: done)']);
    assert.equal(lines.at(-1), 'Next: /behavior-spec calc');
  } finally {
    repo.cleanup();
  }
});

test('[R187-01] the earliest stage goes first across the Products', () => {
  const repo = queueRepo();
  try {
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
  } finally {
    repo.cleanup();
  }
});

test('[R187-02] queued Features follow the Product lines and only 1 line starts Next:', () => {
  const repo = queueRepo();
  try {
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
  } finally {
    repo.cleanup();
  }
});

test('[R187-03] a focus with no Session is the lead of the brain-storm command', () => {
  const repo = queueRepo();
  try {
    start(repo, [{ name: 'export', products: ['calc'], focus: 'faster export' }]);
    const lines = statusLines(repo);
    assert.equal(lines.at(-1), 'Next: /brain-storm faster export - Feature export, Products: calc');
  } finally {
    repo.cleanup();
  }
});

test('[R186-30] a reconciled spec of 1.2 MB leaves a Product with a build Card at building', () => {
  const repo = queueRepo();
  try {
    start(repo, [{ name: 'calc-work', products: ['calc'], focus: 'calc work' }]);
    const session = 'context-2026-12-10-0900.md';
    repo.session(session);
    repo.commit('docs: session');
    repo.spec('calc', [session], { note: 'one more rule of a large spec. '.repeat(40000) });
    repo.commit('docs(calc): spec');
    repo.plan('calc', { next: 'P02 S01', rows: [['P01', 'completed'], ['P02', 'in progress']] });
    repo.phase('calc', 'P02', [['S01', 'build']]);
    repo.commit('docs(calc): plan');
    const lines = statusLines(repo);
    assert.ok(lines.includes('- calc: building (Next: P02 S01)'), JSON.stringify(lines));
    assert.equal(lines.at(-1), 'Next: /pull-work calc');
  } finally {
    repo.cleanup();
  }
});
