import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = join(repoRoot, 'core/skills/work-planner/scripts/card-review.mjs');
const AGENT_INSTRUCTIONS = ['AGENTS', 'md'].join('.');
const PHASE_FILE = '.workflow/plans/calc/phase-04.md';

const NONE = '- **Old lint errors:** none';
const header = (text) => `- **Old lint errors:** ${text}`;

// The synthetic lint script: it covers existing .mjs files and reports each line that holds `acme-error` as an
// error with the rule and message written on that line. It records each call in `logPath`, outside the repository.
function lintScript(logPath) {
  return `import { appendFileSync, existsSync, readFileSync } from 'node:fs';

const argv = process.argv.slice(2);
appendFileSync(${JSON.stringify(logPath)}, JSON.stringify({ argv }) + '\\n');

const files = [];
const errors = [];
for (const file of argv.slice(argv.indexOf('--') + 1)) {
  if (!file.endsWith('.mjs') || !existsSync(file)) continue;
  files.push(file);
  readFileSync(file, 'utf8').split('\\n').forEach((line, index) => {
    const at = line.indexOf('acme-error ');
    if (at === -1) return;
    const { rule, message } = JSON.parse(line.slice(at + 'acme-error '.length));
    errors.push({ file, line: index + 1, rule, message });
  });
}
console.log(JSON.stringify({ files, errors, unformatted: [], exceptions: [], settings: [], cause: null }));
process.exitCode = errors.length > 0 ? 2 : 0;
`;
}

// A module of 14 lines; `errors` maps a line number to the rule of the error on that line.
function source(name, errors = {}) {
  const lines = Array.from({ length: 14 }, (_, index) => {
    const rule = errors[index + 1];
    const code = `export const ${name}${index + 1} = 1;`;
    return rule ? `${code} // acme-error ${JSON.stringify({ rule, message: `${rule} found` })}` : code;
  });
  return `${lines.join('\n')}\n`;
}

const fixText = (path, line, rule) => `${path}:${line} ${rule} - ${rule} found`;

function cardText(card) {
  const fixes = card.fixes ?? [];
  const kind = card.kind ?? 'build';
  return [
    `## ${card.id} - Card ${card.id}`,
    '',
    `- **Kind:** ${kind}`,
    `- **Goal:** ${card.goal ?? `the totals of Card ${card.id}.`}`,
    `- **Depends on:** ${card.depends ?? 'none'}`,
    '- **Tier:** junior - one small module',
    ...(kind === 'build'
      ? ['- **Scenarios:**', `  - R1-${card.id.slice(1)}: Given the module, when it is imported, then it loads.`]
      : []),
    ...(card.restores ? [`- **Restores:** ${card.restores}`] : []),
    ...(card.suites ? [`- **Suites:** ${card.suites}`] : []),
    ...(kind === 'build' ? [`- **Acceptance tests:** \`tests/acceptance/${card.id}.test.mjs\``] : []),
    `- **Files:** ${card.files}`,
    ...(fixes.length > 0 ? ['- **Old lint fixes:**', ...fixes.map((fix) => `  - ${fix}`)] : []),
    '- **Patterns:** `src/pattern.mjs:1 - export form`',
    '- **Decisions:** the modules export named constants only.',
    '- **Do not:** add dependencies',
    '- **Done when:** `node --test` exits 0',
    '- **Stop and report if:** a file outside Files must change',
  ].join('\n');
}

function phaseText({ oldLine, checked, cards }) {
  const head = [
    '# P04 - Totals',
    '',
    '- **Outcome:** a user can read a total',
    '- **Covers:** R1',
    '- **Invariants:** ES modules, zero dependencies.',
    '- **Harness:**',
    '  - run: `node --test`',
    '- **Not expressible:** none',
    '- **Planning sweeps:**',
    '  - Locked tests: none',
    '  - Sibling rules: not applicable - no Card adds a rule',
    '  - Path case: none',
    ...(oldLine === null ? [] : [oldLine]),
    '- **Modules:**',
    '  - Made private: none',
    '  - Split: none',
    '  - Wide, not split: none',
    `- **Card Check:** ${checked.length} Cards checked (${checked.join(', ')}); 0 faults fixed (none); 0 unresolved`,
    '- **Gate:**',
    '  - suite: `node --test`',
  ];
  return `${head.join('\n')}\n\n${cards.map(cardText).join('\n\n')}\n`;
}

