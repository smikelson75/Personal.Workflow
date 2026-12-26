import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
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

const ADDON = 'language-addons/node-esm/eslint-node-esm';
const FOCUSED = 'core/skills/pull-work/scripts/focused-lint.mjs';
const AGENT_INSTRUCTIONS = ['AGENTS', 'md'].join('.');
const USAGE = 'usage: lint-check.mjs check|fix|format [--at <ref>] -- [<path>...]';
const CLEAN = 'export const a = 1;\n';
const BAD = 'var x = 1\n';
const FIVE_PARAMS = 'export function sum(a, b, c, d, e) {\n  return a + b + c + d + e;\n}\n';

// Runs `body` with a set-up repository and always removes it.
function withRepo(options, body) {
  const repo = setUpRepo(options);
  try {
    body(repo);
  } finally {
    dropRepo(repo);
  }
}

// The run printed one JSON line and ended with `status`.
function result(run, status) {
  assert.ok(run.json, `expected one JSON line on stdout\nstdout: ${run.stdout}\nstderr: ${run.stderr}`);
  assert.equal(run.status, status, `stdout: ${run.stdout}\nstderr: ${run.stderr}`);
  return run.json;
}

const check = (repo, ...paths) => lint(repo, ['check', '--', ...paths]);
const located = (errors) => errors.map((e) => `${e.file}:${e.line} ${e.rule}`).sort();
const bytes = (repo, rel) => readFileSync(join(repo.dir, rel));

// An unusable run: exit 1, the cause, and nothing reported.
function unusableRun(run, label) {
  const json = result(run, 1);
  const { files, errors, unformatted, exceptions } = json;
  assert.deepEqual(
    { files, errors, unformatted, exceptions },
    { files: [], errors: [], unformatted: [], exceptions: [] },
    label,
  );
  return json.cause;
}

test('[R192-01] check reports the lint errors and the format of a bad file and leaves it unchanged', () => {
  withRepo({ files: { 'src/bad.mjs': BAD } }, (repo) => {
    const before = bytes(repo, 'src/bad.mjs');
    const json = result(check(repo, 'src/bad.mjs'), 2);
    assert.deepEqual(located(json.errors), ['src/bad.mjs:1 no-unused-vars', 'src/bad.mjs:1 no-var']);
    assert.ok(json.errors.every((e) => typeof e.message === 'string' && e.message !== ''));
    assert.deepEqual(json.files, ['src/bad.mjs']);
    assert.deepEqual(json.unformatted, ['src/bad.mjs']);
    assert.equal(json.cause, null);
    assert.deepEqual(bytes(repo, 'src/bad.mjs'), before);
  });
});

test('[R192-02] check covers only the existing JavaScript files among the given paths', () => {
  withRepo({ files: { 'src/ok.mjs': CLEAN, 'README.md': '# Acme\n' } }, (repo) => {
    const json = result(check(repo, 'src/ok.mjs', 'README.md', 'src/gone.mjs'), 0);
    assert.deepEqual(json.files, ['src/ok.mjs']);
    assert.deepEqual(json.errors, []);
    assert.deepEqual(json.unformatted, []);
    assert.equal(json.cause, null);
  });
});

test('[R192-03] max-params is reported for a source file and not for a test file', () => {
  withRepo({ files: { 'src/f.mjs': FIVE_PARAMS, 'core/x/tests/f.mjs': FIVE_PARAMS } }, (repo) => {
    const json = result(check(repo, 'src/f.mjs', 'core/x/tests/f.mjs'), 2);
    assert.deepEqual(json.files, ['src/f.mjs', 'core/x/tests/f.mjs']);
    assert.deepEqual(located(json.errors), ['src/f.mjs:1 max-params']);
    assert.deepEqual(json.unformatted, []);
  });
});

test('[R192-04] nested ESLint and Prettier settings files have no effect', () => {
  const files = {
    'src/nested/eslint.config.mjs':
      "export default [{ files: ['**/*.mjs'], rules: { 'no-var': 'off', 'no-unused-vars': 'off' } }];\n",
    'src/nested/.prettierrc.json': '{ "semi": false }\n',
    'src/nested/v.mjs': 'export var y = 1;\n',
  };
  withRepo({ files }, (repo) => {
    const json = result(check(repo, 'src/nested/v.mjs'), 2);
    assert.deepEqual(located(json.errors), ['src/nested/v.mjs:1 no-var']);
    assert.deepEqual(json.unformatted, []);
  });
});

