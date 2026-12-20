// Acceptance tests for P39 S02: card-review.mjs due names the Cards that need a check.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const SCRIPT = '.github/skills/work-planner/scripts/card-review.mjs';
const PHASE = '.workflow/plans/calc/phase-02.md';
const SPEC = '.workflow/specs/calc-spec.md';

const SPEC_LINES = {
  12: 'Names are trimmed.',
  30: 'An empty cart totals 0.',
  88: 'An empty cart is rejected as empty-cart.',
};

function specText(extra = {}) {
  const out = [];
  for (let n = 1; n <= 100; n += 1) out.push(extra[n] ?? SPEC_LINES[n] ?? `Filler rule number ${n} stays open.`);
  return `${out.join('\n')}\n`;
}

function cardText(id, c) {
  return [
    `## ${id} - Card ${id}`,
    '',
    `- **Kind:** ${c.kind}`,
    `- **Goal:** Goal of ${id}.`,
    '- **Depends on:** none',
    `- **Tier:** ${c.tier}`,
    '- **Scenarios:**',
    `  - R1-${id.slice(1)}: Given a, when b, then c.`,
    `- **Acceptance tests:** ${c.tests}`,
    `- **Files:** edit \`src/${id.toLowerCase()}.mjs\``,
    `- **Patterns:** \`src/pat-${id.toLowerCase()}.mjs:1 - note\``,
    '- **Decisions:**',
    `  - ${c.decisions}`,
    '- **Do not:** add dependencies',
    '- **Done when:** written at Phase Review',
    '- **Stop and report if:** a file outside Files must change',
    '',
  ].join('\n');
}

// rows: [[id, status, kind]]; the fixture is spec-valid and committed.
function fixture(rows, { subs = [], noTable = false, missingCard = null } = {}) {
  const repo = tempRepo();
  const reportDir = mkdtempSync(join(tmpdir(), 'p39s02-'));
  const cards = {};
  for (const [id, , kind] of rows) {
    cards[id] = { kind: kind ?? 'build', tier: 'junior - pinned', tests: `tests/${id.toLowerCase()}.test.mjs`, decisions: `Decision of ${id}.` };
  }
  const fx = {
    repo,
    cards,
    subs,
    specExtra: {},
    pat: {},
    src: {},
    cleanup() {
      repo.cleanup();
      rmSync(reportDir, { recursive: true, force: true });
    },
    write() {
      const planned = rows.filter((r) => r[1] === 'planned').map((r) => r[0]);
      const table = rows.map(([id, status]) => `| ${id} | Card ${id} | ${status} |`).join('\n');
      const heading = noTable ? 'P01' : 'P02';
      repo.write(
        '.workflow/plans/calc/plan.md',
        `# calc plan\n\n## ${heading} slices\n\n| # | Slice | Status |\n|---|-------|--------|\n${table}\n`,
      );
      const checkLine = `- **Card Check:** ${planned.length} Cards checked (${planned.join(', ')}); 0 faults fixed (none); ${fx.subs.length} unresolved`;
      const header = [
        '# P02 - Calc phase',
        '',
        '- **Outcome:** Calc works.',
        '- **Covers:** R1',
        '- **Invariants:**',
        '  - ES modules.',
        '- **Harness:**',
        '  - run: `node --test`',
        '- **Not expressible:**',
        '  - none',
        '- **Planning sweeps:**',
        '  - Locked tests: none',
        '  - Sibling rules: none',
        '  - Path case: none',
        checkLine,
        ...fx.subs.map((s) => `  - ${s}`),
        '- **Gate:**',
        '  - suite: `node --test`',
        '',
      ].join('\n');
      const body = rows.filter(([id]) => id !== missingCard).map(([id]) => cardText(id, cards[id])).join('\n');
      repo.write(PHASE, `${header}\n${body}`);
      repo.write(SPEC, specText(fx.specExtra));
      for (const [id] of rows) {
        repo.write(`src/${id.toLowerCase()}.mjs`, fx.src[id] ?? `export const v = '${id}';\n`);
        repo.write(`src/pat-${id.toLowerCase()}.mjs`, fx.pat[id] ?? `export const p = '${id}';\n`);
      }
    },
    commit(msg) {
      fx.write();
      return repo.commit(msg);
    },
    report(text, ids) {
      const file = join(reportDir, 'report.txt');
      writeFileSync(file, text);
      return repo.run(SCRIPT, ['report', 'calc', 'P02', file, ...ids]);
    },
    due(...extra) {
      return repo.run(SCRIPT, ['due', 'calc', 'P02', ...extra]);
    },
    status() {
      return spawnSync('git', ['status', '--porcelain'], { cwd: repo.dir, encoding: 'utf8' }).stdout;
    },
  };
  return fx;
}

