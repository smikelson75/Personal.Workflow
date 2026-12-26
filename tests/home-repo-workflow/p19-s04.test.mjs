import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lstatSync, symlinkSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { repoRoot, tempRepo } from '../../core/tools/workflow-core/support/harness.mjs';

const LINT = 'language-addons/node-esm/eslint-node-esm/scripts/lint-check.mjs';
const BASELINE = `import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import prettier from 'eslint-config-prettier/flat';
import sonarjs from 'eslint-plugin-sonarjs';
import globals from 'globals';

export default defineConfig([
  globalIgnores(['dist/', 'coverage/', 'reports/', '.stryker-tmp/', '.github/skills/', '.agents/', '.worktrees/', '.claude/']),
  {
    files: ['**/*.{js,mjs,cjs}'],
    extends: [js.configs.recommended],
    plugins: { sonarjs },
    languageOptions: { globals: globals.node },
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    rules: {
      eqeqeq: ['error', 'smart'],
      'no-var': 'error',
      'prefer-const': 'error',
      'object-shorthand': 'error',
      'no-shadow': 'error',
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' }],
      'max-depth': ['error', 4],
      'max-params': ['error', 4],
      'sonarjs/cognitive-complexity': ['error', 15],
      'sonarjs/no-identical-functions': 'error',
      'sonarjs/no-duplicated-branches': 'error',
      'sonarjs/no-all-duplicated-branches': 'error',
      'sonarjs/no-collapsible-if': 'error',
      'sonarjs/no-nested-conditional': 'error',
      'sonarjs/no-redundant-boolean': 'error',
    },
  },
  {
    files: ['**/tests/**/*.{js,mjs,cjs}', '**/*.test.{js,mjs,cjs}'],
    rules: {
      'max-depth': 'off',
      'max-params': 'off',
      'sonarjs/cognitive-complexity': 'off',
      'sonarjs/no-identical-functions': 'off',
    },
  },
  // EXTRA
  prettier,
]);
`;

// A committed repository with the baseline settings and a link to this repository's packages.
// `extra` is config text placed before the last entry of eslint.config.mjs.
function setUpRepo({ files = {}, extra = '', link = true } = {}) {
  const repo = tempRepo();
  repo.write('package.json', '{ "name": "acme", "private": true }\n');
  repo.write('.gitignore', '/node_modules\n');
  repo.write('eslint.config.mjs', BASELINE.replace('  // EXTRA\n', () => extra));
  repo.write('.prettierrc.json', '{}\n');
  for (const [rel, text] of Object.entries(files)) repo.write(rel, text);
  if (link) symlinkSync(join(repoRoot, 'node_modules'), join(repo.dir, 'node_modules'), 'junction');
  repo.commit('init');
  return repo;
}

// Removes the link itself first, so the cleanup can never reach the linked packages.
function dropRepo(repo) {
  const link = join(repo.dir, 'node_modules');
  if (lstatSync(link, { throwIfNoEntry: false })?.isSymbolicLink()) unlinkSync(link);
  repo.cleanup();
}

// Runs the lint script; `json` is its one standard output line, or null when that is not one JSON line.
function lint(repo, args) {
  const res = repo.run(LINT, args);
  const out = res.stdout.split(/\r?\n/).filter((l) => l !== '');
  let json = null;
  try {
    json = out.length === 1 ? JSON.parse(out[0]) : null;
  } catch {
    json = null;
  }
  return { ...res, json };
}

// Fixtures: the files of each scenario's repository, in the order they are given to `check`.
const lines = (...parts) => `${parts.join('\n')}\n`;

const FILE_DISABLE = {
  'src/legacy.mjs': lines(
    '/* eslint-disable max-depth -- until 2027-03-31: parser rewrite */',
    'export function depth(a) {',
    '  if (a > 0) {',
    '    a -= 1;',
    '    if (a > 1) {',
    '      a -= 1;',
    '      if (a > 2) {',
    '        a -= 1;',
    '        if (a > 3) {',
    '          a -= 1;',
    '          if (a > 4) {',
    '            return a;',
    '          }',
    '        }',
    '      }',
    '    }',
    '  }',
    '  return 0;',
    '}',
  ),
};

const NEXT_LINE = {
  'src/next.mjs': lines('// eslint-disable-next-line', 'var count = 1;', 'export { count };'),
};

const MATRIX = 'export const matrix = [1,0, 0,1];';
const FORMAT_REASON = {
  'src/tight.mjs': lines('// format: matrix layout', '// prettier-ignore', MATRIX),
  'src/gap.mjs': lines('// format: matrix layout', '', '// prettier-ignore', MATRIX),
};

