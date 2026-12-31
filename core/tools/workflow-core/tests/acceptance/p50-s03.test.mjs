// Acceptance tests for P50 S03: an autonomous fix Card fails only on lint misses it added, and records the old lint
// errors it left.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { lines, repoRoot, tempRepo } from '../../support/harness.mjs';

const FOCUSED_LINT = join(repoRoot, 'core/skills/pull-work/scripts/focused-lint.mjs');
const DONE_WHEN = join(repoRoot, 'core/skills/pull-work/scripts/done-when.mjs');
const LANDING_LINT = join(repoRoot, 'core/skills/pull-work/scripts/landing-lint.mjs');
const CARD_REVIEW = join(repoRoot, 'core/skills/work-planner/scripts/card-review.mjs');
const AGENT_INSTRUCTIONS = ['AGENTS', 'md'].join('.');
const PHASE_FILE = '.workflow/plans/calc/phase-04.md';
const CAUSE = 'acme tool is not installed';

// The synthetic lint script. It covers existing .mjs files. A line that holds `lint-err <rule> <message>` is an
// error. A line that holds `lint-off <json>` is a `Lint Exception`; one with `line` scope hides the errors of its
// rules on the next line. A file with trailing spaces is unformatted, and `fix` removes them. With `--at <ref>` it
// reads the paths at that commit. `failAt` makes only the calls with `--at` unusable.
function lintScript({ failAt = false } = {}) {
  return `import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const argv = process.argv.slice(2);
const separator = argv.indexOf('--');
const options = argv.slice(1, separator);
const ref = options.includes('--at') ? options[options.indexOf('--at') + 1] : null;

if (${JSON.stringify(failAt)} && ref !== null) {
  console.log(JSON.stringify({ cause: ${JSON.stringify(CAUSE)} }));
  process.exit(1);
}

function textOf(path) {
  if (ref === null) return existsSync(path) ? readFileSync(path, 'utf8') : null;
  const res = spawnSync('git', ['show', ref + ':' + path.replace(/^\\.\\//, '')], { encoding: 'utf8' });
  return res.status === 0 ? res.stdout : null;
}

const files = [];
const errors = [];
const unformatted = [];
const exceptions = [];
for (const file of argv.slice(separator + 1)) {
  let text = file.endsWith('.mjs') ? textOf(file) : null;
  if (text === null) continue;
  if (argv[0] === 'fix') {
    text = text.replace(/[ \\t]+$/gm, '');
    writeFileSync(file, text);
  }
  files.push(file);
  if (/[ \\t]$/m.test(text)) unformatted.push(file);
  let hidden = [];
  text.split('\\n').forEach((line, index) => {
    const off = line.indexOf('lint-off ');
    const found = /lint-err (\\S+) (.*?)\\s*$/.exec(line);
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
console.log(JSON.stringify({ files, errors, unformatted, exceptions, settings: [], cause: null }));
process.exitCode = errors.length + unformatted.length > 0 ? 2 : 0;
`;
}

const err = (rule, message) => `// lint-err ${rule} ${message}`;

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

