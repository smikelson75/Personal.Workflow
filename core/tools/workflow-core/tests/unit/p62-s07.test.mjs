// Locked unit suite for the cases of the focused lint check, of its record, and of paths in another letter case that
// prove only logic, over an in-memory repository.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { memoryLint } from '../support/lint-memory.mjs';
import { memoryStep } from '../support/mutation-memory.mjs';

const lintCommandCore = await import('../../../../skills/pull-work/scripts/lint-command-core.mjs').catch(() => ({}));
const stepCore = await import('../../../../skills/pull-work/scripts/mutation-step-core.mjs').catch(() => ({}));

const PHASE_FILE = '.workflow/plans/calc/phase-04.md';
const CAUSE = 'acme tool is not installed';

function outputOf(res, note) {
  const out = res.stdout.replace(/\r?\n$/, '');
  return {
    status: res.code,
    stdout: res.stdout,
    lines: out === '' ? [] : out.split(/\r?\n/),
    note: `${note}\nstdout: ${res.stdout}\nstderr: ${res.stderr}`,
  };
}

// Runs every input, so each failing one is named. Only assertion failures are collected.
function everyInput(inputs, run) {
  const failures = [];
  for (const input of inputs) {
    try {
      run(input);
    } catch (err) {
      if (err.code !== 'ERR_ASSERTION') throw err;
      failures.push(`input ${JSON.stringify(input)}\n${err.message}`);
    }
  }
  assert.deepEqual(failures, [], failures.join('\n\n'));
}

// ---- added misses and the record ----

// The synthetic lint script. It covers existing .mjs files. A line that holds `lint-err <rule> <message>` is an
// error. A line that holds `lint-off <json>` is a `Lint Exception`; one with `line` scope hides the errors of its
// rules on the next line. A file with trailing spaces is unformatted, and `fix` removes them. `failAt` makes only the
// runs at a commit unusable, and `broken()` makes every run unusable while it returns true.
function lintScript({ failAt = false, broken = () => false } = {}) {
  return (operation, covered, { at }) => {
    if (broken() || (failAt && at !== null)) return { cause: CAUSE };
    const errors = [];
    const unformatted = [];
    const exceptions = [];
    const texts = {};
    for (const { path: file, text: before } of covered) {
      let text = before;
      if (operation === 'fix') {
        text = text.replace(/[ \t]+$/gm, '');
        texts[file] = text;
      }
      if (/[ \t]$/m.test(text)) unformatted.push(file);
      let hidden = [];
      text.split('\n').forEach((line, index) => {
        const off = line.indexOf('lint-off ');
        const found = /lint-err (\S+) (.*?)\s*$/.exec(line);
        if (found && !hidden.includes(found[1])) {
          errors.push({ file, line: index + 1, rule: found[1], message: found[2] });
        }
        hidden = [];
        if (off === -1) return;
        const { scope, rules, reason, until } = JSON.parse(line.slice(off + 'lint-off '.length));
        exceptions.push({ file, line: index + 1, scope, rules, reason, until });
        if (scope === 'line') hidden = rules;
      });
    }
    return { errors, unformatted, exceptions, texts };
  };
}

const err = (rule, message) => `// lint-err ${rule} ${message}`;
const off = (rules, { scope = 'line', reason = 'callback API fixes the name', until = null } = {}) =>
  `// lint-off ${JSON.stringify({ scope, rules, reason, until })}`;

// A module of `count` lines. `marks` maps a line number to a comment that ends that line.
function source(name, marks = {}, count = 12) {
  const rows = Array.from({ length: count }, (_, index) => {
    const code = `export const ${name}${index + 1} = 1;`;
    return marks[index + 1] === undefined ? code : `${code} ${marks[index + 1]}`;
  });
  return `${rows.join('\n')}\n`;
}

// `count` `complexity` errors on the lines 1 to `count`.
const oldErrors = (name, count) =>
  source(
    name,
    Object.fromEntries(Array.from({ length: count }, (_, i) => [i + 1, err('complexity', `complexity ${20 + i}`)])),
    Math.max(12, count + 2),
  );

// Three functions over the complexity limit, on the lines 3, 6, and 9.
const THREE = {
  3: err('complexity', 'complexity 16'),
  6: err('complexity', 'complexity 18'),
  9: err('complexity', 'complexity 21'),
};

