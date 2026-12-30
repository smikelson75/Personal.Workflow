import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { files, lines, read, tempRepo } from '../../support/harness.mjs';

const MAP_SCRIPT = 'core/skills/work-planner/scripts/product-map.mjs';
const REVIEW_SCRIPT = 'core/skills/work-planner/scripts/card-review.mjs';
const MAP = '.workflow/product-map.json';
const PHASE = '.workflow/plans/calc/phase-05.md';

const STOPPED = 'Product Map stopped: ';
const NOT_VALID = 'Product Map not valid - ';

function cardText(card) {
  return [
    `## ${card.id} - Slice ${card.id}`,
    '',
    `- **Kind:** ${card.kind ?? 'build'}`,
    `- **Goal:** Slice ${card.id} works.`,
    '- **Depends on:** none',
    '- **Tier:** junior - pinned',
    ...(card.kind === 'setup'
      ? []
      : ['- **Scenarios:**', `  - R1-${card.id.slice(1)}: Given an input, when it runs, then it prints the total.`]),
    `- **Acceptance tests:** \`tests/calc/${card.id}.test.mjs\``,
    `- **Files:** ${card.files}`,
    '- **Patterns:** `.workflow/specs/calc-spec.md:1 - the title line`',
    '- **Decisions:**',
    '  - Print the total.',
    '- **Do not:** add dependencies',
    '- **Done when:** written at Phase Review',
    '- **Stop and report if:** a file outside Files must change',
  ].join('\n');
}

function phaseText(phase, cards, mapLines = []) {
  const ids = cards.map((card) => card.id);
  const header = [
    `# ${phase} - Totals`,
    '',
    '- **Outcome:** The calculator prints totals.',
    '- **Covers:** R1',
    '- **Invariants:**',
    '  - ES modules, zero dependencies.',
    '- **Harness:**',
    '  - run: `node --test`',
    '- **Not expressible:** none',
    '- **Planning sweeps:**',
    '  - Locked tests: none',
    '  - Sibling rules: none',
    '  - Path case: none',
    ...mapLines,
    '- **Modules:**',
    '  - Made private: none',
    '  - Split: none',
    '  - Wide, not split: none',
    `- **Card Check:** ${ids.length} Cards checked (${ids.join(', ')}); 0 faults fixed (none); 0 unresolved`,
    '- **Gate:**',
    '  - suite: `node --test`',
  ];
  return `${header.join('\n')}\n\n${cards.map(cardText).join('\n\n')}\n`;
}

function slices(phase, cards, status) {
  const rows = cards.map((card) => `| ${card.id} | Slice ${card.id} | ${card.status ?? status} |`);
  return `## ${phase} slices\n\n| # | Slice | Status |\n|---|-------|--------|\n${rows.join('\n')}\n`;
}

function planText(slug, next, tables) {
  const head = `# ${slug} plan\n\n- Lane: standard\n- Next: ${next}\n- Oracle: \`tests/${slug}\`\n`;
  return `${head}\n${tables.join('\n')}`;
}