const OFF = '/* eslint-disable no-var, no-empty */';
const BODY = ['  var total = list.length;', '  if (total) {', '  }'];
const plain = (name) => [`export function ${name}(list) {`, ...BODY, '  return total;', '}'];
const enclosed = (name, enable) => [
  `export function ${name}(list) {`,
  `  ${OFF}`,
  ...BODY,
  `  ${enable}`,
  '  return total;',
  '}',
];
const CLOSED_BLOCKS = {
  'src/inside.mjs': lines(...enclosed('inside', '/* eslint-enable */')),
  'src/around.mjs': lines(OFF, ...plain('around'), '/* eslint-enable */'),
  'src/two.mjs': lines(OFF, ...plain('first'), '', 'export function second(map) {', '  var size = map.size;', '  if (size) {', '  }', '  return [size];', '}', '/* eslint-enable */'),
  'src/partly.mjs': lines(...enclosed('partly', '/* eslint-enable no-var */')),
};

const SETTING_COMMENTS = {
  'src/settings.mjs': lines(
    '/* eslint no-var: "error" -- strict here */',
    '/* global zed */',
    '/* exported k */',
    'export const k = zed;',
  ),
};

const NOT_EXCEPTIONS = {
  'src/text.mjs': lines('export const s = "/* eslint-disable */";'),
  'src/line.mjs': lines('// eslint-disable no-var', 'export const a = 1;'),
  'src/broken.mjs': lines('/* eslint-disable */', 'export const = ;'),
};

const IGNORED_SCOPES = {
  'src/whole.mjs': lines('// prettier-ignore', 'export function pad( a ) {', '  return a;', '}'),
  'src/nested.mjs': lines(
    'export function grid() {',
    '  // prettier-ignore',
    '  const cells = [',
    '    1,0, 0,1,',
    '  ];',
    '  return cells;',
    '}',
  ),
  'src/top.mjs': lines('// prettier-ignore', 'export const cells = [', '  1,0, 0,1,', '];'),
};

const DATES = {
  'src/never.mjs': lines('var late = 1; // eslint-disable-line no-var -- until 2027-02-30: later', 'export { late };'),
  'src/dated.mjs': lines('/* eslint-disable no-var -- until 2027-03-31 */', 'var soon = 1;', 'export { soon };'),
};

// Tests
const entry = (file, line, scope, rules, reason = null, until = null) => ({ file, line, scope, rules, reason, until });
const fieldsOf = (e) => entry(e.file, e.line, e.scope, e.rules, e.reason, e.until);

// Runs one `check` over every file of the fixture, in one committed set-up repository.
function check(files) {
  const repo = setUpRepo({ files });
  try {
    return lint(repo, ['check', '--', ...Object.keys(files)]);
  } finally {
    dropRepo(repo);
  }
}

function assertExceptions(run, expected) {
  const shown = `exit ${run.status}\nstdout: ${run.stdout}\nstderr: ${run.stderr}`;
  assert.equal(run.json?.cause, null, shown);
  assert.deepEqual(run.json.exceptions?.map(fieldsOf), expected, shown);
}

test('[R192-16] an eslint-disable with no eslint-enable is a file exception with its date', () => {
  assertExceptions(check(FILE_DISABLE), [
    entry('src/legacy.mjs', 1, 'file', ['max-depth'], 'parser rewrite', '2027-03-31'),
  ]);
});

test('[R192-17] an eslint-disable-next-line with no rule has empty rules and a null reason', () => {
  assertExceptions(check(NEXT_LINE), [entry('src/next.mjs', 1, 'line', [])]);
});

test('[R192-18] the reason of prettier-ignore is the format comment on the line directly above', () => {
  assertExceptions(check(FORMAT_REASON), [
    entry('src/tight.mjs', 2, 'line', ['format'], 'matrix layout'),
    entry('src/gap.mjs', 3, 'line', ['format']),
  ]);
});

test('[R192-19] a closed eslint-disable is function or file scoped by what its eslint-enable closes', () => {
  const rules = ['no-var', 'no-empty'];
  assertExceptions(check(CLOSED_BLOCKS), [
    entry('src/inside.mjs', 2, 'function', rules),
    entry('src/around.mjs', 1, 'function', rules),
    entry('src/two.mjs', 1, 'file', rules),
    entry('src/partly.mjs', 2, 'file', rules),
  ]);
});

test('[R192-20] eslint, global, and exported comments are file exceptions', () => {
  assertExceptions(check(SETTING_COMMENTS), [
    entry('src/settings.mjs', 1, 'file', ['no-var'], 'strict here'),
    entry('src/settings.mjs', 2, 'file', ['no-undef']),
    entry('src/settings.mjs', 3, 'file', ['no-unused-vars']),
  ]);
});

test('[R192-21] a string, a line comment eslint-disable, and an unparsable file give no exception', () => {
  const run = check(NOT_EXCEPTIONS);
  assertExceptions(run, []);
  assert.deepEqual(run.json.files, Object.keys(NOT_EXCEPTIONS), run.stdout);
});