// One Card section without its final blank line.
function cardText({ id, title, kind = 'fix', preFix, lateFix = false, restores, files, field = [] }) {
  return [
    `## ${id} - ${title ?? `Card ${id}`}`,
    '',
    `- **Kind:** ${kind}`,
    ...(restores === undefined ? [] : [`- **Restores:** ${restores}`]),
    ...(lateFix ? ['- **Late Fix:** round 1'] : []),
    `- **Goal:** the totals of Card ${id}.`,
    '- **Depends on:** none',
    '- **Tier:** senior - one module',
    ...(preFix === undefined ? [] : [`- **Pre-fix:** ${preFix}`]),
    `- **Files:** ${files}`,
    ...field,
    '- **Do not:** add dependencies',
    '- **Done when:** `node --test tests/total.test.mjs` exits 0',
    '- **Stop and report if:** a file outside Files must change',
  ].join('\n');
}

function phaseText(cards, { added = {} } = {}) {
  const head = [
    '# P04 - Totals',
    '',
    '- **Outcome:** a user can read a total',
    '- **Covers:** R1',
    '- **Invariants:** ES modules, zero dependencies.',
    '- **Harness:**',
    '  - run: `node --test --test-reporter=tap`; select `--test-name-pattern="<regex>"`; exclude `--test-skip-pattern="<regex>"`',
    '  - tag: test title starts with `[R1-01]`',
    '- **Gate:**',
    '  - suite: `node --test --test-reporter=tap "tests/*.test.mjs"`',
    '  - mutation: none',
  ];
  const blocks = cards.map((card) => [cardText(card), ...(added[card.id] ?? [])].join('\n'));
  return `${[head.join('\n'), ...blocks].join('\n\n')}\n`;
}

// The autonomous `Review` fix Card S11.
const reviewFix = (preFix, files = 'edit `src/total.mjs`', extra = {}) => ({
  id: 'S11',
  title: 'Review round 1 fix: quoting',
  restores: 'review - quoting defect',
  preFix,
  files,
  ...extra,
});

// A `fix` Card that `/work-planner` added: no `Pre-fix:` line.
const plannedFix = (files = 'edit `src/total.mjs`') => ({ id: 'S03', restores: 'review - quoting defect', files });

const lateFix = (preFix, files) => ({
  id: 'S14',
  title: 'Late Fix round 1: total',
  lateFix: true,
  restores: 'R1-01',
  preFix,
  files,
});

// A repository whose HEAD holds `sources` and the Cards that `cards(sha)` returns, with a clean tree. `sha` is an
// earlier commit that holds none of the sources.
function withRepo({ sources = {}, cards = (sha) => [reviewFix(sha)], config, script = lintScript() }, fn) {
  const repo = memoryLint({ config, script });
  repo.write('README.md', '# calc\n');
  const sha = repo.commit('base');
  repo.write('.workflow/plans/calc/plan.md', '# Plan: calc\n\n- Oracle: `tests/acceptance`\n');
  repo.write(PHASE_FILE, phaseText(cards(sha)));
  for (const [path, text] of Object.entries(sources)) repo.write(path, text);
  repo.commit('fixture');
  fn({
    repo,
    sha,
    phaseNow: () => repo.text(PHASE_FILE),
    remove: (path) => repo.remove(path),
    lint(verb, id = 'S11', ...rest) {
      const args = [verb, 'calc', 'P04', id, ...rest];
      const res = lintCommandCore.lintCommand(args, repo.port);
      return outputOf(res, args.join(' '));
    },
  });
}

function assertOutput(res, status, expected, label = '') {
  const note = `${label}\n${res.note}`;
  assert.deepEqual(res.lines, expected, note);
  assert.equal(res.status, status, note);
}

const checked = (count) => `Lint checked: ${count} files`;
const lintLine = (path, line, rule, message) => `lint: ${path}:${line} ${rule} - ${message}`;
const recorded = (id, files) => `Lint recorded: ${id} - ${files} files, 0 unplanned`;
const lintChecked = (files) => `- **Lint checked:** ${files} files`;
const left = (count) => `- **Old lint errors left:** ${count}`;

// Moved from acceptance/p50-s03.test.mjs.
test('[R193-42] an old error that stays, moves, or gets worse prints no line', () => {
  const total = source('total', THREE);
  const cases = [
    { label: 'one other line changes', now: total.replace('total1 = 1', 'total1 = 2') },
    { label: '20 lines are inserted above', now: `${source('added', {}, 20)}${total}` },
    { label: 'complexity 16 rises to 17', now: total.replace('complexity 16', 'complexity 17') },
  ];
  for (const { label, now } of cases) {
    withRepo({ sources: { 'src/total.mjs': total } }, (fx) => {
      fx.repo.write('src/total.mjs', now);

      assertOutput(fx.lint('check'), 0, [checked(1)], label);
    });
  }
});