// A repository of the `calc` Product and, unless `single`, the `ledger` Product. `cards` are the P05 Cards of `calc`.
// `map` is an object of entries per slug, written as `.workflow/product-map.json`.
function fixture({ cards, map, single = false, sources = [], done = [], ledgerDone = [], ignoreCase = false }) {
  const repo = tempRepo();
  const tmp = mkdtempSync(join(tmpdir(), 'p51s02-'));
  const config = spawnSync('git', ['config', 'core.ignorecase', String(ignoreCase)], { cwd: repo.dir });
  assert.equal(config.status, 0);
  const slugs = single ? ['calc'] : ['calc', 'ledger'];
  for (const slug of slugs) {
    repo.write(`.workflow/specs/${slug}-spec.md`, `# ${slug} spec\n\n### R1 - Totals\n- The total is printed.\n`);
    repo.write(`tests/${slug}/base.test.mjs`, 'export const base = 1;\n');
  }
  repo.write('.workflow/language.md', '# Language\n');
  for (const path of sources) repo.write(path, 'export const value = 1;\n');

  const calcPlan = (p05) => {
    const tables = done.length > 0 ? [slices('P04', done, 'completed')] : [];
    tables.push(slices('P05', p05, 'planned'));
    repo.write('.workflow/plans/calc/plan.md', planText('calc', 'phase review P05', tables));
  };
  calcPlan(cards);
  if (done.length > 0) repo.write('.workflow/plans/calc/phase-04.md', phaseText('P04', done));
  if (!single) {
    const tables = ledgerDone.length > 0 ? [slices('P01', ledgerDone, 'completed')] : [];
    repo.write('.workflow/plans/ledger/plan.md', planText('ledger', 'done', tables));
    if (ledgerDone.length > 0) repo.write('.workflow/plans/ledger/phase-01.md', phaseText('P01', ledgerDone));
  }
  const header = (mapLines) => repo.write(PHASE, phaseText('P05', cards, mapLines));
  header([]);
  const writeMap = (products) => repo.write(MAP, `${JSON.stringify({ products })}\n`);
  if (map) writeMap(map);
  repo.commit('fixture');

  const run = (script, args) => {
    const res = repo.run(script, args);
    return { ...res, lines: res.stdout.split(/\r?\n/).filter((line) => line !== '') };
  };
  return {
    repo,
    header,
    writeMap,
    calcPlan,
    hasMap: () => existsSync(join(repo.dir, MAP)),
    mapText: () => readFileSync(join(repo.dir, MAP), 'utf8'),
    products: () => JSON.parse(readFileSync(join(repo.dir, MAP), 'utf8')).products,
    propose: (...changes) => run(MAP_SCRIPT, ['propose', 'calc', 'P05', ...changes]),
    apply: () => run(MAP_SCRIPT, ['apply', 'calc', 'P05']),
    owner: (path) => run(MAP_SCRIPT, ['owner', path]),
    ready: (...extra) => run(REVIEW_SCRIPT, ['ready', 'calc', 'P05', ...extra]),
    saveCheck(ids) {
      const file = join(tmp, 'report.txt');
      writeFileSync(file, `Checked: ${ids.join(', ')}\nFaults: none\n`);
      const res = run(REVIEW_SCRIPT, ['report', 'calc', 'P05', file, ...ids]);
      assert.equal(res.status, 0, `report setup failed: ${res.stdout}${res.stderr}`);
    },
    cleanup() {
      repo.cleanup();
      rmSync(tmp, { recursive: true, force: true });
    },
  };
}

function withFixture(options, body) {
  const fx = fixture(options);
  try {
    body(fx);
  } finally {
    fx.cleanup();
  }
}

function assertOutput(res, expected) {
  assert.deepEqual(res.lines, expected, res.stderr);
  assert.equal(res.status, 0, res.stderr);
}

// The header lines of a `propose` output: the `Product Map` line and its sub-bullets.
const headerOf = (res) => res.lines.filter((l) => l.startsWith('- **Product Map:**') || l.startsWith('  - No owner: '));
const entriesOf = (res) => res.lines.filter((l) => l.startsWith('Entry: ')).sort();
const mapProblems = (res) => res.lines.filter((l) => l.startsWith('Product Map:'));

function assertStopped(res) {
  assert.equal(res.lines.length, 1, `${res.stdout}${res.stderr}`);
  assert.ok(res.lines[0].startsWith(STOPPED), res.stdout);
  assert.equal(res.status, 3);
}

// A repository with no map: completed Cards of both Products created the sources, and P05 S02 edits `tools/old.mjs`.
const DRAFT = {
  sources: ['src/total.mjs', 'src/tax/rate.mjs', 'src/ledger/run.mjs', 'src/ledger/list.mjs', 'tools/old.mjs'],
  done: [{ id: 'S01', files: 'create `src/total.mjs`; create `src/tax/rate.mjs`' }],
  ledgerDone: [{ id: 'S01', files: 'create `src/ledger/run.mjs`; create `src/ledger/list.mjs`' }],
  cards: [{ id: 'S02', files: 'edit `tools/old.mjs`' }],
};
const DRAFT_HEADER = ['- **Product Map:** created', '  - No owner: tools/old.mjs - S02'];
const DRAFT_ENTRIES = ['Entry: calc src/tax/rate.mjs', 'Entry: calc src/total.mjs', 'Entry: ledger src/ledger/'];