test('[R192-05] a file that cannot be parsed has one parse-error, and a needless disable is unused-directive', () => {
  const files = {
    'src/broken.mjs': '/* eslint-disable no-var -- x */\nexport const = ;\n',
    'src/u.mjs': '// eslint-disable-next-line no-var -- x\nexport const a = 1;\n',
  };
  withRepo({ files }, (repo) => {
    const json = result(check(repo, 'src/broken.mjs', 'src/u.mjs'), 2);
    assert.deepEqual(json.files, ['src/broken.mjs', 'src/u.mjs']);
    assert.deepEqual(
      json.errors.map((e) => [e.file, e.line, e.rule]),
      [
        ['src/broken.mjs', 2, 'parse-error'],
        ['src/u.mjs', 1, 'unused-directive'],
      ],
    );
    assert.deepEqual(json.unformatted, []);
    assert.deepEqual(
      json.exceptions.filter((e) => e.file === 'src/broken.mjs'),
      [],
    );
  });
});

test('[R192-06] ignored paths are left out, and a path that only Prettier ignores is linted but not format-checked', () => {
  const code = 'var   x=1\n';
  const paths = ['src/b.cjs', 'vend/d.mjs', 'dist/c.mjs', 'notes.txt', 'src/a.js'];
  const files = { '.prettierignore': 'vend/\n', ...Object.fromEntries(paths.map((p) => [p, code])) };
  withRepo({ files }, (repo) => {
    const json = result(check(repo, ...paths), 2);
    assert.deepEqual(json.files, ['src/b.cjs', 'vend/d.mjs', 'src/a.js']);
    assert.ok(
      json.errors.some((e) => e.file === 'vend/d.mjs' && e.rule === 'no-var'),
      JSON.stringify(json.errors),
    );
    assert.ok(json.errors.every((e) => json.files.includes(e.file)));
    assert.deepEqual(json.unformatted, ['src/b.cjs', 'src/a.js']);
  });
});

test('[R192-07] .editorconfig files apply to the format and are listed in settings', () => {
  const body = (indent) => `export function one() {\n${indent}return 1;\n}\n`;
  const files = {
    '.editorconfig': 'root = true\n\n[*]\nindent_style = space\nindent_size = 2\n',
    'src/.editorconfig': '[*]\nindent_size = 4\n',
    'src/four.mjs': body('    '),
    'lib/two.mjs': body('  '),
  };
  withRepo({ files }, (repo) => {
    const json = result(check(repo, 'src/four.mjs', 'lib/two.mjs'), 0);
    assert.deepEqual(json.files, ['src/four.mjs', 'lib/two.mjs']);
    assert.deepEqual(json.unformatted, []);
    assert.deepEqual(json.settings, ['eslint.config.mjs', '.prettierrc.json', '.editorconfig', 'src/.editorconfig']);
  });
});

test('[R192-08] a check of no paths passes in a set-up repository and stops without eslint.config.mjs', () => {
  const files = { '.prettierignore': 'dist/\n', '.editorconfig': 'root = true\n' };
  withRepo({ files }, (repo) => {
    const json = result(check(repo), 0);
    assert.deepEqual(json.files, []);
    assert.deepEqual(json.errors, []);
    assert.deepEqual(json.unformatted, []);
    assert.deepEqual(json.exceptions, []);
    assert.deepEqual(json.settings, ['eslint.config.mjs', '.prettierrc.json', '.prettierignore', '.editorconfig']);
    assert.equal(json.cause, null);

    unlinkSync(join(repo.dir, 'eslint.config.mjs'));
    assert.equal(unusableRun(check(repo)), 'eslint.config.mjs not found - run /eslint-node-esm');
  });
});

test('[R192-09] a wrong argument list is a usage error', () => {
  const lists = [
    ['lint', '--', 'a.mjs'],
    ['check', 'a.mjs'],
    ['fix', '--at', 'HEAD', '--', 'a.mjs'],
    ['check', '--at', '--', 'a.mjs'],
    ['check', '--quiet', '--', 'a.mjs'],
  ];
  withRepo({ files: { 'a.mjs': CLEAN } }, (repo) => {
    for (const args of lists) {
      const label = args.join(' ');
      assert.equal(unusableRun(lint(repo, args), label), USAGE, label);
    }
  });
});

test('[R192-10] a path outside the repository, directly or through a link, stops the run', () => {
  const outside = mkdtempSync(join(tmpdir(), 'acme-outside-'));
  try {
    writeFileSync(join(outside, 'a.mjs'), CLEAN);
    withRepo({ files: { 'src/ok.mjs': CLEAN } }, (repo) => {
      const link = join(repo.dir, 'src', 'out');
      symlinkSync(outside, link, 'junction');
      try {
        for (const path of ['../other/a.mjs', 'src/out', 'src/out/a.mjs']) {
          const run = check(repo, 'src/ok.mjs', path);
          assert.equal(unusableRun(run, path), `path is outside the repository: ${path}`);
        }
      } finally {
        unlinkSync(link);
      }
    });
  } finally {
    rmSync(outside, { recursive: true, force: true });
  }
});