test('[R193-43] only the added error of a rule is printed, one line for each', () => {
  withRepo({ sources: { 'src/total.mjs': source('total', THREE) } }, (fx) => {
    fx.repo.write('src/total.mjs', source('total', { ...THREE, 11: err('no-unused', 'spare is never used') }));

    const added = lintLine('src/total.mjs', 11, 'no-unused', 'spare is never used');
    assertOutput(fx.lint('check'), 1, [added, checked(1)], 'a new rule');
  });

  const before = source('total', { 2: err('complexity', 'x'), 4: err('complexity', 'a') });
  withRepo({ sources: { 'src/total.mjs': before } }, (fx) => {
    const marks = { 1: err('complexity', 'b'), 5: err('complexity', 'a'), 9: err('complexity', 'a') };
    fx.repo.write('src/total.mjs', source('total', marks));

    const added = lintLine('src/total.mjs', 1, 'complexity', 'b');
    assertOutput(fx.lint('check'), 1, [added, checked(1)], 'the message that HEAD does not hold');
  });

  withRepo({ sources: { 'src/total.mjs': source('total', { 3: err('complexity', 'a') }) } }, (fx) => {
    fx.repo.write('src/total.mjs', source('total', { 3: err('complexity', 'a'), 8: err('complexity', 'a') }));

    const res = fx.lint('check');

    assert.equal(res.status, 1, res.note);
    assert.equal(res.lines.length, 2, res.note);
    assert.match(res.lines[0], /^lint: src\/total\.mjs:(3|8) complexity - a$/, res.note);
    assert.equal(res.lines[1], checked(1), res.note);
  });
});

test('[R193-44] a file that was unformatted at HEAD passes, and one that the Card unformatted fails', () => {
  const formatted = source('total');
  const unformatted = formatted.replace('total3 = 1;', 'total3 = 1;   ');

  withRepo({ sources: { 'src/total.mjs': unformatted } }, (fx) => {
    fx.repo.write('src/total.mjs', unformatted.replace('total1 = 1', 'total1 = 2'));

    assertOutput(fx.lint('check'), 0, [checked(1)], 'unformatted at HEAD');
  });

  withRepo({ sources: { 'src/total.mjs': formatted } }, (fx) => {
    fx.repo.write('src/total.mjs', unformatted);

    assertOutput(fx.lint('check'), 1, ['format: src/total.mjs', checked(1)], 'formatted at HEAD');
  });
});

test('[R193-45] a created file and a moved-to file have nothing old', () => {
  const total = source('total', THREE);
  const created = {
    sources: { 'src/total.mjs': total },
    cards: (sha) => [lateFix(sha, 'create `src/round.mjs`; edit `src/total.mjs`')],
  };
  withRepo(created, (fx) => {
    fx.repo.write('src/round.mjs', source('round', { 2: err('no-unused', 'spare is never used') }));
    fx.repo.write('src/total.mjs', total.replace('total1 = 1', 'total1 = 2'));

    const added = lintLine('src/round.mjs', 2, 'no-unused', 'spare is never used');
    assertOutput(fx.lint('check', 'S14'), 1, [added, checked(2)], 'a created file');
  });

  const old = source('old', { 2: err('complexity', 'complexity 16'), 5: err('complexity', 'complexity 18') });
  const moved = {
    sources: { 'src/old.mjs': old },
    cards: (sha) => [lateFix(sha, 'delete `src/old.mjs`; create `src/new.mjs`')],
  };
  withRepo(moved, (fx) => {
    fx.remove('src/old.mjs');
    fx.repo.write('src/new.mjs', old);

    const expected = [
      lintLine('src/new.mjs', 2, 'complexity', 'complexity 16'),
      lintLine('src/new.mjs', 5, 'complexity', 'complexity 18'),
      checked(1),
    ];
    assertOutput(fx.lint('check', 'S14'), 1, expected, 'a moved file');
  });
});