// `tools/old.mjs` is tracked, but only a planned Card names it, so the draft gives it no entry.
const withDraft = (body) => withFixture(DRAFT, body);

// A map that owns the two sources, and P05 S03 that creates a file with no entry.
const MAPPED = {
  sources: ['src/total.mjs', 'src/ledger/run.mjs'],
  map: { calc: ['src/total.mjs'], ledger: ['src/ledger/run.mjs'] },
  cards: [{ id: 'S03', files: 'create `src/tax.mjs`' }],
};

test('[R212-10] a repository with one Product uses no Product Map', () => {
  const single = { single: true, sources: ['src/total.mjs'], cards: [{ id: 'S03', files: 'create `src/tax.mjs`' }] };
  withFixture(single, (fx) => {
    assertOutput(fx.propose(), ['Product Map: not used (1 Product)']);
    assert.equal(fx.hasMap(), false);
    fx.saveCheck(['S03']);
    const without = fx.ready();
    assert.deepEqual(mapProblems(without), []);
    assert.equal(without.status, 0, without.stdout);
    fx.header(['- **Product Map:** none']);
    const held = fx.ready();
    assert.equal(mapProblems(held).length, 1, held.stdout);
    assert.equal(held.status, 1);
  });
});

test('[R212-11] propose drafts a first map and apply writes exactly its entries', () => {
  withDraft((fx) => {
    const res = fx.propose();
    assert.equal(res.status, 0, `${res.stdout}${res.stderr}`);
    assert.deepEqual(headerOf(res), DRAFT_HEADER);
    assert.deepEqual(entriesOf(res), DRAFT_ENTRIES);
    assert.equal(fx.hasMap(), false);
    fx.header(DRAFT_HEADER);
    const applied = fx.apply();
    assert.equal(applied.status, 0, `${applied.stdout}${applied.stderr}`);
    assert.deepEqual(fx.products(), { calc: ['src/tax/rate.mjs', 'src/total.mjs'], ledger: ['src/ledger/'] });
  });
});

test('[R212-12] propose lists a file with no owner and takes an added entry', () => {
  withFixture(MAPPED, (fx) => {
    assertOutput(fx.propose(), ['- **Product Map:** none', '  - No owner: src/tax.mjs - S03']);
    assertOutput(fx.propose('add', 'calc', 'src/tax.mjs'), ['- **Product Map:** add calc src/tax.mjs']);
  });
});

test('[R212-13] propose removes an entry whose path is gone, unless a Card still creates it', () => {
  const cards = [
    { id: 'S03', files: 'create `src/new.mjs`' },
    { id: 'S04', files: 'edit `src/total.mjs`' },
  ];
  const options = {
    sources: ['src/total.mjs'],
    map: { calc: ['src/new.mjs', 'src/total.mjs'], ledger: ['src/gone.mjs'] },
    cards,
  };
  withFixture(options, (fx) => {
    assertOutput(fx.propose(), ['- **Product Map:** remove ledger src/gone.mjs']);
    assertOutput(fx.propose('keep', 'ledger', 'src/gone.mjs'), ['- **Product Map:** none']);
    fx.calcPlan([{ ...cards[0], status: 'completed' }, cards[1]]);
    assertOutput(fx.propose(), ['- **Product Map:** remove calc src/new.mjs; remove ledger src/gone.mjs']);
  });
  const folded = {
    ignoreCase: true,
    map: { calc: ['src/new.mjs'], ledger: [] },
    cards: [{ id: 'S03', files: 'create `src/New.mjs`' }],
  };
  withFixture(folded, (fx) => {
    assertOutput(fx.propose(), ['- **Product Map:** none']);
    assertStopped(fx.propose('add', 'calc', 'SRC/New.mjs'));
  });
});