const threePlanned = [
  ['S01', 'planned'],
  ['S02', 'planned'],
  ['S03', 'planned'],
];

const CLEAR = 'Checked: S01, S02, S03\nFaults: none\n';

function allChecked(fx) {
  const res = fx.report(CLEAR, ['S01', 'S02', 'S03']);
  assert.equal(res.status, 0, `setup report: ${res.stdout}${res.stderr}`);
}

test('[R174-11] due names every planned Card with no saved check and skips a ready Card', () => {
  const fx = fixture([...threePlanned, ['S04', 'ready']]);
  try {
    fx.commit('docs(calc): fixture');
    const res = fx.due();
    assert.equal(res.stdout.split('\n').filter((l) => l.startsWith('Check due:')).join('\n'), 'Check due: S01, S02, S03', res.stdout + res.stderr);
    assert.equal(res.status, 0);
    assert.equal(fx.status(), '');
  } finally {
    fx.cleanup();
  }
});

test('[R174-12] a change to Tier or Acceptance tests makes no check due and a change to Decisions does', () => {
  const fx = fixture(threePlanned);
  try {
    fx.commit('docs(calc): fixture');
    allChecked(fx);
    let res = fx.due();
    assert.match(res.stdout, /^Check due: none$/m, res.stdout + res.stderr);
    fx.cards.S03.tier = 'senior - changed';
    fx.cards.S03.tests = 'tests/changed.test.mjs';
    fx.commit('docs(calc): change S03 tier and tests');
    res = fx.due();
    assert.match(res.stdout, /^Check due: none$/m, res.stdout + res.stderr);
    fx.cards.S02.decisions = 'A different decision of S02.';
    fx.commit('docs(calc): change S02 decisions');
    res = fx.due();
    assert.match(res.stdout, /^Check due: S02$/m, res.stdout + res.stderr);
    assert.equal(res.status, 0);
  } finally {
    fx.cleanup();
  }
});

test('[R174-13] a changed edited file makes its Card due and a changed Patterns-only file makes its Card due', () => {
  const fx = fixture(threePlanned);
  try {
    fx.commit('docs(calc): fixture');
    allChecked(fx);
    fx.src.S01 = "export const v = 'changed';\n";
    fx.commit('feat(calc): change S01 file');
    let res = fx.due();
    assert.match(res.stdout, /^Check due: S01$/m, res.stdout + res.stderr);
    delete fx.src.S01;
    fx.pat.S03 = "export const p = 'changed';\n";
    fx.commit('feat(calc): change S03 pattern file');
    res = fx.due();
    assert.match(res.stdout, /^Check due: S03$/m, res.stdout + res.stderr);
  } finally {
    fx.cleanup();
  }
});

test('[R174-14] a commit that changes the spec makes every planned Card due', () => {
  const fx = fixture(threePlanned);
  try {
    fx.commit('docs(calc): fixture');
    allChecked(fx);
    fx.specExtra[50] = 'Filler rule number 50 was reworded.';
    fx.commit('docs(calc): change spec');
    const res = fx.due();
    assert.match(res.stdout, /^Check due: S01, S02, S03$/m, res.stdout + res.stderr);
  } finally {
    fx.cleanup();
  }
});

