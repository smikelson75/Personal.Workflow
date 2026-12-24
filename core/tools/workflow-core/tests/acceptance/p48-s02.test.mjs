import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = join(repoRoot, 'core/skills/pull-work/scripts/landing-lint.mjs');
const AGENT_INSTRUCTIONS = ['AGENTS', 'md'].join('.');
const BRANCH = 'workflow/calc-p04';
const CAUSE = 'acme tool is not installed';
const CLEANUP = 'cleanup - old lint errors in src/legacy.mjs';

// The synthetic lint script: it covers existing .mjs files and reports each line that holds `lint-off` as a
// `Lint Exception` with the scope, rules, reason, and until written on that line. With `--at <ref>` it reads the
// paths at that commit. It records each call in `logPath`, outside the repository.
function lintScript(logPath) {
  return `import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';

const argv = process.argv.slice(2);
appendFileSync(${JSON.stringify(logPath)}, JSON.stringify({ argv }) + '\\n');

const separator = argv.indexOf('--');
const options = argv.slice(1, separator);
const ref = options.includes('--at') ? options[options.indexOf('--at') + 1] : null;

function textOf(path) {
  if (ref === null) return existsSync(path) ? readFileSync(path, 'utf8') : null;
  const res = spawnSync('git', ['show', ref + ':' + path.replace(/^\\.\\//, '')], { encoding: 'utf8' });
  return res.status === 0 ? res.stdout : null;
}

const files = [];
const exceptions = [];
for (const file of argv.slice(separator + 1)) {
  const text = file.endsWith('.mjs') ? textOf(file) : null;
  if (text === null) continue;
  files.push(file);
  text.split('\\n').forEach((line, index) => {
    const at = line.indexOf('lint-off ');
    if (at === -1) return;
    const { scope, rules, reason, until } = JSON.parse(line.slice(at + 'lint-off '.length));
    exceptions.push({ file, line: index + 1, scope, rules, reason, until });
  });
}
console.log(JSON.stringify({ files, errors: [], unformatted: [], exceptions, settings: [], cause: null }));
`;
}

// The synthetic lint script whose tool is missing: exit 1 with a cause.
function brokenScript(logPath) {
  return `import { appendFileSync } from 'node:fs';

appendFileSync(${JSON.stringify(logPath)}, JSON.stringify({ argv: process.argv.slice(2) }) + '\\n');
console.log(JSON.stringify({ cause: ${JSON.stringify(CAUSE)} }));
process.exitCode = 1;
`;
}

const off = (rules, { scope = 'line', reason = 'callback API fixes the name', until = null } = {}) =>
  `// lint-off ${JSON.stringify({ scope, rules, reason, until })}`;

// A module of `count` lines; `at` maps a line number to the text of that line.
function source(name, at = {}, count = 12) {
  const lines = Array.from({ length: count }, (_, index) => at[index + 1] ?? `export const ${name}${index + 1} = 1;`);
  return `${lines.join('\n')}\n`;
}

// One Card. `checked`, `unplanned`, and `stops` are the lint facts, as `focused-lint.mjs record` writes them.
function card(
  id,
  { kind = 'build', restores, adds = [], acceptance, files = 'edit `src/total.mjs`', checked, unplanned = [], stops },
) {
  return { id, kind, restores, adds, acceptance, files, checked, unplanned, stops };
}

// With `recorded` false the Card is as planned, before any lint fact was written.
function cardText(c, recorded) {
  const tests = c.acceptance ?? [`tests/acceptance/p04-${c.id.toLowerCase()}.test.mjs`];
  const lines = [
    `## ${c.id} - Card ${c.id}`,
    '',
    `- **Kind:** ${c.kind}`,
    ...(c.restores === undefined ? [] : [`- **Restores:** ${c.restores}`]),
    `- **Goal:** the work of Card ${c.id}.`,
    '- **Depends on:** none',
    '- **Tier:** junior - one small module',
    `- **Acceptance tests:** ${tests.map((path) => `\`${path}\``).join('; ')}`,
    `- **Files:** ${c.files}`,
    ...(c.adds.length === 0 ? [] : ['- **Lint exceptions:**', ...c.adds.map((line) => `  - ${line}`)]),
    '- **Done when:** `node --test` exits 0',
  ];
  if (recorded && c.checked !== undefined) {
    lines.push(`- **Lint checked:** ${c.checked} files`, ...c.unplanned.map((line) => `  - unplanned ${line}`));
  }
  if (recorded && c.stops !== undefined) lines.push(`- **Lint stops:** ${c.stops}`);
  return lines.join('\n');
}

const phaseText = (phase, cards, recorded) =>
  `# ${phase} - Totals\n\n- **Outcome:** a user can read a total\n- **Covers:** R1\n\n${cards
    .map((c) => cardText(c, recorded))
    .join('\n\n')}\n`;

function planText(slug, rows) {
  const nn = (id) => id.slice(1);
  const last = Number(nn(rows.at(-1)[0]));
  return [
    `# Plan - ${slug}`,
    '',
    `- Spec: [${slug}-spec.md](../../specs/${slug}-spec.md)`,
    '- Lane: standard',
    `- Next: plan P${String(last + 1).padStart(2, '0')}`,
    '- Oracle: `tests/acceptance`',
    '',
    '## Phases',
    '',
    '| # | Phase | Status | Covers | Detail |',
    '|---|-------|--------|--------|--------|',
    ...rows.map(([id, status]) => `| ${id} | phase ${id} | ${status} | R1 | [phase-${nn(id)}](phase-${nn(id)}.md) |`),
    '',
  ].join('\n');
}