test('[R193-46] a fix Card without a Pre-fix line prints every error, and the Review fix Card only the added one', () => {
  const old = { 3: err('complexity', 'complexity 16') };
  const options = {
    sources: { 'src/total.mjs': source('total', old) },
    cards: (sha) => [plannedFix(), reviewFix(sha)],
  };
  const first = lintLine('src/total.mjs', 3, 'complexity', 'complexity 16');
  const second = lintLine('src/total.mjs', 8, 'complexity', 'complexity 30');

  withRepo(options, (fx) => {
    assertOutput(fx.lint('check', 'S03'), 1, [first, checked(1)], 'S03 with its old error');

    fx.repo.write('src/total.mjs', source('total', { ...old, 8: err('complexity', 'complexity 30') }));

    assertOutput(fx.lint('check', 'S03'), 1, [first, second, checked(1)], 'S03 with an added error');
    assertOutput(fx.lint('check', 'S11'), 1, [second, checked(1)], 'S11 with an added error');
  });
});

test('[R193-47] a Review fix Card that edits a document and deletes a file passes with 0 files', () => {
  const options = {
    sources: { 'docs/use.md': '# Use\n', 'src/gone.mjs': source('gone', THREE) },
    cards: (sha) => [reviewFix(sha, 'edit `docs/use.md`; delete `src/gone.mjs`')],
  };
  withRepo(options, (fx) => {
    fx.repo.write('docs/use.md', '# Use\n\nImport a total.\n');
    fx.remove('src/gone.mjs');

    assertOutput(fx.lint('check'), 0, [checked(0)]);
  });
});

test('[R193-50] a lint script that is unusable only at HEAD stops the check', () => {
  const total = source('total', { 3: err('complexity', 'complexity 16') });
  withRepo({ sources: { 'src/total.mjs': total }, script: lintScript({ failAt: true }) }, (fx) => {
    fx.repo.write('src/total.mjs', total.replace('total1 = 1', 'total1 = 2'));

    assertOutput(fx.lint('check'), 3, [`Lint stopped: ${CAUSE}`]);
  });
});

test('[R197-28] an old exception with no reason passes, and an added one fails', () => {
  const none = off(['no-shadow'], { reason: null });
  const total = source('total', { 4: none });
  withRepo({ sources: { 'src/total.mjs': total } }, (fx) => {
    fx.repo.write('src/total.mjs', total.replace('total1 = 1', 'total1 = 2'));

    assertOutput(fx.lint('check'), 0, [checked(1)], 'the exception at HEAD');

    fx.repo.write('src/total.mjs', source('total', { 4: none, 9: none }));

    const added = 'exception: src/total.mjs:9 no-shadow - gives no reason';
    assertOutput(fx.lint('check', 'S11', '--engineer', 'senior'), 1, [added, checked(1)], 'a second exception');
  });
});

test('[R197-29] an added file exception and an exception that a remove line names fail', () => {
  // The old error stands at HEAD, so it adds no line to either check.
  const old = { 2: err('complexity', 'complexity 16') };

  withRepo({ sources: { 'src/total.mjs': source('total', old) } }, (fx) => {
    const added = off(['max-depth'], { scope: 'file', until: '2999-12-31' });
    fx.repo.write('src/total.mjs', source('total', { ...old, 7: added }));

    const miss = 'exception: src/total.mjs:7 max-depth - unplanned with file scope';
    assertOutput(fx.lint('check', 'S11', '--engineer', 'senior'), 1, [miss, checked(1)], 'a file exception');
  });

  const field = ['- **Lint exceptions:**', '  - remove src/total.mjs - no-shadow - the name is free now'];
  const held = source('total', { ...old, 7: off(['no-shadow']) });
  const options = {
    sources: { 'src/total.mjs': held },
    cards: (sha) => [reviewFix(sha, 'edit `src/total.mjs`', { field })],
  };
  withRepo(options, (fx) => {
    fx.repo.write('src/total.mjs', held.replace('total1 = 1', 'total1 = 2'));

    const miss = 'exception: src/total.mjs:7 no-shadow - still there after its remove line';
    assertOutput(fx.lint('check'), 1, [miss, checked(1)], 'a remove line');
  });
});

test('[R198-12] the error that a removed exception hid counts as added', () => {
  const comment = off(['complexity']);
  const hidden = 'export const hidden = 1; // lint-err complexity complexity 17';
  const visible = 'export const seen = 1; // lint-err complexity complexity 20';
  const before = [visible, comment, hidden, ''].join('\n');
  withRepo({ sources: { 'src/total.mjs': before } }, (fx) => {
    fx.repo.write('src/total.mjs', [visible, hidden, ''].join('\n'));

    const added = lintLine('src/total.mjs', 2, 'complexity', 'complexity 17');
    assertOutput(fx.lint('check'), 1, [added, checked(1)]);
  });
});