test('[R192-11] a missing package stops the run, and nothing is installed', () => {
  withRepo({ link: false }, (repo) => {
    assert.equal(unusableRun(check(repo)), 'eslint is not installed - run npm install');
    assert.equal(existsSync(join(repo.dir, 'node_modules')), false);
  });

  withRepo({ link: false }, (repo) => {
    const links = [];
    try {
      mkdirSync(join(repo.dir, 'node_modules', '@eslint'), { recursive: true });
      for (const name of ['eslint', '@eslint/js', 'eslint-plugin-sonarjs', 'globals']) {
        const link = join(repo.dir, 'node_modules', name);
        symlinkSync(join(repoRoot, 'node_modules', name), link, 'junction');
        links.push(link);
      }
      assert.equal(unusableRun(check(repo)), 'prettier is not installed - run npm install');
      assert.equal(existsSync(join(repo.dir, 'node_modules', 'prettier')), false);
    } finally {
      for (const link of links) unlinkSync(link);
    }
  });
});

test('[R192-12] a missing or unloadable settings file stops the run', () => {
  const config = 'eslint.config.mjs';
  const style = '.prettierrc.json';
  const remove = (file) => (repo) => unlinkSync(join(repo.dir, file));
  const replace = (file, text) => (repo) => repo.write(file, text);
  const missing = [
    [config, remove(config)],
    [style, remove(style)],
  ];
  const unloadable = [
    [
      'import of a missing package',
      config,
      replace(config, `import 'acme-lint-missing';\n${BASELINE.replace('  // EXTRA\n', '')}`),
    ],
    [
      'rule of an unknown plugin',
      config,
      replace(config, BASELINE.replace('  // EXTRA\n', "  { rules: { 'acme-plugin/acme-rule': 'error' } },\n")),
    ],
    ['broken JSON', style, replace(style, '{"semi": tru')],
    ['invalid option value', style, replace(style, '{"printWidth": "x"}')],
  ];

  for (const [file, breakIt] of missing) {
    withRepo({}, (repo) => {
      breakIt(repo);
      assert.equal(unusableRun(check(repo), file), `${file} not found - run /eslint-node-esm`);
    });
  }
  for (const [label, file, breakIt] of unloadable) {
    withRepo({}, (repo) => {
      breakIt(repo);
      const cause = unusableRun(check(repo), label);
      const prefix = `${file} cannot be loaded - `;
      assert.ok(cause.startsWith(prefix) && cause.length > prefix.length, `${label}: ${cause}`);
    });
  }
});

test('[R192-13] output of a settings file does not break the result line, and a warning counts as an error', () => {
  const files = { 'src/c.mjs': 'export function hello() {\n  console.log("hi");\n}\n' };
  withRepo({ files, extra: "  { rules: { 'no-console': 'warn' } },\n" }, (repo) => {
    const config = readFileSync(join(repo.dir, 'eslint.config.mjs'), 'utf8');
    repo.write('eslint.config.mjs', `console.log('acme config loaded');\n${config}`);
    const run = check(repo, 'src/c.mjs');
    const json = result(run, 2);
    assert.equal(run.stdout.split('\n').filter((line) => line.trim() !== '').length, 1);
    assert.deepEqual(located(json.errors), ['src/c.mjs:2 no-console']);
    assert.deepEqual(json.unformatted, []);
  });
});

