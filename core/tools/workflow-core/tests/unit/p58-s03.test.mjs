// Locked unit suite for the Waiver cases of P33 S02 to S04 that prove only logic, over an in-memory repository.
import assert from 'node:assert/strict';
import test from 'node:test';
import { memoryStep } from '../support/mutation-memory.mjs';

const stepCore = await import('../../../../skills/pull-work/scripts/mutation-step-core.mjs').catch(() => ({}));
const resultCore = await import('../../../../skills/pull-work/scripts/mutation-result-core.mjs').catch(() => ({}));

const AGENT_INSTRUCTIONS = ['AGENTS', 'md'].join('.');
const PHASE_FILE = '.workflow/plans/demo/phase-01.md';
const PLAN_FILE = '.workflow/plans/demo/plan.md';
const WAIVER_FILE = '.workflow/mutation-waivers.json';

function stdoutLines(stdout) {
  const trimmed = stdout.replace(/\r?\n$/, '');
  return trimmed === '' ? [] : trimmed.split(/\r?\n/);
}

function cmp(a, b) {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}

function waiverText(waivers) {
  const sorted = [...waivers].sort(
    (a, b) => cmp(a.file, b.file) || cmp(a.mutator, b.mutator) || cmp(a.source, b.source) || cmp(a.diff, b.diff),
  );
  return `${JSON.stringify({ waivers: sorted }, null, 2)}\n`;
}

const planText = (baseSha, emptyBase) =>
  [
    '# Demo plan',
    '',
    '- Spec: [demo-spec.md](../../specs/demo-spec.md)',
    '- Lane: standard',
    '- Next: gate P01',
    `- Tests locked: \`${baseSha}\``,
    '- Oracle: `tests/acceptance`',
    `- Phase base: \`${emptyBase}\``,
    `- Reconciled: \`${baseSha}\``,
    '',
    '## P01 slices',
    '',
    '| Slice | Goal | Status |',
    '| --- | --- | --- |',
    '| S01 | Build a | completed |',
    '| S02 | Test a | completed |',
    '',
  ].join('\n');

const phaseText = (baseSha) =>
  [
    '# P01 - Demo phase',
    '',
    '- **Outcome:** Demo works',
    '- **Covers:** R1',
    '- **Invariants:** none',
    '- **Harness:**',
    '  - run: `node --test "tests/acceptance/*.test.mjs"`',
    '  - tag: `[R1-01]`',
    '  - count: `# pass N`',
    '  - assert: `^\\s*assert|\\btest\\(`',
    '- **Gate:**',
    '  - suite: `node --test "test/unit/*.test.mjs"`',
    '  - traceability: `node trace.mjs R1`',
    `  - lock: \`git diff --exit-code ${baseSha} -- tests/acceptance\``,
    '  - mutation: fake-mut (fake-stack)',
    '',
    ...[1, 2].flatMap((n) => [
      `## S0${n} - Slice ${n}`,
      '',
      '- **Kind:** build',
      `- **Goal:** Slice ${n}`,
      '- **Depends on:** none',
      '- **Tier:** junior',
      '- **Review:** none',
      '- **Scenarios:** none',
      '- **Acceptance tests:** none',
      '- **Files:** create `src/a.mjs`',
      '- **Patterns:** none',
      '- **Decisions:** none',
      '- **Do not:** edit outside Files',
      '- **Done when:** `node --test "test/unit/*.test.mjs"` exits 0',
      '- **Stop and report if:** blocked',
      '',
    ]),
  ].join('\n');

// The demo repository: `files` committed as the base, then the Plan, the phase file, the Mutation Config, and the
// Waiver File text `waivers` committed on top. The gate diffs from an empty tree, so every file holds only new lines.
function demoStep({ files, config = '{"addon": "fake-mut"}\n', waivers = null }) {
  const step = memoryStep();
  step.write('.gitignore', 'reports/\n');
  step.write(AGENT_INSTRUCTIONS, '# Demo\nStack: fake-stack\n');
  for (const [path, text] of Object.entries(files)) step.write(path, text);
  const baseSha = step.commit();
  step.write(PLAN_FILE, planText(baseSha, 'base0'));
  step.write(PHASE_FILE, phaseText(baseSha));
  step.write('mutation.workflow.json', config);
  if (waivers !== null) step.write(WAIVER_FILE, waivers);
  step.commit();
  return step;
}

const run = (step, ...args) => stepCore.mutationStep(args, step.port);
const output = (res) => `${res.stdout}${res.stderr}`;