test('[R208-02] a count of 0 is written, and a Card without a covered file or the mark gets no line', () => {
  withRepo({ sources: { 'src/total.mjs': source('total') } }, (fx) => {
    assertOutput(fx.lint('record'), 0, [recorded('S11', 1)]);
    assert.equal(fx.phaseNow(), phaseText([reviewFix(fx.sha)], { added: { S11: [lintChecked(1), left(0)] } }));
  });

  const document = (sha) => [reviewFix(sha, 'edit `docs/use.md`')];
  withRepo({ sources: { 'docs/use.md': '# Use\n' }, cards: document }, (fx) => {
    assertOutput(fx.lint('record'), 0, [recorded('S11', 0)]);
    assert.equal(fx.phaseNow(), phaseText(document(fx.sha)), 'no covered file');
  });

  const sources = { 'src/total.mjs': oldErrors('total', 3) };
  withRepo({ sources, cards: () => [plannedFix()] }, (fx) => {
    assertOutput(fx.lint('record', 'S03'), 0, [recorded('S03', 1)]);
    assert.equal(fx.phaseNow(), phaseText([plannedFix()], { added: { S03: [lintChecked(1)] } }), 'no Pre-fix line');
  });

  withRepo({ sources, config: null }, (fx) => {
    assertOutput(fx.lint('record'), 0, []);
    assert.equal(fx.phaseNow(), phaseText([reviewFix(fx.sha)]), 'no Lint Config');
  });
});

test('[R208-03] faulty Lint Exceptions count as old lint errors', () => {
  const total = source('total', {
    1: err('complexity', 'complexity 16'),
    3: off([]),
    5: off(['no-shadow'], { reason: null }),
    7: off(['max-depth'], { scope: 'file', until: '2001-01-01' }),
  });
  withRepo({ sources: { 'src/total.mjs': total } }, (fx) => {
    assertOutput(fx.lint('record'), 0, [recorded('S11', 1)]);
    assert.equal(fx.phaseNow(), phaseText([reviewFix(fx.sha)], { added: { S11: [lintChecked(1), left(4)] } }));
  });
});

test('[R208-04] an unusable lint run stops record and writes nothing', () => {
  const sources = { 'src/total.mjs': oldErrors('total', 1) };
  // The lint tool is missing until the case puts it back.
  let missing = true;
  withRepo({ sources, script: lintScript({ broken: () => missing }) }, (fx) => {
    const before = fx.phaseNow();

    assertOutput(fx.lint('record'), 3, [`Lint stopped: ${CAUSE}`]);
    assert.equal(fx.phaseNow(), before, 'the phase file is byte-identical');

    // The tool is the only fault: with it back, the same Card gets its count.
    missing = false;

    assertOutput(fx.lint('record'), 0, [recorded('S11', 1)]);
    assert.equal(fx.phaseNow(), phaseText([reviewFix(fx.sha)], { added: { S11: [lintChecked(1), left(1)] } }));
  });
});

// ---- a glob in another case ----

// It covers existing .mjs files and reports each line that holds `lint-bad` as a lint error and each line that holds
// `lint-off` as a `Lint Exception`.
function markScript(operation, covered) {
  const errors = [];
  const exceptions = [];
  for (const { path: file, text } of covered) {
    text.split('\n').forEach((line, index) => {
      if (line.includes('lint-bad')) {
        errors.push({ file, line: index + 1, rule: 'acme-rule', message: 'synthetic lint error' });
      }
      const at = line.indexOf('lint-off ');
      if (at === -1) return;
      const { scope, rules, reason, until } = JSON.parse(line.slice(at + 'lint-off '.length));
      exceptions.push({ file, line: index + 1, scope, rules, reason, until });
    });
  }
  return { errors, exceptions };
}

const BAD = '// lint-bad';
const OFF = `// lint-off ${JSON.stringify({ scope: 'line', rules: ['no-shadow'], reason: 'callback API fixes the name', until: null })}`;
const CLEAN = 'export const total1 = 1;\n';