test("[R192-14] Workflow Core's focused lint runs the installed add-on for a Card", () => {
  const skillFile = join(repoRoot, ADDON, 'SKILL.md');
  assert.ok(existsSync(skillFile), `${ADDON}/SKILL.md is missing`);
  const skill = readFileSync(skillFile, 'utf8');
  assert.equal(skill.split(/\r?\n/).filter((line) => line === '- **Lint stack:** node-esm').length, 1);
  assert.equal(skill.includes('.github/skills/'), false);

  const phase = [
    '# P04 - Totals',
    '',
    '- **Outcome:** a user can read a total',
    '- **Covers:** R1',
    '',
    '## S02 - Export the total',
    '',
    '- **Kind:** build',
    '- **Goal:** Export the total.',
    '- **Depends on:** none',
    '- **Tier:** junior - one small module',
    '- **Scenarios:**',
    '  - R1-01: Given the module, when it is imported, then the total is 1.',
    '- **Acceptance tests:** `tests/total.test.mjs`',
    '- **Files:** create `src/bad.mjs`',
    '',
  ].join('\n');
  const files = {
    [AGENT_INSTRUCTIONS]: '# Acme\n\nStack: node-esm\n',
    'lint.workflow.json': '{"addon": "eslint-node-esm"}\n',
    '.workflow/plans/calc/phase-04.md': phase,
    'src/bad.mjs': BAD,
  };
  withRepo({ files }, (repo) => {
    cpSync(join(repoRoot, ADDON), join(repo.dir, '.github', 'skills', 'eslint-node-esm'), { recursive: true });
    repo.commit('add the add-on');
    const env = { ...process.env };
    delete env.WORKFLOW_HOME;
    const run = spawnSync(process.execPath, [join(repoRoot, FOCUSED), 'check', 'calc', 'P04', 'S02'], {
      cwd: repo.dir,
      env,
      encoding: 'utf8',
    });
    assert.equal(run.status, 1, `stdout: ${run.stdout}\nstderr: ${run.stderr}`);
    assert.ok(
      run.stdout.split(/\r?\n/).some((line) => line.startsWith('lint: src/bad.mjs:1 no-var - ')),
      run.stdout,
    );
  });
});

test('[R192-15] a tool that throws while checking a file is reported as did not finish', () => {
  const throwingRule = [
    '  {',
    '    plugins: { acme: { rules: { boom: { create(context) { return { Program() {',
    "      if (/src[\\\\/]a\\.mjs$/.test(context.filename)) throw new Error('boom');",
    '    } }; } } } } },',
    "    rules: { 'acme/boom': 'error' },",
    '  },',
    '',
  ].join('\n');
  withRepo({ files: { 'src/a.mjs': CLEAN }, extra: throwingRule }, (repo) => {
    assert.equal(unusableRun(check(repo, 'src/a.mjs')), 'eslint did not finish: boom');
  });

  const plugin = [
    "import * as babel from 'prettier/plugins/babel';",
    '',
    'export const parsers = {',
    '  babel: {',
    '    ...babel.parsers.babel,',
    '    parse(text, options) {',
    "      if (/src[\\\\/]a\\.mjs$/.test(options.filepath)) throw new Error('kaboom');",
    '      return babel.parsers.babel.parse(text, options);',
    '    },',
    '  },',
    '};',
    '',
  ].join('\n');
  const files = {
    'src/a.mjs': CLEAN,
    'acme-prettier-plugin.mjs': plugin,
    '.prettierrc.json': '{ "plugins": ["./acme-prettier-plugin.mjs"] }\n',
  };
  withRepo({ files }, (repo) => {
    assert.equal(unusableRun(check(repo, 'src/a.mjs')), 'prettier did not finish: kaboom');
  });
});

test('[Q-offline-lint] check gives the same result when every network call throws', () => {
  const preload = `import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { syncBuiltinESMExports } from 'node:module';
import net from 'node:net';
import tls from 'node:tls';

const offline = () => {
  throw new Error('acme network call');
};
for (const target of [net, tls, dns, dns.promises, http, https]) {
  for (const name of ['connect', 'createConnection', 'request', 'get', 'lookup', 'resolve', 'resolve4', 'resolve6']) {
    if (typeof target[name] === 'function') target[name] = offline;
  }
}
net.Socket.prototype.connect = offline;
globalThis.fetch = offline;
syncBuiltinESMExports();
`;
  const tools = mkdtempSync(join(tmpdir(), 'acme-offline-'));
  try {
    writeFileSync(join(tools, 'offline.mjs'), preload);
    withRepo({ files: { 'src/bad.mjs': BAD } }, (repo) => {
      const online = check(repo, 'src/bad.mjs');
      result(online, 2);
      const run = (args) =>
        spawnSync(process.execPath, args, {
          cwd: repo.dir,
          env: { ...process.env, NODE_OPTIONS: `--import=${pathToFileURL(join(tools, 'offline.mjs')).href}` },
          encoding: 'utf8',
        });
      const probe = run(['--input-type=module', '-e', "import { connect } from 'node:net'; connect(1);"]);
      assert.match(probe.stderr, /acme network call/);
      const offline = run([join(repoRoot, LINT), 'check', '--', 'src/bad.mjs']);
      assert.equal(offline.stdout, online.stdout, offline.stderr);
      assert.equal(offline.status, online.status);
    });
  } finally {
    rmSync(tools, { recursive: true, force: true });
  }
});
