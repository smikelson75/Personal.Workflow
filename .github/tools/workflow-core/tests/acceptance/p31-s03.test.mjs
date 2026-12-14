import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { repoRoot } from '../../support/harness.mjs';

const CORE = '.github/skills/pull-work/scripts/oracle-edit-core.mjs';
const UNIT = 'tests/unit/oracle-edit.test.mjs';
const CLI = 'tests/cli/oracle-edit-cli.test.mjs';
const CLI_OLD = [
  'tests/unit/oracle-edit-cli.test.mjs',
  'tests/integration/oracle-edit-cli.test.mjs',
];
const DIRECT_RUN = 'importing the library does not run the command line';
const SHELLS = ['landing-audit.mjs', 'oracle-edit.mjs', 'review-scope.mjs'];
const BANNED = [
  'child_process',
  'fs',
  'fs/promises',
  'net',
  'http',
  'https',
];

const UNIT_TITLES = [
  "parseCard reads one Card, with folder paths and the Adds list",
  "parseCard does not borrow fields from another Card",
  "parseDiff numbers removed lines by the old file and added lines by the new file",
  "parseDiff keeps the path of a deleted file",
  "findMisses orders by path then line, with ID misses last",
  "findMisses reports an empty Adds",
  "findMisses accepts a changed path under a Card folder but not a sibling with the same prefix",
  "findMisses in fixture scope flags only lines matching the assert regex",
  "parseCard starts a Card only at a second-level heading and strips backticks from Adds",
  "parseDiff reads multi-digit hunk ranges and keeps following file headers out of the hunk",
  "parseDiff reads a hunk header only at the start of a line",
  "parseDiff does not read the no-newline marker as an added line",
  "parseDiff takes the sign of a hunk line from its own prefix",
  "parseDiff strips quotes and line endings from headers but keeps a carriage return inside a line",
  "parseDiff attributes a hunk with no file header to no file",
  "parseDiff keeps a double quote that is part of a file name holding a line separator",
  "parseDiff spans a U+2028 inside a quoted header and decodes a \\t escape",
  "parseDiff decodes every C-style escape git writes in a quoted header",
  "parseDiff treats a header as quoted only when the quotes wrap the whole of it",
  "findMisses accepts new cases tagged with Adds IDs",
  "findMisses orders paths whichever order they arrive in",
  "findMisses accepts a path under any of several Card paths, or equal to one"
];

const CLI_TITLES = [
  "wrong arguments print usage and exit 2",
  "a missing plan, phase file, or Card stops with exit 3",
  "only a fixture or regression test-fix Card is checked",
  "a plan without an Oracle line of its own stops",
  "the latest phase file is read, and look-alike names are ignored",
  "the latest phase file is read whatever order the folder lists its files in",
  "a fixture Card without an assert line in the phase header is an error, not a pass",
  "a fixture edit passes until an assert line changes",
  "untracked files are read line by line, with or without a final newline",
  "a regression edit passes with a new case for every Adds ID and no assert line",
  "a regression edit reports outside changes, removed lines, stray tags, and missing cases",
  "a regression edit with two nearby added cases passes under a local diff.interHunkContext",
  "a Card with no Acceptance tests diffs no file",
  "the lane and the lock line decide which commit the edit is compared with",
  "a git failure exits 1 and reports the reason git gave"
];