test('[R212-14] apply stops and writes nothing without a matching proposal', () => {
  withFixture(MAPPED, (fx) => {
    const before = fx.mapText();
    fx.header(['- **Product Map:** add calc src/tax.mjs']);
    assertStopped(fx.apply());
    assert.equal(fx.mapText(), before);
  });
  withFixture(MAPPED, (fx) => {
    const before = fx.mapText();
    assert.equal(fx.propose('add', 'calc', 'src/tax.mjs').status, 0);
    fx.header(['- **Product Map:** none', '  - No owner: src/tax.mjs - S03']);
    assertStopped(fx.apply());
    assert.equal(fx.mapText(), before);
  });
  withFixture(MAPPED, (fx) => {
    assert.equal(fx.propose('add', 'calc', 'src/tax.mjs').status, 0);
    fx.header(['- **Product Map:** add calc src/tax.mjs']);
    fx.writeMap({ calc: ['src/total.mjs'], ledger: ['src/ledger/'] });
    const changed = fx.mapText();
    assertStopped(fx.apply());
    assert.equal(fx.mapText(), changed);
  });
});

test('[R212-15] a rejected entry is not written after propose runs again', () => {
  const options = { ...MAPPED, cards: [{ id: 'S03', files: 'create `src/tax.mjs`; create `src/fee.mjs`' }] };
  withFixture(options, (fx) => {
    const first = fx.propose('add', 'calc', 'src/tax.mjs', 'add', 'calc', 'src/fee.mjs');
    assertOutput(first, ['- **Product Map:** add calc src/fee.mjs; add calc src/tax.mjs']);
    fx.header(first.lines);
    const second = fx.propose('add', 'calc', 'src/tax.mjs');
    assertOutput(second, ['- **Product Map:** add calc src/tax.mjs', '  - No owner: src/fee.mjs - S03']);
    fx.header(second.lines);
    const applied = fx.apply();
    assert.equal(applied.status, 0, `${applied.stdout}${applied.stderr}`);
    assert.deepEqual(fx.products(), { calc: ['src/tax.mjs', 'src/total.mjs'], ledger: ['src/ledger/run.mjs'] });
  });
  withDraft((fx) => {
    assert.deepEqual(entriesOf(fx.propose()), DRAFT_ENTRIES);
    const res = fx.propose('remove', 'ledger', 'src/ledger/');
    assert.equal(res.status, 0, `${res.stdout}${res.stderr}`);
    assert.deepEqual(headerOf(res), DRAFT_HEADER);
    assert.deepEqual(entriesOf(res), ['Entry: calc src/tax/rate.mjs', 'Entry: calc src/total.mjs']);
    fx.header(headerOf(res));
    const applied = fx.apply();
    assert.equal(applied.status, 0, `${applied.stdout}${applied.stderr}`);
    assert.deepEqual(fx.products().calc, ['src/tax/rate.mjs', 'src/total.mjs']);
    assert.deepEqual(fx.products().ledger ?? [], []);
  });
});

test('[R212-16] propose repairs a map that is not valid as a created map', () => {
  const options = {
    sources: ['src/total.mjs'],
    map: { calc: ['src/', '../other/'] },
    cards: [{ id: 'S03', files: 'create `src/tax.mjs`' }],
  };
  withFixture(options, (fx) => {
    const before = fx.mapText();
    const res = fx.propose();
    assert.equal(res.status, 0, `${res.stdout}${res.stderr}`);
    assert.ok(res.lines[0]?.startsWith(NOT_VALID), res.stdout);
    assert.deepEqual(headerOf(res), ['- **Product Map:** created']);
    assert.deepEqual(entriesOf(res), ['Entry: calc src/']);
    assert.equal(fx.mapText(), before);
    fx.header(headerOf(res));
    const applied = fx.apply();
    assert.equal(applied.status, 0, `${applied.stdout}${applied.stderr}`);
    const owned = fx.owner('src/total.mjs');
    assert.equal(owned.status, 0, `${owned.stdout}${owned.stderr}`);
  });
});