function caseCardText(files) {
  return [
    '# P04 - Totals',
    '',
    '- **Outcome:** a user can read a total',
    '- **Covers:** R1',
    '- **Invariants:** ES modules, zero dependencies.',
    '- **Harness:**',
    '  - run: `node --test --test-reporter=tap`; select `--test-name-pattern="<regex>"`; exclude `--test-skip-pattern="<regex>"`',
    '  - tag: test title starts with `[R1-01]`',
    '  - count: the `# pass N` line',
    '  - assert: `^\\s*assert|\\btest\\(`',
    '- **Old lint errors:** none',
    '- **Gate:**',
    '  - suite: `node --test --test-reporter=tap "tests/*.test.mjs"`',
    '  - lock: `git diff --exit-code <Tests locked> -- tests`',
    '  - mutation: none',
    '',
    '## S02 - Card S02',
    '',
    '- **Kind:** build',
    '- **Goal:** the totals of Card S02.',
    '- **Depends on:** none',
    '- **Tier:** junior - one small module',
    '- **Scenarios:**',
    '  - R1-01: Given the module, when it is imported, then `total1` is 1.',
    '- **Acceptance tests:** `tests/s02.test.mjs`',
    `- **Files:** ${files}`,
    '- **Patterns:** none',
    '- **Decisions:** the modules export named constants only.',
    '- **Do not:** edit `tests/*.test.mjs`; add dependencies',
    '- **Done when:** `node --test tests/s02.test.mjs` exits 0',
    '- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts',
    '',
  ].join('\n');
}

// HEAD holds `sources`; `changes` are written afterwards and left uncommitted. Git ignores letter case.
function withCaseRepo({ files, sources, changes = {} }, fn) {
  const repo = memoryLint({ script: markScript, ignoreCase: true });
  repo.write('.workflow/plans/calc/plan.md', '# Plan: calc\n\n- Oracle: `tests`\n');
  repo.write(PHASE_FILE, caseCardText(files));
  repo.write(
    'tests/s02.test.mjs',
    "import assert from 'node:assert/strict';\nimport { test } from 'node:test';\ntest('[R1-01] total', () => {\n  assert.equal(1, 1);\n});\n",
  );
  for (const [path, text] of Object.entries(sources)) repo.write(path, text);
  repo.commit('fixture');
  for (const [path, text] of Object.entries(changes)) repo.write(path, text);
  fn({
    run(verb) {
      const args = [verb, 'calc', 'P04', 'S02'];
      const res = lintCommandCore.lintCommand(args, repo.port);
      return outputOf(res, args.join(' '));
    },
    calls: repo.calls,
  });
}

function assertMiss(res, prefix, count) {
  assert.equal(res.status, 1, res.note);
  assert.ok(
    res.lines.some((line) => line.startsWith(prefix)),
    `expected a line that starts with "${prefix}"\n${res.note}`,
  );
  assert.ok(res.lines.includes(`Lint checked: ${count} files`), res.note);
}

// Moved from acceptance/p46-s16.test.mjs.
test('[R193-39] check reads the file a glob in another case names', () => {
  everyInput(['src/Total*.mjs', 'src/*.MJS', './src/tota?.MJS', '**/Total.mjs'], (glob) => {
    withCaseRepo({ files: `edit \`${glob}\``, sources: { 'src/total.mjs': `${CLEAN}${BAD}\n` } }, (fx) => {
      assertMiss(fx.run('check'), 'lint: src/total.mjs:', 1);
    });
  });
});

test('[R193-41] fix gives the lint script the file a glob in another case names', () => {
  withCaseRepo({ files: 'edit `src/Total*.mjs`', sources: { 'src/total.mjs': CLEAN } }, (fx) => {
    const res = fx.run('fix');

    assert.deepEqual(fx.calls(), [['fix', '--', 'src/total.mjs']], res.note);
    assert.equal(res.status, 0, res.note);
  });
});

test('[R197-27] check names a new exception in a file a glob in another case names', () => {
  const setup = {
    files: 'edit `src/Total*.mjs`',
    sources: { 'src/total.mjs': CLEAN },
    changes: { 'src/total.mjs': `${CLEAN}${OFF}\n` },
  };
  withCaseRepo(setup, (fx) => {
    assertMiss(fx.run('check'), 'exception: src/total.mjs:', 1);
  });
});

// ---- mutation round ----

const AGENT_INSTRUCTIONS = ['AGENTS', 'md'].join('.');
const UNIT_TEST = 'test/unit/a.test.mjs';
const UNIT_TEXT =
  'import assert from "node:assert/strict";\nimport { test } from "node:test";\nimport { a } from "../../src/a.mjs";\ntest("a", () => assert.equal(a(1), 2));\n';