test('[R174-15] due with --setup names only the planned setup Card', () => {
  const fx = fixture([['S01', 'planned', 'setup'], ['S02', 'planned'], ['S03', 'planned']]);
  try {
    fx.commit('docs(calc): fixture');
    const res = fx.due('--setup');
    assert.match(res.stdout, /^Check due: S01$/m, res.stdout + res.stderr);
    assert.equal(res.status, 0);
  } finally {
    fx.cleanup();
  }
});

test('[R174-16] an unusable report leaves its Card due', () => {
  const fx = fixture([['S01', 'planned'], ['S02', 'ready']]);
  try {
    fx.commit('docs(calc): fixture');
    const bad = fx.report('Faults: none\n', ['S01']);
    assert.equal(bad.status, 1, `setup report: ${bad.stdout}${bad.stderr}`);
    const res = fx.due();
    assert.match(res.stdout, /^Check due: S01$/m, res.stdout + res.stderr);
  } finally {
    fx.cleanup();
  }
});

test('[R174-17] a missing slices table and a planned row with no Card stop with exit 3', () => {
  const noTable = fixture(threePlanned, { noTable: true });
  const noCard = fixture(threePlanned, { missingCard: 'S03' });
  try {
    noTable.commit('docs(calc): fixture');
    let res = noTable.due();
    assert.equal(res.stdout.trim(), 'card-review: no P02 slices in .workflow/plans/calc/plan.md', res.stdout + res.stderr);
    assert.equal(res.status, 3);
    noCard.commit('docs(calc): fixture');
    res = noCard.due();
    assert.equal(res.stdout.trim(), 'card-review: no Card S03 in .workflow/plans/calc/phase-02.md', res.stdout + res.stderr);
    assert.equal(res.status, 3);
  } finally {
    noTable.cleanup();
    noCard.cleanup();
  }
});

test('[R175-02] an unresolved contradiction is repeated, held with an unchanged spec, and due again after a spec commit', () => {
  const sub = 'S02: contradiction - .workflow/specs/calc-spec.md:30 "An empty cart totals 0." vs .workflow/specs/calc-spec.md:88 "An empty cart is rejected as empty-cart."';
  const fx = fixture(threePlanned, { subs: [sub] });
  try {
    fx.commit('docs(calc): fixture');
    const report = `Checked: S01, S02, S03\nContradiction: S02 - spec: line 30 "An empty cart totals 0." - spec: line 88 "An empty cart is rejected as empty-cart." - an empty cart cannot do both\n`;
    const set = fx.report(report, ['S01', 'S02', 'S03']);
    assert.equal(set.status, 0, `setup report: ${set.stdout}${set.stderr}`);
    let res = fx.due();
    assert.match(res.stdout, /^Check due: none$/m, res.stdout + res.stderr);
    assert.ok(res.stdout.split('\n').includes(`Unresolved: ${sub}`), res.stdout);
    fx.specExtra[50] = 'Filler rule number 50 was reworded.';
    fx.commit('docs(calc): change spec');
    res = fx.due();
    assert.match(res.stdout, /^Check due: .*S02/m, res.stdout + res.stderr);
  } finally {
    fx.cleanup();
  }
});

test('[R176-02] a disputed item is followed directly by the saved Fault line of its Card', () => {
  const sub = 'S04: disputed - spec: R4 line 12 "Names are trimmed." - the Card trims names';
  const fx = fixture([...threePlanned, ['S04', 'planned']], { subs: [sub] });
  try {
    fx.cards.S04.decisions = 'Trim every name before it is saved.';
    fx.commit('docs(calc): fixture');
    const fault = 'Fault: S04 Decisions - card: "Trim every name" - spec: R4 line 12 "Names are trimmed." - the Card trims names wrongly';
    const set = fx.report(`Checked: S01, S02, S03, S04\n${fault}\n`, ['S01', 'S02', 'S03', 'S04']);
    assert.equal(set.status, 0, `setup report: ${set.stdout}${set.stderr}`);
    const res = fx.due();
    const out = res.stdout.split('\n');
    const at = out.indexOf(`Unresolved: ${sub}`);
    assert.notEqual(at, -1, res.stdout + res.stderr);
    assert.equal(out[at + 1], fault, res.stdout);
  } finally {
    fx.cleanup();
  }
});