function phaseText(cards, { added = {}, header = [] } = {}) {
  const head = [
    '# P04 - Totals',
    '',
    '- **Outcome:** a user can read a total',
    '- **Covers:** R1',
    '- **Invariants:** ES modules, zero dependencies.',
    '- **Harness:**',
    '  - run: `node --test --test-reporter=tap`; select `--test-name-pattern="<regex>"`; exclude `--test-skip-pattern="<regex>"`',
    '  - tag: test title starts with `[R1-01]`',
    ...header,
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

// The copy layout: no WORKFLOW_HOME.
function environment() {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  for (const key of Object.keys(env)) {
    if (key.toUpperCase() === 'WORKFLOW_HOME') delete env[key];
  }
  return env;
}

function runScript(cwd, script, args) {
  const res = spawnSync(process.execPath, [script, ...args], { cwd, env: environment(), encoding: 'utf8' });
  const out = (res.stdout ?? '').replace(/\r?\n$/, '');
  return {
    status: res.status,
    stdout: res.stdout,
    lines: out === '' ? [] : out.split(/\r?\n/),
    note: `${args.join(' ')}\nstdout: ${res.stdout}\nstderr: ${res.stderr}`,
  };
}

function writeSetup(repo, { config = true, script = lintScript() } = {}) {
  repo.write(AGENT_INSTRUCTIONS, '# Demo\n\nStack: acme-stack\n');
  if (config) repo.write('lint.workflow.json', '{"addon": "acme-lint"}\n');
  repo.write(
    '.github/skills/acme-lint/SKILL.md',
    '---\nname: acme-lint\ndescription: Synthetic lint add-on.\n---\n\n# acme-lint\n\n- **Lint stack:** acme-stack\n',
  );
  repo.write('.github/skills/acme-lint/scripts/lint-check.mjs', script);
}

// A repository whose HEAD holds `sources` and the Cards that `cards(sha)` returns, with a clean tree. `sha` is an
// earlier commit that holds none of the sources.
function withRepo({ sources = {}, cards = (sha) => [reviewFix(sha)], config, script }, fn) {
  const repo = tempRepo();
  try {
    repo.write('README.md', '# calc\n');
    const sha = repo.commit('base');
    writeSetup(repo, { config, script });
    repo.write('.workflow/plans/calc/plan.md', '# Plan: calc\n\n- Oracle: `tests/acceptance`\n');
    repo.write(PHASE_FILE, phaseText(cards(sha)));
    for (const [path, text] of Object.entries(sources)) repo.write(path, text);
    repo.commit('fixture');
    const readText = (path) => readFileSync(join(repo.dir, path), 'utf8');
    fn({
      repo,
      sha,
      readText,
      phaseNow: () => readText(PHASE_FILE),
      lint: (verb, id = 'S11', ...rest) => runScript(repo.dir, FOCUSED_LINT, [verb, 'calc', 'P04', id, ...rest]),
    });
  } finally {
    repo.cleanup();
  }
}

function assertOutput(res, status, expected, label = '') {
  const note = `${label}\n${res.note}`;
  assert.deepEqual(res.lines, expected, note);
  assert.equal(res.status, status, note);
}

const checked = (count) => `Lint checked: ${count} files`;

test('[R193-48] fix removes the added format miss and reports no old error', () => {
  const total = source('total', { 3: err('complexity', 'complexity 16'), 6: err('complexity', 'complexity 18') });
  withRepo({ sources: { 'src/total.mjs': total } }, (fx) => {
    fx.repo.write('src/total.mjs', total.replace('total1 = 1;', 'total1 = 1;   '));

    assertOutput(fx.lint('fix'), 0, [checked(1)]);
    assert.equal(fx.readText('src/total.mjs'), total, 'the added trailing spaces are gone');
  });
});

// git init sets core.ignorecase=true only on a case-insensitive file system.
function insensitiveDisk() {
  const repo = tempRepo();
  try {
    const res = spawnSync('git', ['config', '--bool', 'core.ignorecase'], { cwd: repo.dir, encoding: 'utf8' });
    return res.stdout.trim() === 'true';
  } finally {
    repo.cleanup();
  }
}

test('[R193-49] the old errors of a file that Files spells in another case count as old', (t) => {
  if (!insensitiveDisk()) {
    t.skip('needs core.ignorecase=true');
    return;
  }
  const total = source('total', THREE);
  const options = { sources: { 'src/total.mjs': total }, cards: (sha) => [reviewFix(sha, 'edit `src/Total.mjs`')] };
  withRepo(options, (fx) => {
    fx.repo.write('src/total.mjs', total.replace('total1 = 1', 'total1 = 2'));

    assertOutput(fx.lint('check'), 0, [checked(1)]);
  });
});

// The plan and phase file of the planning run: the planned Review fix Card S11 and the planned `build` Card S04.
function planningPhase(sha, { fixes = [], header = [] } = {}) {
  const field = fixes.length === 0 ? [] : ['- **Old lint fixes:**', ...fixes.map((text) => `  - ${text}`)];
  const build = { id: 'S04', kind: 'build', files: 'edit `src/api.mjs`', field };
  return phaseText([reviewFix(sha), build], { header });
}

test('[R195-22] card-review asks for no old lint error of the planned Review fix Card', () => {
  const sources = {
    'src/total.mjs': oldErrors('total', 12),
    'src/api.mjs': source('api', { 3: err('no-shadow', 'name is taken'), 7: err('no-unused', 'spare is never used') }),
  };
  withRepo({ sources }, (fx) => {
    fx.repo.write(
      '.workflow/plans/calc/plan.md',
      '# Plan: calc\n\n- Oracle: `tests/acceptance`\n\n## P04 slices\n\n| # | Slice | Status |\n|---|---|---|\n| S11 | Card S11 | planned |\n| S04 | Card S04 | planned |\n',
    );
    fx.repo.write('.workflow/specs/calc-spec.md', '# calc spec\n');
    fx.repo.write(PHASE_FILE, planningPhase(fx.sha));
    fx.repo.commit('plan');

    const old = runScript(fx.repo.dir, CARD_REVIEW, ['old', 'calc', 'P04']);

    const fixes = ['src/api.mjs:3 no-shadow - name is taken', 'src/api.mjs:7 no-unused - spare is never used'];
    const errorLines = fixes.map((text) => `Old lint error: ${text} - edited by S04`);
    assertOutput(old, 0, [...errorLines, 'Old lint checked: 2 errors in 1 files']);

    const header = ['- **Old lint errors:** 2 in 1 files; in Cards: S04 (2); cleanup Cards: none'];
    fx.repo.write(PHASE_FILE, planningPhase(fx.sha, { fixes, header }));

    const ready = runScript(fx.repo.dir, CARD_REVIEW, ['ready', 'calc', 'P04']);

    assert.ok(ready.status === 0 || ready.status === 1, ready.note);
    assert.deepEqual(
      ready.lines.filter((line) => line.startsWith('Old lint errors:')),
      [],
      ready.note,
    );
  });
});

// The lines under `heading`, up to the next heading of the same or a higher level.
function section(path, heading) {
  const all = lines(path);
  const start = all.findIndex((line) => line === heading || line.startsWith(`${heading} `));
  assert.notEqual(start, -1, `${path} lacks the "${heading}" section`);
  const level = heading.indexOf(' ');
  const end = all.findIndex((line, i) => i > start && /^#+ /.test(line) && line.indexOf(' ') <= level);
  return all.slice(start + 1, end === -1 ? all.length : end);
}

function oneLine(where, sectionLines, start) {
  const found = sectionLines.filter((line) => line.startsWith(start));
  assert.equal(found.length, 1, `${where}: expected exactly one line starting "${start}", found ${found.length}`);
  return found[0];
}

const PULL = 'core/skills/pull-work/SKILL.md';
const PLANNER = 'core/skills/work-planner/SKILL.md';
const PHASE_FORMAT = 'core/skills/work-planner/references/PHASE-FORMAT.md';
const ENGINEERS = ['core/agents/junior-engineer.agent.md', 'core/agents/senior-engineer.agent.md'];

test('[R195-23] the skill and agent texts name the Pre-fix mark', () => {
  const old = oneLine(PULL, section(PULL, '## Dispatch'), '- Old lint errors:');
  assert.ok(old.includes('Pre-fix:'), `${PULL}: the - Old lint errors: bullet must name Pre-fix:`);

  for (const path of ENGINEERS) {
    const missed = oneLine(path, lines(path), '- **Missed old lint error:**');
    assert.ok(missed.includes('Pre-fix:'), `${path}: the Missed old lint error line must name Pre-fix:`);
  }

  const schema = section(PHASE_FORMAT, '## Card Schema');
  oneLine(`${PHASE_FORMAT} ## Card Schema`, schema, '- **Pre-fix:**');
  oneLine(`${PHASE_FORMAT} ## Card Schema`, schema, '- **Old lint errors left**');

  for (const heading of ['## Old Lint Errors', '### Revise']) {
    const named = section(PLANNER, heading).some((line) => line.includes('Pre-fix:'));
    assert.ok(named, `${PLANNER} ${heading} must name Pre-fix:`);
  }
});

const recorded = (id, files) => `Lint recorded: ${id} - ${files} files, 0 unplanned`;
const lintChecked = (files) => `- **Lint checked:** ${files} files`;
const left = (count) => `- **Old lint errors left:** ${count}`;

test('[R208-01] record writes the old lint errors that the Card left', () => {
  const cards = (sha) => [reviewFix(sha, 'edit `src/total.mjs`; edit `src/b.mjs`'), plannedFix()];
  // HEAD holds 4 errors in src/total.mjs; the Card removed one, so 3 and 12 are left.
  const sources = { 'src/total.mjs': oldErrors('total', 4), 'src/b.mjs': oldErrors('b', 12) };
  withRepo({ sources, cards }, (fx) => {
    fx.repo.write('src/total.mjs', oldErrors('total', 3));
    const expected = phaseText(cards(fx.sha), { added: { S11: [lintChecked(2), left(15)] } });

    assertOutput(fx.lint('record'), 0, [recorded('S11', 2)]);
    assert.equal(fx.phaseNow(), expected);

    assertOutput(fx.lint('record'), 0, [recorded('S11', 2)]);
    assert.equal(fx.phaseNow(), expected, 'a second run leaves the phase file byte-identical');
  });
});

// `main` holds the plan with P04 open. The Working Branch then completes P04, whose Card S11 carries its lint record.
function withLanding(fn) {
  const repo = tempRepo();
  const git = (...args) => {
    const res = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], {
      cwd: repo.dir,
      encoding: 'utf8',
    });
    assert.equal(res.status, 0, `git ${args.join(' ')}: ${res.stderr}`);
  };
  const plan = (status, next) =>
    [
      '# Plan - calc',
      '',
      '- Spec: [calc-spec.md](../../specs/calc-spec.md)',
      '- Lane: standard',
      `- Next: ${next}`,
      '- Oracle: `tests/acceptance`',
      '',
      '## Phases',
      '',
      '| # | Phase | Status | Covers | Detail |',
      '|---|-------|--------|--------|--------|',
      `| P04 | phase P04 | ${status} | R1 | [phase-04](phase-04.md) |`,
      '',
    ].join('\n');
  try {
    writeSetup(repo);
    repo.write('.workflow/specs/calc-spec.md', '# Behavior Spec - calc\n\n## Requirements\n\n### R1 - a\n');
    repo.write('.workflow/plans/calc/plan.md', plan('planned', 'review P04'));
    repo.write(PHASE_FILE, phaseText([reviewFix('abc1234')]));
    repo.write('src/total.mjs', oldErrors('total', 3));
    const sha = repo.commit('docs: plans');
    git('switch', '-c', 'workflow/calc-p04');
    repo.write('.workflow/plans/calc/plan.md', plan('completed', 'plan P05'));
    repo.write(PHASE_FILE, phaseText([reviewFix(sha)], { added: { S11: [lintChecked(1), left(15)] } }));
    repo.write('src/total.mjs', oldErrors('total', 3).replace('total8 = 1', 'total8 = 2'));
    repo.commit('feat(calc): complete the phase');
    fn(repo);
  } finally {
    repo.cleanup();
  }
}

test('[R208-05] the Lint record bullet names the count, and Branch Landing does not show it', () => {
  const bullet = oneLine(PULL, section(PULL, '## Dispatch'), '- Lint record:');
  assert.ok(bullet.includes('Old lint errors left'), `${PULL}: the - Lint record: bullet must name the field`);

  withLanding((repo) => {
    const res = runScript(repo.dir, LANDING_LINT, []);

    assert.equal(res.status, 0, res.note);
    assert.ok(
      res.lines.some((line) => line.startsWith('Lint: Cards checked 1;')),
      res.note,
    );
    assert.deepEqual(
      res.lines.filter((line) => line.includes('15') || line.includes('Old lint errors left')),
      [],
      res.note,
    );
  });
});

test('[Q-no-forced-cleanup-in-a-fix] the lint command of the Done when passes over 29 old errors', () => {
  const total = oldErrors('total', 12);
  const sources = {
    'src/total.mjs': total,
    'src/b.mjs': oldErrors('b', 17),
    'tests/total.test.mjs': "import { test } from 'node:test';\ntest('[R1-01] total', () => {});\n",
  };
  const cards = (sha) => [reviewFix(sha, 'edit `src/total.mjs`; edit `src/b.mjs`')];
  withRepo({ sources, cards }, (fx) => {
    const args = ['tap', '--card', 'calc', 'P04', 'S11', '--engineer', 'senior'];
    const printed = runScript(fx.repo.dir, DONE_WHEN, args);
    assert.equal(printed.status, 0, printed.note);
    const command = /^node (.+focused-lint\.mjs['"]?) (check calc P04 S11 --engineer senior)$/.exec(
      printed.lines.at(-1) ?? '',
    );
    assert.ok(command, printed.note);
    const script = resolve(fx.repo.dir, command[1].replace(/^(['"])(.*)\1$/, '$2'));
    assert.equal(script, resolve(FOCUSED_LINT), printed.note);
    assert.ok(existsSync(script), printed.note);
    const lintCommand = () => runScript(fx.repo.dir, script, command[2].split(' '));

    assertOutput(lintCommand(), 0, [checked(2)], 'before any change');

    fx.repo.write('src/total.mjs', total.replace('total14 = 1', 'total14 = 2'));

    assertOutput(lintCommand(), 0, [checked(2)], 'after a one-line change');
  });
});