test('[R212-17] card-review ready fails until the header shows the proposal', () => {
  const assertHeld = (fx) => {
    const res = fx.ready();
    assert.ok(mapProblems(res).length > 0, res.stdout);
    assert.equal(res.status, 1);
  };
  const shown = ['- **Product Map:** none', '  - No owner: src/tax.mjs - S03'];
  withFixture(MAPPED, (fx) => {
    fx.saveCheck(['S03']);
    fx.header(shown);
    assertHeld(fx);
    const res = fx.propose();
    assertOutput(res, shown);
    fx.header([]);
    assertHeld(fx);
    fx.header([shown[0]]);
    assertHeld(fx);
    fx.header(res.lines);
    assertOutput(fx.ready(), ['Checkpoint ready: S03']);
  });
  const setup = { ...MAPPED, cards: [{ id: 'S01', kind: 'setup', files: 'create `src/tax.mjs`' }] };
  withFixture(setup, (fx) => {
    fx.saveCheck(['S01']);
    assertOutput(fx.ready('--setup'), ['Checkpoint ready: S01']);
  });
});

test('[R212-18] apply of a proposal with no change leaves the map as it is', () => {
  const options = {
    sources: ['src/total.mjs', 'lib/run.mjs'],
    map: { ledger: ['lib/'], calc: ['src/'] },
    cards: [{ id: 'S03', files: 'create `src/tax.mjs`' }],
  };
  withFixture(options, (fx) => {
    const before = fx.mapText();
    const res = fx.propose();
    assertOutput(res, ['- **Product Map:** none']);
    fx.header(res.lines);
    assertOutput(fx.apply(), ['Product Map: none']);
    assert.equal(fx.mapText(), before);
  });
});

// The lines of the section that `heading` opens, up to the next heading of the same or a higher level.
function section(all, heading) {
  const level = heading.indexOf(' ');
  const next = new RegExp(`^#{1,${level}} `);
  const start = all.indexOf(heading);
  if (start === -1) return [];
  const end = all.findIndex((line, i) => i > start && next.test(line));
  return all.slice(start, end === -1 ? all.length : end);
}

test('[R212-19] work-planner and PHASE-FORMAT name the Product Map step and header line', () => {
  const skill = lines('core/skills/work-planner/SKILL.md');
  assert.equal(skill.filter((line) => line === '## Product Map').length, 1);
  const own = section(skill, '## Product Map').join('\n');
  assert.ok(own.includes('product-map.mjs propose'), 'the section names propose');
  assert.ok(own.includes('product-map.mjs apply'), 'the section names apply');
  const review = skill.find((line) => line.startsWith('### Phase Review'));
  const steps = section(skill, review).join('\n');
  assert.ok(steps.includes('## Product Map'), 'Phase Review names the section');
  assert.ok(steps.includes('product-map.mjs apply'), 'Phase Review names apply');

  const header = section(lines('core/skills/work-planner/references/PHASE-FORMAT.md'), '## Phase Header');
  const at = header.findIndex((line) => line.startsWith('- **Product Map:**'));
  assert.notEqual(at, -1, 'the Phase Header holds the Product Map line');
  const end = header.findIndex((line, i) => i > at && !line.startsWith('  '));
  assert.ok(
    header
      .slice(at, end === -1 ? header.length : end)
      .join('\n')
      .includes('No owner:'),
  );
});

test('[Q-records-cost-no-context] skills and agents name the program and never the map file', () => {
  const texts = [
    ...files('core/skills').filter((rel) => rel.endsWith('/SKILL.md') || /\/references\/[^/]+\.md$/.test(rel)),
    ...files('core/agents').filter((rel) => rel.endsWith('.agent.md')),
  ];
  assert.deepEqual(
    texts.filter((rel) => read(rel).includes('product-map.json')),
    [],
  );
  assert.ok(
    texts.some((rel) => read(rel).includes('product-map.mjs')),
    'no skill or agent names product-map.mjs',
  );
});