const phasePath = (slug, phase) => `.workflow/plans/${slug}/phase-${phase.slice(1)}.md`;

function git(repo, ...args) {
  const res = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], {
    cwd: repo.dir,
    encoding: 'utf8',
  });
  if (res.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout.trim();
}

// `main` holds the Lint Config, the add-on, each Product's plan and phase files, and `sources`. The Working Branch
// then completes the Phases of `completed`, writes their lint facts, and writes `changes`, all committed.
// `earlier` Phases are already completed on `main`.
function withRepo(
  { completed, earlier = [], sources = {}, changes = {}, config = true, script = lintScript },
  fn,
) {
  const repo = tempRepo();
  const outside = mkdtempSync(join(tmpdir(), 'wfcore-lint-'));
  const logPath = join(outside, 'calls.jsonl');
  try {
    if (config) repo.write('lint.workflow.json', '{"addon": "acme-lint"}\n');
    repo.write(AGENT_INSTRUCTIONS, '# Demo\n\nStack: acme-stack\n');
    repo.write(
      '.github/skills/acme-lint/SKILL.md',
      '---\nname: acme-lint\ndescription: Synthetic lint add-on.\n---\n\n# acme-lint\n\n- **Lint stack:** acme-stack\n',
    );
    repo.write('.github/skills/acme-lint/scripts/lint-check.mjs', script(logPath));

    const slugs = [...new Set(completed.map((p) => p.slug))];
    const rows = (slug, status) => [
      ...earlier.filter((p) => p.slug === slug).map((p) => [p.phase, 'completed']),
      ...completed.filter((p) => p.slug === slug).map((p) => [p.phase, status]),
    ];
    for (const slug of slugs) {
      repo.write(`.workflow/specs/${slug}-spec.md`, `# Behavior Spec - ${slug}\n\n## Requirements\n\n### R1 - a\n`);
      repo.write(`.workflow/plans/${slug}/plan.md`, planText(slug, rows(slug, 'planned')));
    }
    for (const p of earlier) repo.write(phasePath(p.slug, p.phase), phaseText(p.phase, p.cards, true));
    for (const p of completed) repo.write(phasePath(p.slug, p.phase), phaseText(p.phase, p.cards, false));
    for (const [path, text] of Object.entries(sources)) repo.write(path, text);
    repo.commit('docs: plans');

    git(repo, 'switch', '-c', BRANCH);
    for (const slug of slugs) repo.write(`.workflow/plans/${slug}/plan.md`, planText(slug, rows(slug, 'completed')));
    for (const p of completed) repo.write(phasePath(p.slug, p.phase), phaseText(p.phase, p.cards, true));
    for (const [path, text] of Object.entries(changes)) repo.write(path, text);
    repo.commit('feat(calc): complete the phase');

    fn({
      repo,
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

// The copy layout: no WORKFLOW_HOME.
function environment() {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  for (const key of Object.keys(env)) {
    if (key.toUpperCase() === 'WORKFLOW_HOME') delete env[key];
  }
  return env;
}

function landingLint({ repo }, ...args) {
  const res = spawnSync(process.execPath, [SCRIPT, ...args], { cwd: repo.dir, env: environment(), encoding: 'utf8' });
  const out = (res.stdout ?? '').replace(/\r?\n$/, '');
  return {
    status: res.status,
    stdout: res.stdout,
    stderr: res.stderr,
    lines: out === '' ? [] : out.split(/\r?\n/),
    note: `stdout: ${res.stdout}\nstderr: ${res.stderr}`,
  };
}

function assertPrints(res, lines) {
  assert.equal(res.status, 0, res.note);
  assert.deepEqual(res.lines, lines, res.note);
}

const countLine = (checked, escalations, exceptions, unplanned, cleanup) =>
  `Lint: Cards checked ${checked}; escalations ${escalations}; Lint Exceptions ${exceptions} (${unplanned} unplanned); cleanup Cards ${cleanup}`;

const calcP04 = (cards) => ({ slug: 'calc', phase: 'P04', cards });

test('[R200-06] the count line and each unplanned exception are printed, and no file changes', () => {
  const cards = [
    card('S01', { kind: 'fix', restores: CLEANUP, files: 'edit `src/legacy.mjs`', checked: 1 }),
    card('S02', { adds: ['add src/total.mjs - max-depth - function - parser'], checked: 1 }),
    card('S03', { checked: 1, stops: 1 }),
    card('S04', {
      files: 'edit `src/api.mjs`',
      checked: 1,
      unplanned: ['`src/api.mjs` - no-shadow - line - callback API fixes the name'],
    }),
    card('S05', { kind: 'fix', restores: 'R1-01 - the total is wrong', checked: 1 }),
    card('S06', { files: 'edit `docs/use.md`' }),
  ];
  const sources = { 'src/total.mjs': source('total'), 'src/api.mjs': source('api'), 'src/legacy.mjs': source('legacy') };
  const changes = {
    'src/total.mjs': source('total', { 3: off(['max-depth'], { scope: 'function', reason: 'parser' }) }),
    'src/api.mjs': source('api', { 7: off(['no-shadow'], { reason: 'callback API fixes the name' }) }),
    'src/legacy.mjs': source('legacy', { 2: 'export const legacy2 = 2;' }),
    'docs/use.md': 'Use it.\n',
  };
  withRepo({ completed: [calcP04(cards)], sources, changes }, (fx) => {
    const expected = [countLine(5, 1, 2, 1, 1), '- src/api.mjs:7 - no-shadow - callback API fixes the name'];

    for (const run of ['first run', 'second run']) {
      const res = landingLint(fx);
      assert.equal(res.status, 0, `${run}\n${res.note}`);
      assert.deepEqual(res.lines, expected, `${run}\n${res.note}`);
      assert.equal(git(fx.repo, 'status', '--porcelain'), '', run);
    }
  });
});

test('[R200-07] a Phase with no lint event prints only the count line with zeros', () => {
  const cards = [card('S01', { checked: 1 }), card('S02', { checked: 1 }), card('S03', { checked: 1 })];
  const sources = { 'src/total.mjs': source('total') };
  const changes = { 'src/total.mjs': source('total', { 2: 'export const total2 = 2;' }) };
  withRepo({ completed: [calcP04(cards)], sources, changes }, (fx) => {
    assertPrints(landingLint(fx), [countLine(3, 0, 0, 0, 0)]);
  });
});

test('[R200-08] the counts sum the Phases completed on the branch of every modified Product', () => {
  const calc = calcP04([card('S01', { checked: 1, stops: 1 }), card('S02', { checked: 1 })]);
  const ledger = {
    slug: 'ledger',
    phase: 'P02',
    cards: [card('S01', { files: 'edit `src/ledger.mjs`', checked: 1, stops: 2 })],
  };
  const onMain = {
    slug: 'calc',
    phase: 'P03',
    cards: ['S01', 'S02', 'S03', 'S04'].map((id) => card(id, { checked: 1 })),
  };
  const sources = { 'src/total.mjs': source('total'), 'src/ledger.mjs': source('ledger') };
  const changes = {
    'src/total.mjs': source('total', { 2: 'export const total2 = 2;' }),
    'src/ledger.mjs': source('ledger', { 2: 'export const ledger2 = 2;' }),
  };
  withRepo({ completed: [calc, ledger], earlier: [onMain], sources, changes }, (fx) => {
    assertPrints(landingLint(fx), [countLine(3, 3, 0, 0, 0)]);
  });
});

test('[R200-09] a moved, a removed, and an acceptance-folder exception are not counted', () => {
  const folder = 'tests/acceptance/fixtures/p04-s02/';
  const cards = [
    card('S01', { files: 'edit `src/total.mjs`; edit `src/api.mjs`', checked: 2 }),
    card('S02', { acceptance: ['tests/acceptance/p04-s02.test.mjs', folder], checked: 1 }),
  ];
  const comment = off(['no-shadow']);
  const sources = { 'src/total.mjs': source('total', { 3: comment }), 'src/api.mjs': source('api') };
  const changes = {
    'src/total.mjs': source('total', { 9: comment }),
    'src/api.mjs': source('api', { 4: off(['no-shadow'], { reason: 'short lived' }) }),
    [`${folder}case.mjs`]: source('fixture', { 2: off(['max-depth'], { reason: 'fixture input' }) }),
  };
  withRepo({ completed: [calcP04(cards)], sources, changes }, (fx) => {
    fx.repo.write('src/api.mjs', source('api', { 6: 'export const api6 = 2;' }));
    fx.repo.commit('fix(calc): drop the exception');

    assertPrints(landingLint(fx), [countLine(2, 0, 0, 0, 0)]);
  });
});

test('[R200-10] an add line plans an exception except the one a record names, in file and line order', () => {
  const cards = [
    card('S02', { adds: ['add src/total.mjs - no-shadow - line - x'], checked: 1 }),
    card('S03', { checked: 1, unplanned: ['`src/total.mjs` - no-shadow - line - added late'] }),
  ];
  const sources = { 'src/total.mjs': source('total'), 'src/api.mjs': source('api') };
  const planned = off(['no-shadow'], { reason: 'planned one' });
  const changes = {
    'src/total.mjs': source('total', { 9: planned, 10: off(['no-shadow'], { reason: 'added late' }) }),
    'src/api.mjs': source('api', {
      2: off(['no-shadow'], { reason: 'api two' }),
      10: off(['no-shadow'], { reason: 'api ten' }),
    }),
  };
  withRepo({ completed: [calcP04(cards)], sources, changes }, (fx) => {
    const api = ['- src/api.mjs:2 - no-shadow - api two', '- src/api.mjs:10 - no-shadow - api ten'];

    assertPrints(landingLint(fx), [countLine(2, 0, 4, 3, 0), ...api, '- src/total.mjs:10 - no-shadow - added late']);

    fx.repo.write('src/total.mjs', source('total', { 9: planned }));
    fx.repo.commit('fix(calc): remove the late exception');

    assertPrints(landingLint(fx), [countLine(2, 0, 3, 2, 0), ...api]);
  });
});

test('[R200-11] no Lint Config prints nothing, a failed lint script is reported, and an argument is refused', () => {
  const fixture = {
    completed: [calcP04([card('S01', { checked: 1 })])],
    sources: { 'src/total.mjs': source('total') },
    changes: { 'src/total.mjs': source('total', { 5: off(['no-shadow']) }) },
  };

  withRepo({ ...fixture, config: false }, (fx) => {
    const res = landingLint(fx);
    assert.equal(res.status, 0, res.note);
    assert.equal(res.stdout, '', res.note);
    assert.deepEqual(fx.calls(), [], res.note);
  });

  withRepo({ ...fixture, script: brokenScript }, (fx) => {
    assertPrints(landingLint(fx), [`Lint: not available - ${CAUSE}`]);
  });

  withRepo(fixture, (fx) => {
    const res = landingLint(fx, 'calc');
    assert.equal(res.status, 2, res.note);
    assert.ok(
      res.stderr.split(/\r?\n/).some((line) => line.startsWith('usage: node landing-lint.mjs')),
      res.note,
    );
  });
});

// `file` and every file it imports by a relative path, directly or through another file, with each one's imports.
function importGraph(file, seen = new Map()) {
  if (seen.has(file)) return seen;
  const text = readFileSync(file, 'utf8');
  const specifiers = [
    ...text.matchAll(/^[ \t]*(?:import|export)\b(?:[^'";]*?\bfrom)?\s*['"]([^'"]+)['"]/gm),
    ...text.matchAll(/\bimport\s*\(\s*['"]([^'"]+)['"]/g),
  ].map((match) => match[1]);
  seen.set(file, { text, specifiers });
  for (const specifier of specifiers) {
    if (specifier.startsWith('.')) importGraph(resolve(dirname(file), specifier), seen);
  }
  return seen;
}

test('[Q-lint-costs-no-tokens-of-its-own-landing] the landing script and its imports reach no network', () => {
  assert.ok(existsSync(SCRIPT), `${SCRIPT} is missing`);
  const network = /^(?:node:)?(?:http|https|http2|net|tls|dgram)$/;
  for (const [file, { text, specifiers }] of importGraph(SCRIPT)) {
    assert.deepEqual(
      specifiers.filter((specifier) => network.test(specifier)),
      [],
      `${file} imports a network module`,
    );
    assert.doesNotMatch(text, /\bfetch\(/, `${file} calls fetch`);
  }
});