// Titles of the test() calls in a suite, read by regex over the source.
const titlesOf = (text) => {
  const out = [];
  const re = /^\s*test\(\s*(['"])((?:\\.|(?!\1)[^\\])*)\1/gm;
  let m;
  while ((m = re.exec(text))) out.push(m[2].replace(/\\(['"\\])/g, '$1'));
  return out;
};

// Source with comments removed, so prose in a comment is not read as code.
const code = (text) =>
  text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/(\s)\/\/\s.*$/gm, '$1');

// Every module specifier the source names: static import, export ... from, dynamic import().
const specifiers = (src) => {
  const out = [];
  const re = /\b(?:import|export)\b[^'"`;]*?\bfrom\s*(['"])([^'"]+)\1|\bimport\s*(['"])([^'"]+)\3|\bimport\s*\(\s*(['"`])([^'"`]+)\5\s*\)/g;
  let m;
  while ((m = re.exec(src))) out.push(m[2] ?? m[4] ?? m[6]);
  return out;
};

const bare = (spec) => spec.replace(/^node:/, '');
const base = (spec) => spec.split('/').pop();
const isBannedModule = (spec) => BANNED.includes(bare(spec));
const isShellSpec = (spec) => SHELLS.includes(base(spec));
// A shell path named in any form: a specifier, new URL(...), or a command string.
const namesOracleEditShell = (src) => /oracle-edit\.mjs/.test(src);

const readIf = (root, rel) => (existsSync(join(root, rel)) ? readFileSync(join(root, rel), 'utf8') : null);

// The R168 check for oracle-edit over a root folder. Returns one violation string per fault.
function checkR168(root, parts = ['core', 'cli', 'unit']) {
  const out = [];
  if (parts.includes('core')) {
    const text = readIf(root, CORE);
    if (text === null) {
      out.push(`${CORE}: missing`);
    } else {
      const src = code(text);
      for (const spec of specifiers(src)) {
        if (isBannedModule(spec)) out.push(`${CORE}: imports ${spec}`);
        if (isShellSpec(spec)) out.push(`${CORE}: imports the CLI shell ${spec}`);
      }
      if (/(?<![.\w$'"`])process\s*[.[]/.test(src) || /(?<![.\w$'"`])process\s*(?:[,;)=]|$)/m.test(src)) {
        out.push(`${CORE}: uses the process global`);
      }
    }
  }
  if (parts.includes('cli')) {
    for (const old of CLI_OLD) {
      if (existsSync(join(root, old))) out.push(`${old}: oracle-edit-cli.test.mjs must live under tests/cli/`);
    }
    const text = readIf(root, CLI);
    if (text === null) {
      out.push(`${CLI}: missing`);
    } else {
      const have = titlesOf(text);
      for (const title of [...CLI_TITLES, DIRECT_RUN]) {
        if (!have.includes(title)) out.push(`${CLI}: missing title "${title}"`);
      }
    }
  }
  if (parts.includes('unit')) {
    const text = readIf(root, UNIT);
    if (text === null) {
      out.push(`${UNIT}: missing`);
    } else {
      const src = code(text);
      const specs = specifiers(src);
      if (!specs.some((s) => base(s) === 'oracle-edit-core.mjs')) out.push(`${UNIT}: does not import oracle-edit-core.mjs`);
      if (namesOracleEditShell(src)) out.push(`${UNIT}: names oracle-edit.mjs`);
      if (specs.some((s) => bare(s) === 'child_process') || /child_process/.test(src)) {
        out.push(`${UNIT}: imports node:child_process`);
      }
      const have = titlesOf(text);
      for (const title of UNIT_TITLES) {
        if (!have.includes(title)) out.push(`${UNIT}: missing title "${title}"`);
      }
    }
  }
  return out;
}

// Temp folder holding only the given files.
const withFiles = (files, fn) => {
  const dir = mkdtempSync(join(tmpdir(), 'p31-s03-'));
  try {
    for (const [rel, text] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, rel)), { recursive: true });
      writeFileSync(join(dir, rel), text);
    }
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

const q = JSON.stringify;
const titleCases = (titles) => titles.map((t) => `test(${q(t)}, () => {});`).join('\n');
const VALID_CORE = "export const parseCard = () => 1;\nexport const parseDiff = () => 2;\nexport const findMisses = () => 3;\n";
const VALID_CLI = `import { test } from 'node:test';\n${titleCases([...CLI_TITLES, DIRECT_RUN])}\n`;
const validUnit = (extra = '') =>
  `import { test } from 'node:test';\nimport { parseCard } from '../../.github/skills/pull-work/scripts/oracle-edit-core.mjs';\n${extra}\n${titleCases(UNIT_TITLES)}\n`;

test('[R168-04] the oracle-edit core imports no listed module, no process global, and no CLI shell', () => {
  assert.deepEqual(checkR168(repoRoot, ['core']), []);
  assert.equal(titlesOf("test('a', () => {});\ntest(\"b\", () => {});").join(','), 'a,b');

  withFiles({ [CORE]: VALID_CORE }, (dir) => assert.deepEqual(checkR168(dir, ['core']), []));
  const faulty = `import { execFileSync } from 'node:child_process';\n${VALID_CORE}`;
  withFiles({ [CORE]: faulty }, (dir) => {
    const found = checkR168(dir, ['core']);
    assert.ok(found.length > 0, 'a core importing node:child_process must fail the check');
    assert.ok(found.every((v) => v.includes('oracle-edit-core.mjs')), found.join('\n'));
  });
});

test('[R168-05] the oracle-edit CLI suite lives in tests/cli with its 15 earlier titles and the direct-run test', () => {
  assert.equal(CLI_TITLES.length, 15);
  assert.deepEqual(checkR168(repoRoot, ['cli']), []);

  withFiles({ [CLI]: VALID_CLI }, (dir) => assert.deepEqual(checkR168(dir, ['cli']), []));
  withFiles({ 'tests/integration/oracle-edit-cli.test.mjs': VALID_CLI }, (dir) => {
    const found = checkR168(dir, ['cli']);
    assert.ok(found.some((v) => v.includes('oracle-edit-cli.test.mjs')), found.join('\n'));
    assert.ok(found.some((v) => v.startsWith('tests/integration/oracle-edit-cli.test.mjs')), found.join('\n'));
  });
});

test('[R168-06] the oracle-edit unit suite imports only the core, names no shell, and keeps its 22 other titles', () => {
  assert.equal(UNIT_TITLES.length, 22);
  assert.deepEqual(checkR168(repoRoot, ['unit']), []);

  withFiles({ [UNIT]: validUnit() }, (dir) => assert.deepEqual(checkR168(dir, ['unit']), []));
  const fault = "const shell = new URL('../../.github/skills/pull-work/scripts/oracle-edit.mjs', import.meta.url);";
  withFiles({ [UNIT]: validUnit(fault) }, (dir) => {
    const found = checkR168(dir, ['unit']);
    assert.ok(found.length > 0, 'a unit suite naming the shell must fail the check');
    assert.ok(found.every((v) => v.includes('tests/unit/oracle-edit.test.mjs')), found.join('\n'));
  });
});