const S01 = { id: 'S01', kind: 'setup', files: 'edit `src/setup.mjs`' };
const S02 = { id: 'S02', files: 'edit `src/total.mjs`; create `src/round.mjs`' };
const S03 = { id: 'S03', depends: 'S02', files: 'edit `src/total.mjs`; edit `src/api.mjs`; delete `src/old.mjs`' };
const CLEANUP = {
  id: 'S04',
  kind: 'fix',
  restores: 'cleanup - old lint errors in src/total.mjs',
  suites: 'none',
  files: 'edit `src/total.mjs`',
};

// The copy layout: no WORKFLOW_HOME.
function environment() {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  for (const key of Object.keys(env)) {
    if (key.toUpperCase() === 'WORKFLOW_HOME') delete env[key];
  }
  return env;
}

// Commits the base with the given sources and Cards and saves a check of every planned Card. `write` then changes
// only what that check does not cover: the header line, `Old lint fixes`, and `Depends on`.
function withRepo({ total = source('total'), api = source('api'), cards = [S02, S03], config = true }, fn) {
  const repo = tempRepo();
  const outside = mkdtempSync(join(tmpdir(), 'wfcore-p47s03-'));
  const logPath = join(outside, 'calls.jsonl');
  const planned = cards.map((card) => card.id);
  const run = (...args) => {
    const res = spawnSync(process.execPath, [SCRIPT, ...args], { cwd: repo.dir, env: environment(), encoding: 'utf8' });
    return {
      status: res.status,
      lines: (res.stdout ?? '').split(/\r?\n/).filter((line) => line !== ''),
      note: `${args.join(' ')}\nstdout: ${res.stdout}\nstderr: ${res.stderr}`,
    };
  };
  const write = ({ oldLine = null, fixes = {}, depends = {} } = {}) => {
    const changed = cards.map((card) => ({
      ...card,
      fixes: fixes[card.id] ?? [],
      depends: depends[card.id] ?? card.depends,
    }));
    repo.write(PHASE_FILE, phaseText({ oldLine, checked: planned, cards: [S01, ...changed] }));
  };
  try {
    repo.write(AGENT_INSTRUCTIONS, '# Demo\n\nStack: acme-stack\n');
    if (config) repo.write('lint.workflow.json', '{"addon": "acme-lint"}\n');
    repo.write(
      '.github/skills/acme-lint/SKILL.md',
      '---\nname: acme-lint\ndescription: Synthetic lint add-on.\n---\n\n# acme-lint\n\n- **Lint stack:** acme-stack\n',
    );
    repo.write('.github/skills/acme-lint/scripts/lint-check.mjs', lintScript(logPath));
    const rows = ['| S01 | Card S01 | completed |', ...planned.map((id) => `| ${id} | Card ${id} | planned |`)];
    repo.write(
      '.workflow/plans/calc/plan.md',
      `# Plan: calc\n\n- Oracle: \`tests/acceptance\`\n\n## P04 slices\n\n| # | Slice | Status |\n|---|---|---|\n${rows.join('\n')}\n`,
    );
    repo.write('.workflow/specs/calc-spec.md', '# calc spec\n');
    repo.write('src/pattern.mjs', 'export const pattern = 1;\n');
    repo.write('src/setup.mjs', source('setup'));
    repo.write('src/total.mjs', total);
    repo.write('src/api.mjs', api);
    repo.write('src/old.mjs', source('old'));
    // A production user of every module that a Card edits, so no public name is left without one.
    repo.write(
      'src/uses.mjs',
      "import * as m1 from './setup.mjs';\nimport * as m2 from './total.mjs';\nimport * as m3 from './api.mjs';\n",
    );
    write();
    repo.commit('fixture');

    const report = join(outside, 'report.txt');
    writeFileSync(report, `Checked: ${planned.join(', ')}\nFaults: none\n`);
    const saved = run('report', 'calc', 'P04', report, ...planned);
    assert.equal(saved.status, 0, `report setup failed: ${saved.note}`);

    fn({
      write,
      ready: () => run('ready', 'calc', 'P04'),
      calls() {
        if (!existsSync(logPath)) return [];
        return readFileSync(logPath, 'utf8')
          .split('\n')
          .filter(Boolean)
          .map((line) => JSON.parse(line).argv);
      },
    });
  } finally {
    repo.cleanup();
    rmSync(outside, { recursive: true, force: true });
  }
}