test('[R192-22] prettier-ignore is function or file scoped by the code of several lines that it covers', () => {
  assertExceptions(check(IGNORED_SCOPES), [
    entry('src/whole.mjs', 1, 'function', ['format']),
    entry('src/nested.mjs', 2, 'function', ['format']),
    entry('src/top.mjs', 1, 'file', ['format']),
  ]);
});

test('[R192-23] a date that is not in the calendar stays in the reason, and a date alone leaves no reason', () => {
  assertExceptions(check(DATES), [
    entry('src/never.mjs', 1, 'line', ['no-var'], 'until 2027-02-30: later'),
    entry('src/dated.mjs', 1, 'file', ['no-var'], null, '2027-03-31'),
  ]);
});

// ESLint parses src/x.mjs, but this override makes Prettier read it as JSON, which fails on line 2.
const JSON_PARSER = '{"overrides":[{"files":"src/x.mjs","options":{"parser":"json"}}]}';
const PRETTIER_UNPARSABLE = lines('// eslint-disable-next-line no-var -- x', 'var x = 1;', 'export { x };');

test('[R192-34] a file that Prettier cannot parse is one parse-error with no exception in every operation', () => {
  const repo = setUpRepo({ files: { '.prettierrc.json': JSON_PARSER, 'src/x.mjs': PRETTIER_UNPARSABLE } });
  try {
    for (const operation of [['check'], ['check', '--at', 'HEAD'], ['format'], ['fix']]) {
      const run = lint(repo, [...operation, '--', 'src/x.mjs']);
      const shown = `${operation.join(' ')}: exit ${run.status}\nstdout: ${run.stdout}\nstderr: ${run.stderr}`;
      assert.equal(run.status, 2, shown);
      assert.equal(run.json?.cause, null, shown);
      assert.deepStrictEqual(run.json.files, ['src/x.mjs'], shown);
      const places = run.json.errors.map((e) => [e.file, e.line, e.rule]);
      assert.deepStrictEqual(places, [['src/x.mjs', 2, 'parse-error']], shown);
      assert.deepStrictEqual(run.json.exceptions, [], shown);
      assert.deepStrictEqual(run.json.unformatted, [], shown);
      assert.deepStrictEqual(readFileSync(join(repo.dir, 'src/x.mjs')), Buffer.from(PRETTIER_UNPARSABLE), shown);
    }
  } finally {
    dropRepo(repo);
  }
});

// Each file holds exactly one function under its comment, in one of the places that code can stand.
const ARROW = ['  (a) => {', '    return a;', '  }'];
const IGNORED_FUNCTIONS = {
  'src/argument.mjs': lines('globalThis.register(', '  // prettier-ignore', `${ARROW.join('\n')},`, ');'),
  'src/element.mjs': lines('export const list = [', '  // prettier-ignore', `${ARROW.join('\n')},`, '];'),
  'src/initializer.mjs': lines('export const same =', '  // prettier-ignore', `${ARROW.join('\n')};`),
  'src/expression.mjs': lines('globalThis.register(', '  // prettier-ignore', '  function (a) {', '    return a;', '  },', ');'),
  'src/default.mjs': lines('// prettier-ignore', 'export default (a) => {', '  return a;', '};'),
};

const NO_VAR_OFF = '/* eslint-disable no-var -- r */';
const NO_VAR_ON = '/* eslint-enable no-var */';
const ENCLOSED_ARROWS = {
  'src/exported.mjs': lines(NO_VAR_OFF, 'export default (a) => {', '  var b = a;', '  return b;', '};', NO_VAR_ON),
  'src/only.mjs': lines(
    'globalThis.register(',
    `  ${NO_VAR_OFF}`,
    '  (a) => {',
    '    var b = a;',
    '    return b;',
    '  }',
    `  ${NO_VAR_ON}`,
    ');',
  ),
};

test('[R192-35] prettier-ignore above code that is exactly one arrow or function expression is function scoped', () => {
  assertExceptions(check(IGNORED_FUNCTIONS), [
    entry('src/argument.mjs', 2, 'function', ['format']),
    entry('src/element.mjs', 2, 'function', ['format']),
    entry('src/initializer.mjs', 2, 'function', ['format']),
    entry('src/expression.mjs', 2, 'function', ['format']),
    entry('src/default.mjs', 1, 'function', ['format']),
  ]);
});

test('[R192-36] an eslint-disable and eslint-enable directly around one arrow are function scoped', () => {
  // Without this setting Prettier asks for a comma after the only argument, a second fault.
  const files = { ...ENCLOSED_ARROWS, '.prettierrc.json': '{"trailingComma":"none"}\n' };
  assertExceptions(check(files), [
    entry('src/exported.mjs', 1, 'function', ['no-var'], 'r'),
    entry('src/only.mjs', 2, 'function', ['no-var'], 'r'),
  ]);
});