// Moved from acceptance/p33-s02.test.mjs.
{
  const MALFORMED = 'Mutation stopped: Waiver File is malformed - ';

  function waiver(file, mutator, source, diff, occurrences = [1], extra = {}) {
    return {
      file,
      mutator,
      source,
      diff,
      occurrences,
      reason: 'same result',
      approvedBy: 'mutation-reviewer',
      ...extra,
    };
  }

  // Fixture lines of src/paths.mjs. Every line is non-empty.
  const REPL = "  return s.replace(/\\\\/g, '/');";
  const UPPER = '  return s.toUpperCase();';

  function setup({ files = {}, waivers } = {}) {
    const text = typeof waivers === 'string' || waivers === undefined ? waivers : waiverText(waivers);
    return demoStep({
      files: {
        'src/a.mjs': 'export function a(n) {\n  return n > 0 ? n + 1 : 0;\n}\n',
        'src/b.mjs': 'export function b(n) {\n  return n;\n}\n',
        'src/paths.mjs': ['export function norm(s) {', REPL, '}', 'export function up(s) {', UPPER, '}', ''].join('\n'),
        ...files,
        'test/unit/a.test.mjs':
          'import assert from "node:assert/strict";\nimport { test } from "node:test";\ntest("a", () => assert.equal(1, 1));\n',
      },
      waivers: text ?? null,
    });
  }

  function surv(file, line, mutator, diff, status = 'survived') {
    return { id: `${file}:${line}:1:${mutator}`, file, line, mutator, status, diff };
  }

  function result(survivors, killed = 0, files = null) {
    const list = files ?? [...new Set(survivors.map((s) => s.file))].sort();
    return {
      files: list,
      unitSuites: ['test/unit/**/*.test.mjs'],
      counts: {
        killed,
        survived: survivors.filter((s) => s.status === 'survived').length,
        noCoverage: survivors.filter((s) => s.status === 'no-coverage').length,
      },
      survivors,
      cause: null,
      log: 'reports/m.log',
    };
  }

  // What `mutation-run.mjs demo P01` decides over the repository's Waiver File and set gate.
  function runDemo(step) {
    const request = {
      addon: 'fake-mut',
      slug: 'demo',
      waivers: resultCore.parseWaivers(step.text(WAIVER_FILE)),
      linesOf: step.port.sourceLines(),
      logExists: () => true,
    };
    const res = resultCore.gateStep(request, step.spawnGate);
    return { status: res.code, stdout: `${res.lines.join('\n')}\n` };
  }

  const openDemo = (step) => run(step, 'open', 'demo', 'P01');

  const VALID = () => waiver('src/a.mjs', 'Regex', '  return n > 0 ? n + 1 : 0;', 'x');

  test('[R157-02] every malformed Waiver File stops the Gate with a two-line stop and no gate script run', () => {
    const step = setup({ waivers: [VALID()] });
    const W = (extra) => ({ ...VALID(), ...extra });
    const without = (key) => {
      const w = VALID();
      delete w[key];
      return w;
    };
    const cases = [
      ['not JSON', 'this is not json\n'],
      ['array', '[]\n'],
      ['extra top-level key', JSON.stringify({ waivers: [VALID()], note: 'x' })],
      ['no waivers', '{}\n'],
      ['extra Waiver key', JSON.stringify({ waivers: [W({ id: 1 })] })],
      ['no reason', JSON.stringify({ waivers: [without('reason')] })],
      ['file with backslash', JSON.stringify({ waivers: [W({ file: 'src\\a.mjs' })] })],
      ['file with leading slash', JSON.stringify({ waivers: [W({ file: '/src/a.mjs' })] })],
      ['file with drive', JSON.stringify({ waivers: [W({ file: 'C:/a.mjs' })] })],
      ['file with dot segment', JSON.stringify({ waivers: [W({ file: './src/a.mjs' })] })],
      ['file with dotdot segment', JSON.stringify({ waivers: [W({ file: 'src/../a.mjs' })] })],
      ['empty diff', JSON.stringify({ waivers: [W({ diff: '' })] })],
      ['source with line feed', JSON.stringify({ waivers: [W({ source: 'a\nb' })] })],
      ['reason with line feed', JSON.stringify({ waivers: [W({ reason: 'a\nb' })] })],
      ['occurrences empty', JSON.stringify({ waivers: [W({ occurrences: [] })] })],
      ['occurrences zero', JSON.stringify({ waivers: [W({ occurrences: [0] })] })],
      ['occurrences fraction', JSON.stringify({ waivers: [W({ occurrences: [1.5] })] })],
      ['occurrences repeated', JSON.stringify({ waivers: [W({ occurrences: [1, 1] })] })],
      ['approvedBy someone', JSON.stringify({ waivers: [W({ approvedBy: 'someone' })] })],
      ['duplicate key', JSON.stringify({ waivers: [W({ occurrences: [1] }), W({ occurrences: [2] })] })],
    ];
    step.gate(2, result([surv('src/a.mjs', 2, 'Cond', 'true')]));
    for (const [name, text] of cases) {
      step.write(WAIVER_FILE, text);
      step.clearRuns();
      const res = runDemo(step);
      const lines = stdoutLines(res.stdout);
      assert.equal(res.status, 1, `${name}: ${res.stdout}`);
      assert.equal(lines.length, 2, `${name}: ${res.stdout}`);
      assert.ok(lines[0].startsWith(MALFORMED), `${name}: line 1 was ${lines[0]}`);
      assert.equal(step.runs(), 0, `${name}: gate script must not run`);
    }
  });

  test('[R158-01] survivors that all match a Waiver let the Gate pass with counts and no fix Card', () => {
    const waivers = [
      waiver('src/paths.mjs', 'Regex', REPL, '/x/g'),
      waiver('src/paths.mjs', 'Method', UPPER, 'toLowerCase'),
    ];
    const step = setup({ waivers });
    step.gate(
      2,
      result([surv('src/paths.mjs', 2, 'Regex', '/x/g'), surv('src/paths.mjs', 5, 'Method', 'toLowerCase')], 8),
    );
    const res = openDemo(step);
    assert.equal(res.code, 0, output(res));
    assert.deepEqual(stdoutLines(res.stdout), [
      'Mutation: fake-mut - 1 files, 8 killed, 0 unproven survivors, score 100.0% on changed lines',
      'Mutation log: reports/m.log',
      'Mutation waivers: 2 persisted, 2 matched this run, 0 new',
    ]);
    const phase = step.text(PHASE_FILE);
    assert.ok(!/^## S03 - /m.test(phase), 'no fix Card may exist');
    assert.deepEqual(step.changed(), []);
  });

  test('[R159-01] one Waiver covers its listed occurrences and a later copy returns', () => {
    const lines = [
      'export function a(s) {',
      REPL,
      '}',
      'export function b(s) {',
      REPL,
      '}',
      'export function c(s) {',
      REPL,
      '}',
      '',
    ];
    const step = setup({
      files: { 'src/paths.mjs': lines.join('\n') },
      waivers: [waiver('src/paths.mjs', 'Regex', REPL, '/x/g', [1, 2])],
    });
    const third = surv('src/paths.mjs', 8, 'Regex', '/x/g');
    const payload = result([
      surv('src/paths.mjs', 2, 'Regex', '/x/g'),
      surv('src/paths.mjs', 5, 'Regex', '/x/g'),
      third,
    ]);
    step.gate(2, payload);
    const res = runDemo(step);
    assert.equal(res.status, 2, res.stdout);
    const out = stdoutLines(res.stdout);
    assert.equal(out.length, 2, res.stdout);
    assert.deepEqual(JSON.parse(out[0].slice('Mutation result: '.length)).survivors, [third]);
    assert.equal(out[1], 'Waived: 2');
  });

  test('[R159-02] an edited line, another mutator, another diff, or another file is not waived', () => {
    const base = ['export function a(s) {', REPL, '}', ''].join('\n');
    const wv = () => [waiver('src/paths.mjs', 'Regex', REPL, '/x/g')];
    const variants = [
      [
        'trailing space',
        { files: { 'src/paths.mjs': ['export function a(s) {', `${REPL} `, '}', ''].join('\n') } },
        surv('src/paths.mjs', 2, 'Regex', '/x/g'),
      ],
      ['other mutator', { files: { 'src/paths.mjs': base } }, surv('src/paths.mjs', 2, 'Other', '/x/g')],
      ['other diff', { files: { 'src/paths.mjs': base } }, surv('src/paths.mjs', 2, 'Regex', '/y/g')],
      [
        'other file',
        { files: { 'src/paths.mjs': base, 'src/other.mjs': base } },
        surv('src/other.mjs', 2, 'Regex', '/x/g'),
      ],
    ];
    for (const [name, opts, survivor] of variants) {
      const step = setup({ ...opts, waivers: wv() });
      step.gate(2, result([survivor]));
      const res = runDemo(step);
      assert.equal(res.status, 2, `${name}: ${res.stdout}`);
      const out = stdoutLines(res.stdout);
      assert.equal(out.length, 1, `${name}: ${res.stdout}`);
      assert.deepEqual(JSON.parse(out[0].slice('Mutation result: '.length)).survivors, [survivor], name);
      assert.ok(!res.stdout.includes('Waived:'), `${name}: no Waived line expected`);
    }

    const edited = [
      'export function a(s) {',
      "  return s.replaceAll('\\\\', '/');",
      '}',
      'export function b(s) {',
      REPL,
      '}',
      '',
    ].join('\n');
    const step = setup({
      files: { 'src/paths.mjs': edited },
      waivers: [waiver('src/paths.mjs', 'Regex', REPL, '/x/g', [1, 2])],
    });
    const first = surv('src/paths.mjs', 2, 'Regex', '/x/g');
    const fifth = surv('src/paths.mjs', 5, 'Regex', '/x/g');
    step.gate(2, result([first, fifth]));
    const res = runDemo(step);
    assert.equal(res.status, 2, res.stdout);
    const out = stdoutLines(res.stdout);
    assert.equal(out.length, 2, res.stdout);
    assert.deepEqual(JSON.parse(out[0].slice('Mutation result: '.length)).survivors, [first]);
    assert.equal(out[1], 'Waived: 1');
  });

  test('[Q-clean-mutation-pass-waivers] a clean first gate run prints at most 3 Mutation lines, ending with the waiver counts', () => {
    const waivers = [waiver('src/paths.mjs', 'Regex', REPL, '/x/g')];
    const last = 'Mutation waivers: 1 persisted, 0 matched this run, 0 new';

    const step = setup({ waivers });
    step.gate(0, result([], 10, ['src/paths.mjs']));
    const res = openDemo(step);
    assert.equal(res.code, 0, output(res));
    const lines = stdoutLines(res.stdout);
    assert.deepEqual(lines, [
      'Mutation: fake-mut - 1 files, 10 killed, 0 unproven survivors, score 100.0% on changed lines',
      'Mutation log: reports/m.log',
      last,
    ]);

    const step2 = setup({ waivers });
    step2.gate(0, { files: [], unitSuites: [], counts: { killed: 0, survived: 0 }, survivors: [], cause: null });
    const res2 = openDemo(step2);
    assert.equal(res2.code, 0, output(res2));
    assert.deepEqual(stdoutLines(res2.stdout), ['Mutation: fake-mut - nothing to mutate', last]);
  });
}

const INITIAL_A =
  'import assert from "node:assert/strict";\nimport { test } from "node:test";\nimport { a } from "../../src/a.mjs";\ntest("a", () => assert.equal(a(1), 2));\n';
const UNIT_B =
  'import assert from "node:assert/strict";\nimport { test } from "node:test";\ntest("b", () => assert.equal(1, 1));\n';

function editRound(step, n) {
  step.write('test/unit/a.test.mjs', `${INITIAL_A}// round ${n} edit\n`);
}

// Moved from acceptance/p33-s03.test.mjs.
{
  const REGEX_LINE = String.raw`  return s.replace(/\\/g, '/');`;

  function cardSection(phase, id) {
    const lines = phase.split(/\r?\n/);
    const start = lines.findIndex((line) => line.startsWith(`## ${id} - `));
    assert.notEqual(start, -1, `missing Card section ${id}`);
    const rest = lines.slice(start + 1);
    const next = rest.findIndex((line) => /^## /.test(line));
    return next === -1 ? lines.slice(start) : lines.slice(start, start + 1 + next);
  }

  function field(section, name) {
    const idx = section.findIndex((line) => line.startsWith(`- **${name}:**`));
    assert.notEqual(idx, -1, `missing field ${name} in:\n${section.join('\n')}`);
    const subs = [];
    for (let i = idx + 1; i < section.length && section[i].startsWith('  - '); i += 1) subs.push(section[i]);
    return { line: section[idx], subs };
  }

  const readCard = (step, id) => cardSection(step.text(PHASE_FILE), id);

  function waiver(file, mutator, source, diff, occurrences, reason = 'persisted reason') {
    return { file, mutator, source, diff, occurrences, reason, approvedBy: 'mutation-reviewer' };
  }

  // `files`: extra files of the base commit. `waivers`: an array written as a valid Waiver File.
  function setup({ files = {}, waivers = null } = {}) {
    return demoStep({
      files: {
        'src/a.mjs': 'export function a(n) {\n  return n > 0 ? n + 1 : 0;\n}\n',
        'src/b.mjs': 'export function b(n) {\n  return n;\n}\n',
        'src/c.mjs': 'export function c(n) {\n  return n;\n}\n',
        ...files,
        'test/unit/a.test.mjs': INITIAL_A,
        'test/unit/b.test.mjs': UNIT_B,
      },
      waivers: waivers === null ? null : `${JSON.stringify({ waivers }, null, 2)}\n`,
    });
  }

  function surv(id, status, diff) {
    const [file, line, , mutator] = id.split(':');
    return { id, file, line: Number(line), mutator, status, diff };
  }

  function result(survivors, unitSuites = ['test/unit/**/*.test.mjs']) {
    const files = [...new Set(survivors.map((s) => s.file))].sort();
    return {
      files: files.length > 0 ? files : ['src/a.mjs'],
      unitSuites,
      counts: {
        killed: 0,
        survived: survivors.filter((s) => s.status === 'survived').length,
        noCoverage: survivors.filter((s) => s.status === 'no-coverage').length,
      },
      survivors,
      cause: null,
      log: 'reports/m.log',
    };
  }

  function openRound1(step, payload) {
    step.gate(2, payload);
    const res = run(step, 'open', 'demo', 'P01');
    assert.equal(res.code, 3, `open failed: ${output(res)}`);
    assert.deepEqual(stdoutLines(res.stdout), ['Dispatch: S03']);
  }

  function check(step, n, args = []) {
    editRound(step, n);
    return run(step, 'check', 'demo', 'P01', ...args);
  }

  const PATHS6 = `export function norm(s) {\n${REGEX_LINE}\n}\nexport function norm2(s) {\n${REGEX_LINE}\n}\n`;
  const PATHS9 = `${PATHS6}export function norm3(s) {\n${REGEX_LINE}\n}\n`;

  test('[R158-03] a Card shows waived survivors only as a count, and shows none without a match', () => {
    const waivedId = 'src/a.mjs:2:1:Cond';
    const reason = 'waived-reason-zq81';
    const step = setup({
      waivers: [waiver('src/a.mjs', 'Cond', '  return n > 0 ? n + 1 : 0;', 'n > 0', [1], reason)],
    });
    openRound1(
      step,
      result([
        surv(waivedId, 'survived', 'n > 0'),
        surv('src/b.mjs:2:1:Arith', 'survived', 'n + 1'),
        surv('src/c.mjs:2:1:Arith', 'survived', 'n + 2'),
      ]),
    );
    const s03 = readCard(step, 'S03');
    assert.equal(field(s03, 'Waived').line, '- **Waived:** 1');
    assert.equal(field(s03, 'Targets').subs.length, 2);
    const phase = step.text(PHASE_FILE);
    assert.equal(phase.includes(waivedId), false, 'waived id leaked into the phase file');
    assert.equal(phase.includes('src/a.mjs:2'), false, 'waived file:line leaked into the phase file');
    assert.equal(phase.includes(reason), false, 'waived reason leaked into the phase file');

    const step2 = setup({
      waivers: [waiver('src/a.mjs', 'Cond', '  return n > 0 ? n + 1 : 0;', 'other diff', [1])],
    });
    openRound1(
      step2,
      result([
        surv(waivedId, 'survived', 'n > 0'),
        surv('src/b.mjs:2:1:Arith', 'survived', 'n + 1'),
        surv('src/c.mjs:2:1:Arith', 'survived', 'n + 2'),
      ]),
    );
    const other = readCard(step2, 'S03');
    assert.equal(
      other.some((line) => line.startsWith('- **Waived:**')),
      false,
      `no Waived line expected:\n${other.join('\n')}`,
    );
    assert.equal(field(other, 'Targets').subs.length, 3);
  });

  test('[R159-04] a survivor with the same line text but another diff is not covered by the claim', () => {
    const step = setup({ files: { 'src/paths.mjs': PATHS9 } });
    const three = [
      surv('src/paths.mjs:2:1:Regex', 'survived', 'x'),
      surv('src/paths.mjs:5:1:Regex', 'survived', 'x'),
      surv('src/paths.mjs:8:1:Regex', 'survived', 'y'),
    ];
    openRound1(step, result(three));
    const res = check(step, 1, ['--claim', 'src/paths.mjs:2:1:Regex=same result']);
    assert.equal(res.code, 4, `check: ${output(res)}`);

    const verdictRes = run(step, 'verdict', 'demo', 'P01', '--confirmed', 'src/paths.mjs:2:1:Regex=same result');
    assert.equal(verdictRes.code, 0, `verdict: ${output(verdictRes)}`);
    const lines = stdoutLines(verdictRes.stdout);
    assert.ok(lines.includes('Mutation fix round: closed 2 of 3 survivors, 1 equivalents'), verdictRes.stdout);
    assert.ok(
      lines.includes('Mutation: fake-mut - 1 files, 0 killed, 1 unproven survivors, score 0.0% on changed lines'),
      verdictRes.stdout,
    );
    const { waivers } = JSON.parse(step.text(WAIVER_FILE));
    assert.deepEqual(
      waivers.map(({ diff, occurrences }) => ({ diff, occurrences })),
      [{ diff: 'x', occurrences: [1, 2] }],
    );
  });

  test('[R157-04] a fix Card that creates the Waiver File fails the round even when unitSuites match it', () => {
    const step = setup();
    const payload = result(
      [surv('src/b.mjs:2:1:Arith', 'survived', 'n + 1')],
      ['test/unit/**/*.test.mjs', '.workflow/*.json'],
    );
    openRound1(step, payload);
    step.write(WAIVER_FILE, '{"waivers": []}\n');
    const res = check(step, 1);
    assert.equal(res.code, 0, `check: ${output(res)}`);
    assert.equal(
      stdoutLines(res.stdout)[0],
      'Mutation round over: changed .workflow/mutation-waivers.json outside unitSuites',
    );
    const s03 = readCard(step, 'S03');
    assert.ok(
      s03.includes('- **Outcome:** round over - changed .workflow/mutation-waivers.json outside unitSuites'),
      `S03 Outcome wrong:\n${s03.join('\n')}`,
    );
    assert.equal(step.text(WAIVER_FILE), null, 'the Waiver File must be removed');
    assert.equal(step.text('test/unit/a.test.mjs'), INITIAL_A);
  });

  test('[R157-08] a Waiver File found malformed at verdict stops with the repair line and reverts the round', () => {
    // Without a test edit no rerun happens, so the file is first read when it is written; with one, at the rerun.
    for (const edit of [false, true]) {
      const step = setup({ waivers: [] });
      const id = 'src/b.mjs:2:1:Arith';
      openRound1(step, result([surv(id, 'survived', 'n + 1')]));
      if (edit) editRound(step, 1);
      const res = run(step, 'check', 'demo', 'P01', '--claim', `${id}=same result`);
      assert.equal(res.code, 4, `check: ${output(res)}`);
      assert.deepEqual(stdoutLines(res.stdout), ['Review: S03']);
      step.write(WAIVER_FILE, '[');

      const verdictRes = run(step, 'verdict', 'demo', 'P01', '--confirmed', `${id}=same result`);
      assert.equal(verdictRes.code, 1, `edit ${edit}: ${output(verdictRes)}`);
      assert.deepEqual(stdoutLines(verdictRes.stdout).slice(-2), [
        'Mutation stopped: Waiver File is malformed - not one JSON object',
        'Continue: repair .workflow/mutation-waivers.json by hand or restore it from git, then rerun /pull-work demo.',
      ]);
      assert.deepEqual(step.changed(), [], `edit ${edit}`);
    }
  });
}

// Moved from acceptance/p33-s04.test.mjs.
{
  // src/a.mjs: line 1 header, line k (2..11) is `  const v<k-1> = n + <k-1>;`, line 12 closes.
  const aLine = (k) => `  const v${k - 1} = n + ${k - 1};`;
  const A_LINES = ['export function a(n) {', ...Array.from({ length: 10 }, (_, i) => aLine(i + 2)), '}'];
  const SRC_A = `${A_LINES.join('\n')}\n`;
  const SRC_B = 'export function b(n) {\n  return n;\n}\n';

  // The same text on lines 2, 5, and 8 of src/paths.mjs.
  const COPY = String.raw`  return s.replace(/\\/g, '/');`;
  const SRC_PATHS_3 = [
    'export function p1(s) {',
    COPY,
    '}',
    'export function p2(s) {',
    COPY,
    '}',
    'export function p3(s) {',
    COPY,
    '}',
    '',
  ].join('\n');
  const SRC_PATHS_1 = ['export function p1(s) {', COPY, '}', ''].join('\n');

  function waiver(file, mutator, source, diff, occurrences, reason, approvedBy = 'mutation-reviewer') {
    return { file, mutator, source, diff, occurrences, reason, approvedBy };
  }

  function readWaiverText(step) {
    const text = step.text(WAIVER_FILE);
    assert.ok(text !== null, `${WAIVER_FILE} does not exist`);
    return text;
  }

  function setup({ waivers = null, files = {} } = {}) {
    const committed = waivers === null ? null : waiverText(waivers);
    const step = demoStep({
      files: {
        'src/a.mjs': SRC_A,
        'src/b.mjs': SRC_B,
        ...files,
        'test/unit/a.test.mjs': INITIAL_A,
        'test/unit/b.test.mjs': UNIT_B,
      },
      waivers: committed,
    });
    return { step, waiverFileText: committed };
  }

  function surv(id, diff) {
    const [file, line, , mutator] = id.split(':');
    return { id, file, line: Number(line), mutator, status: 'survived', diff };
  }

  function result(survivors, killed = 0) {
    const files = [...new Set(survivors.map((s) => s.file))].sort();
    return {
      files: files.length > 0 ? files : ['src/a.mjs'],
      unitSuites: ['test/unit/**/*.test.mjs'],
      counts: { killed, survived: survivors.length, noCoverage: 0 },
      survivors,
      cause: null,
      log: 'reports/m.log',
    };
  }

  function exit1(cause) {
    return {
      files: [],
      unitSuites: [],
      counts: { killed: 0, survived: 0 },
      survivors: [],
      cause,
      log: 'reports/m.log',
    };
  }

  function claimArgs(pairs, flag) {
    return pairs.flatMap(([id, reason]) => [flag, `${id}=${reason}`]);
  }

  // Opens round 1 on `first`, then checks round 1 against `rerun` with `claims`; ends awaiting review.
  function toReview(step, first, rerun, claims) {
    step.gate(2, result(first));
    const opened = run(step, 'open', 'demo', 'P01');
    assert.equal(opened.code, 3, `open: ${output(opened)}`);
    assert.deepEqual(stdoutLines(opened.stdout), ['Dispatch: S03']);
    step.gate(2, result(rerun));
    editRound(step, 1);
    const checked = run(step, 'check', 'demo', 'P01', ...claimArgs(claims, '--claim'));
    assert.equal(checked.code, 4, `check: ${output(checked)}`);
    assert.deepEqual(stdoutLines(checked.stdout), ['Review: S03']);
  }

  const approve = (step, confirmed) => run(step, 'verdict', 'demo', 'P01', ...claimArgs(confirmed, '--confirmed'));

  const COND = (n) => surv(`src/a.mjs:${n}:1:Cond`, 'true');

  test('[R158-06] a failed round leaves the committed Waiver File byte-identical and prints its count', () => {
    const committed = [waiver('src/b.mjs', 'Cond', '  return n;', 'true', [1], 'kept')];
    const { step, waiverFileText } = setup({ waivers: committed });
    const survivors = [2, 3, 4, 5].map(COND);
    const claims = survivors.map((s, i) => [s.id, `reason ${i + 1}`]);
    toReview(step, survivors, survivors, claims);

    const res = run(step, 'fail', 'demo', 'P01', '--reason', 'no verdict');
    assert.equal(res.code, 0, output(res));
    assert.equal(readWaiverText(step), waiverFileText);
    assert.deepEqual(stdoutLines(res.stdout), [
      'Mutation round over: no verdict',
      'Mutation: fake-mut - 1 files, 0 killed, 4 unproven survivors, score 0.0% on changed lines',
      'Mutation log: reports/m.log',
      'Mutation waivers: 1 persisted, 0 matched this run, 0 new',
      'Mutation fix round: closed 0 of 4 survivors, 0 equivalents',
      'Commit: docs(demo): record P01 mutation round',
    ]);
    assert.deepEqual(step.changed(), [PHASE_FILE, PLAN_FILE]);
  });

  test('[R158-07] a failed rerun keeps the confirmed equivalent; a contract breach writes nothing', () => {
    const equivalent = COND(2);
    const other = surv('src/a.mjs:3:1:Arith', 'n - 1');
    const review = (step) =>
      toReview(
        step,
        [equivalent, other],
        [equivalent, other],
        [
          [equivalent.id, 'dead branch'],
          [other.id, 'maybe'],
        ],
      );

    const { step } = setup();
    review(step);
    step.gate(1, exit1('4 mutants errored at runtime'));
    const res = approve(step, [[equivalent.id, 'dead branch']]);
    assert.equal(res.code, 0, output(res));
    assert.equal(
      stdoutLines(res.stdout)[0],
      "Mutation rerun failed: 4 mutants errored at runtime - the round's tests were reverted",
    );
    assert.equal(readWaiverText(step), waiverText([waiver('src/a.mjs', 'Cond', aLine(2), 'true', [1], 'dead branch')]));
    assert.equal(step.text('test/unit/a.test.mjs'), INITIAL_A);
    assert.deepEqual(step.changed(), [WAIVER_FILE, PHASE_FILE, PLAN_FILE]);

    const { step: step2 } = setup();
    review(step2);
    step2.gate(7, exit1('unused'));
    const res2 = approve(step2, [[equivalent.id, 'dead branch']]);
    assert.equal(res2.code, 1, output(res2));
    assert.equal(step2.text(WAIVER_FILE), null);
  });

  test('[R159-05] a confirmed third copy merges into the Waiver: occurrences union, new reason, counts 1 / 2 / 1', () => {
    const committed = [waiver('src/paths.mjs', 'Regex', COPY, 'replaceAll', [1, 2], 'old')];
    const { step } = setup({ waivers: committed, files: { 'src/paths.mjs': SRC_PATHS_3 } });
    const all = [2, 5, 8].map((n) => surv(`src/paths.mjs:${n}:1:Regex`, 'replaceAll'));
    toReview(step, all, all, [[all[2].id, 'new']]);

    const res = approve(step, [[all[2].id, 'new']]);
    assert.equal(res.code, 0, output(res));
    assert.equal(
      readWaiverText(step),
      waiverText([waiver('src/paths.mjs', 'Regex', COPY, 'replaceAll', [1, 2, 3], 'new')]),
    );
    assert.ok(stdoutLines(res.stdout).includes('Mutation waivers: 1 persisted, 2 matched this run, 1 new'), res.stdout);
  });

  test('[R159-06] a write prunes Waivers of deleted files, vanished lines, and extra occurrences; a clean first run does not write', () => {
    const stale = [
      waiver('src/old.mjs', 'Cond', '  return 1;', 'true', [1], 'gone file'),
      waiver('src/paths.mjs', 'Regex', '  return gone();', 'x', [1], 'gone line'),
      waiver('src/paths.mjs', 'Regex', COPY, 'replaceAll', [1, 2], 'two to one'),
    ];
    const { step } = setup({ waivers: stale, files: { 'src/paths.mjs': SRC_PATHS_1 } });
    const eq = COND(2);
    toReview(step, [eq], [eq], [[eq.id, 'dead branch']]);
    const res = approve(step, [[eq.id, 'dead branch']]);
    assert.equal(res.code, 0, output(res));
    assert.equal(
      readWaiverText(step),
      waiverText([
        waiver('src/a.mjs', 'Cond', aLine(2), 'true', [1], 'dead branch'),
        waiver('src/paths.mjs', 'Regex', COPY, 'replaceAll', [1], 'two to one'),
      ]),
    );

    const { step: step2, waiverFileText } = setup({ waivers: stale, files: { 'src/paths.mjs': SRC_PATHS_1 } });
    step2.gate(0, { ...result([], 3), files: ['src/a.mjs'] });
    const res2 = run(step2, 'open', 'demo', 'P01');
    assert.equal(res2.code, 0, output(res2));
    assert.equal(readWaiverText(step2), waiverFileText);
    assert.deepEqual(step2.changed(), []);
  });

  test('[Q-zero-repeated-equivalent-approvals] after 2 equivalents were saved, a later run asks and judges nothing', () => {
    const { step } = setup();
    const survivors = [COND(2), surv('src/a.mjs:3:1:Arith', 'n - 1')];
    const claims = survivors.map((s, i) => [s.id, `reason ${i + 1}`]);
    toReview(step, survivors, survivors, claims);

    const verdictRes = approve(step, claims);
    assert.equal(verdictRes.code, 0, output(verdictRes));
    step.commit();

    step.gate(2, result(survivors));
    const again = run(step, 'open', 'demo', 'P01', '--again');
    assert.equal(again.code, 0, output(again));
    const out = stdoutLines(again.stdout);
    for (const prefix of ['Dispatch:', 'Review:', 'Question:', 'Equivalent:']) {
      assert.equal(out.filter((l) => l.startsWith(prefix)).length, 0, `${prefix} in:\n${again.stdout}`);
    }
    assert.equal(out[out.length - 1], 'Mutation waivers: 2 persisted, 2 matched this run, 0 new');
    assert.deepEqual(step.changed(), []);
  });
}