const EDITED_TEXT =
  'import assert from "node:assert/strict";\nimport { test } from "node:test";\nimport { a } from "../../src/a.mjs";\ntest("a", () => { assert.equal(a(1), 2); assert.equal(a(-1), 0); });\n';

const mutationCard = (id, title, depends, files) => [
  `## ${id} - ${title}`,
  '',
  '- **Kind:** build',
  `- **Goal:** ${title}`,
  `- **Depends on:** ${depends}`,
  '- **Tier:** junior',
  '- **Review:** none',
  '- **Scenarios:** none',
  '- **Acceptance tests:** none',
  `- **Files:** create \`${files}\``,
  '- **Patterns:** none',
  '- **Decisions:** none',
  '- **Do not:** edit outside Files',
  '- **Done when:** `node --test "test/unit/*.test.mjs"` exits 0',
  '- **Stop and report if:** blocked',
  '',
];

// A Phase with a synthetic mutation add-on, over a repository in which Git ignores letter case.
function mutationFixture() {
  const step = memoryStep();
  step.write('.gitignore', 'reports/\n');
  step.write(AGENT_INSTRUCTIONS, '# Demo\nStack: acme-stack\n');
  step.write('src/a.mjs', 'export function a(n) {\n  return n > 0 ? n + 1 : 0;\n}\n');
  step.write(UNIT_TEST, UNIT_TEXT);
  const baseSha = step.commit();
  step.write(
    '.workflow/plans/demo/plan.md',
    [
      '# Demo plan',
      '',
      '- Spec: [demo-spec.md](../../specs/demo-spec.md)',
      '- Lane: standard',
      '- Next: gate P01',
      `- Tests locked: \`${baseSha}\``,
      '- Oracle: `tests/acceptance`',
      // The gate diffs from an empty tree, so every committed file holds only changed lines.
      '- Phase base: `base0`',
      `- Reconciled: \`${baseSha}\``,
      '',
      '## P01 slices',
      '',
      '| Slice | Goal | Status |',
      '| --- | --- | --- |',
      '| S01 | Build a | completed |',
      '| S02 | Test a | completed |',
      '',
    ].join('\n'),
  );
  step.write(
    '.workflow/plans/demo/phase-01.md',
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
      '  - mutation: acme-mut (acme-stack)',
      '',
      ...mutationCard('S01', 'Build a', 'none', 'src/a.mjs'),
      ...mutationCard('S02', 'Test a', 'S01', UNIT_TEST),
    ].join('\n'),
  );
  step.write('mutation.workflow.json', '{"addon": "acme-mut"}\n');
  step.commit();

  const port = { ...step.port, ignoresCase: () => true };
  return {
    step,
    run(verb) {
      const args = [verb, 'demo', 'P01'];
      const res = stepCore.mutationStep(args, port);
      return outputOf(res, args.join(' '));
    },
  };
}

// Opens a round with `unitSuites`, edits the unit test, and expects the checks to keep the edit for review.
function assertRoundKept(unitSuites) {
  const fx = mutationFixture();
  const base = { files: ['src/a.mjs'], unitSuites, cause: null, log: 'reports/m.log' };
  fx.step.gate(2, {
    ...base,
    counts: { killed: 0, survived: 1 },
    survivors: [
      { id: 'src/a.mjs:3:7:Cond', file: 'src/a.mjs', line: 3, mutator: 'Cond', status: 'survived', diff: 'true' },
    ],
  });
  const opened = fx.run('open');
  assert.equal(opened.status, 3, opened.note);
  assert.deepEqual(opened.lines, ['Dispatch: S03'], opened.note);

  fx.step.write(UNIT_TEST, EDITED_TEXT);
  const kept = fx.run('check');

  assert.equal(kept.status, 4, kept.note);
  assert.deepEqual(kept.lines, ['Review: S03'], kept.note);
  assert.equal(fx.step.text(UNIT_TEST), EDITED_TEXT, kept.note);
}

// Moved from acceptance/p46-s16.test.mjs.
test('[R128-26] check keeps a round edit that a glob or file unit-suite entry in another case names', () => {
  everyInput(['test/unit/**/*.Test.mjs', 'test/unit/A.test.mjs'], (entry) => assertRoundKept([entry]));
});