function assertReady(res, ids = 'S02, S03') {
  assert.deepEqual(res.lines, [`Checkpoint ready: ${ids}`], res.note);
  assert.equal(res.status, 0, res.note);
}

function assertProblems(res, problems) {
  assert.deepEqual(res.lines, problems, res.note);
  assert.equal(res.status, 1, res.note);
}

const headerProblem = (line) => `Old lint errors: header line must be "${line}"`;

test('[R195-11] ready refuses an old lint error that no Card names', () => {
  withRepo({ total: source('total', { 12: 'no-unused-vars' }) }, (fx) => {
    fx.write({
      oldLine: header('1 in 1 files; in Cards: S02 (1); cleanup Cards: none'),
      fixes: { S02: [fixText('src/total.mjs', 12, 'no-unused-vars')] },
    });
    assertReady(fx.ready());

    // The header agrees with the Cards, so the unnamed error is the only fault.
    fx.write({ oldLine: header('1 in 1 files; in Cards: none; cleanup Cards: none') });
    assertProblems(fx.ready(), ["Old lint errors: src/total.mjs:12 no-unused-vars is in no Card's Old lint fixes"]);
    assert.deepEqual(
      fx.calls().filter((argv) => argv[0] !== 'check'),
      [],
    );
  });
});

test('[R195-12] ready refuses a Card that does not wait for the cleanup Card of its file', () => {
  const total = source('total', { 3: 'complexity', 8: 'no-shadow' });
  withRepo({ total, cards: [S02, S03, CLEANUP] }, (fx) => {
    const oldLine = header('2 in 1 files; in Cards: none; cleanup Cards: S04 (src/total.mjs, 2)');
    const fixes = { S04: [fixText('src/total.mjs', 3, 'complexity'), fixText('src/total.mjs', 8, 'no-shadow')] };

    // S02 depends on S04 directly, S03 only through S02.
    fx.write({ oldLine, fixes, depends: { S02: 'S04', S03: 'S02' } });
    assertReady(fx.ready(), 'S02, S03, S04');

    fx.write({ oldLine, fixes, depends: { S02: 'none', S03: 'S02, S04' } });
    assertProblems(fx.ready(), ['Old lint errors: S02 edits src/total.mjs and must depend on S04']);
  });
});

test('[R195-13] ready refuses a named error that is not reported or not edited', () => {
  withRepo({}, (fx) => {
    fx.write({ oldLine: NONE, fixes: { S03: [fixText('src/api.mjs', 2, 'no-shadow')] } });
    assertProblems(fx.ready(), [
      'Old lint errors: S03 names src/api.mjs:2 no-shadow, which the lint check does not report',
    ]);
  });
  withRepo({ api: source('api', { 5: 'no-shadow' }) }, (fx) => {
    fx.write({
      oldLine: header('1 in 1 files; in Cards: S02 (1); cleanup Cards: none'),
      fixes: { S02: [fixText('src/api.mjs', 5, 'no-shadow')] },
    });
    assertProblems(fx.ready(), ['Old lint errors: S02 names src/api.mjs:5 no-shadow but does not edit src/api.mjs']);
  });
});

test('[R195-14] ready requires the none header line when there is no old lint error', () => {
  withRepo({}, (fx) => {
    fx.write({ oldLine: NONE });
    assertReady(fx.ready());

    for (const oldLine of [null, header('1 in 1 files; in Cards: S02 (1); cleanup Cards: none')]) {
      fx.write({ oldLine });
      assertProblems(fx.ready(), [headerProblem(NONE)]);
    }
  });
});

test('[R199-07] without a Lint Config ready needs no header line and starts no lint script', () => {
  withRepo({ total: source('total', { 12: 'no-unused-vars' }), config: false }, (fx) => {
    fx.write();
    assertReady(fx.ready());
    assert.deepEqual(fx.calls(), []);
  });
});
