import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { format } from 'prettier';
import { repoRoot, tempRepo } from '../../core/tools/workflow-core/support/harness.mjs';

const SETUP = 'language-addons/node-esm/eslint-node-esm/scripts/lint-setup.mjs';
const CONFIG = 'eslint.config.mjs';
const WORKFLOW = 'lint.workflow.json';
const DIFFERS = 'eslint.config.mjs differs from the baseline';
const CHOICES = 'Choices: replace it with the baseline | keep it | stop';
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
  prettier,
]);
`;

const EXTRA_RULE = BASELINE.replace("      'no-var': 'error',\n", (line) => `${line}      'no-console': 'error',\n`);

// The same program as BASELINE: double quotes, no semicolons, other line breaks, and quoted keys.
const FORMAT_ONLY = `import js from "@eslint/js"
import {
  defineConfig,
  globalIgnores
} from "eslint/config"
import prettier from "eslint-config-prettier/flat"
import sonarjs from "eslint-plugin-sonarjs"
import globals from "globals"

export default defineConfig(
  [
    globalIgnores([
      "dist/", "coverage/", "reports/", ".stryker-tmp/",
      ".github/skills/", ".agents/", ".worktrees/", ".claude/"
    ]),
    { "files": ["**/*.{js,mjs,cjs}"], "extends": [js.configs.recommended], "plugins": { sonarjs },
      "languageOptions": {
        "globals": globals.node
      },
      "linterOptions": {
        "reportUnusedDisableDirectives": "error"
      },
      "rules": {
        "eqeqeq": ["error", "smart"], "no-var": "error", "prefer-const": "error",
        "object-shorthand": "error", "no-shadow": "error",
        "no-unused-vars": [
          "error",
          {
            "argsIgnorePattern": "^_",
            "caughtErrorsIgnorePattern": "^_"
          }
        ],
        "max-depth": ["error", 4], "max-params": ["error", 4],
        "sonarjs/cognitive-complexity": ["error", 15],
        "sonarjs/no-identical-functions": "error",
        "sonarjs/no-duplicated-branches": "error",
        "sonarjs/no-all-duplicated-branches": "error",
        "sonarjs/no-collapsible-if": "error",
        "sonarjs/no-nested-conditional": "error",
        "sonarjs/no-redundant-boolean": "error"
      }
    },
    { "files": ["**/tests/**/*.{js,mjs,cjs}", "**/*.test.{js,mjs,cjs}"],
      "rules": { "max-depth": "off", "max-params": "off",
        "sonarjs/cognitive-complexity": "off", "sonarjs/no-identical-functions": "off" } },
    prettier
  ]
)
`;

// Stands for npm: it logs its arguments, records the named packages, and links them from this repository.
// espree is linked with eslint because npm hoists that dependency of ESLint into node_modules/.
const FAKE_NPM = `import { appendFileSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SOURCE = ${JSON.stringify(join(repoRoot, 'node_modules'))};
const args = process.argv.slice(2);
appendFileSync(join(dirname(fileURLToPath(import.meta.url)), 'npm.log'), JSON.stringify(args) + '\\n');

const manifest = JSON.parse(readFileSync('package.json', 'utf8'));
const named = args.slice(1).filter((arg) => !arg.startsWith('-'));
if (named.length > 0) {
  manifest.devDependencies ??= {};
  for (const spec of named) {
    const at = spec.lastIndexOf('@');
    manifest.devDependencies[spec.slice(0, at)] = spec.slice(at + 1);
  }
  writeFileSync('package.json', JSON.stringify(manifest, null, 2) + '\\n');
  writeFileSync('package-lock.json', '{\\n  "lockfileVersion": 3\\n}\\n');
}

const link = (name) => {
  const target = join('node_modules', name);
  if (existsSync(target)) return;
  mkdirSync(dirname(target), { recursive: true });
  symlinkSync(join(SOURCE, name), target, 'junction');
};
for (const name of Object.keys(manifest.devDependencies ?? {})) {
  link(name);
  if (name === 'eslint') link('espree');
}
`;

function fakeNpm() {
  const dir = mkdtempSync(join(tmpdir(), 'acme-npm-'));
  writeFileSync(join(dir, 'fake-npm.mjs'), FAKE_NPM);
  writeFileSync(join(dir, 'npm.cmd'), '@node "%~dp0fake-npm.mjs" %*\r\n');
  writeFileSync(join(dir, 'npm'), '#!/bin/sh\nexec node "$(dirname "$0")/fake-npm.mjs" "$@"\n');
  chmodSync(join(dir, 'npm'), 0o755);
  return dir;
}

function git(repo, ...args) {
  const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
  assert.equal(res.status, 0, `git ${args.join(' ')}: ${res.stderr}`);
  return res.stdout;
}

// Removes every link below node_modules/ first, so a cleanup can never reach the linked packages.
function unlinkPackages(folder) {
  if (!existsSync(folder)) return;
  for (const name of readdirSync(folder)) {
    const path = join(folder, name);
    if (lstatSync(path).isSymbolicLink()) unlinkSync(path);
    else if (name.startsWith('@')) unlinkPackages(path);
  }
}

// Runs `body` with a committed node-esm repository that holds `config` as its eslint.config.mjs.
// `setup` runs the setup script there with a fake npm first on PATH.
function withRepo(config, body) {
  const repo = tempRepo();
  const npm = fakeNpm();
  try {
    git(repo, 'config', 'user.name', 't');
    git(repo, 'config', 'user.email', 't@t');
    git(repo, 'config', 'commit.gpgsign', 'false');
    repo.write('AGENTS.md', '# Acme\n\nStack: node-esm\n');
    repo.write('package.json', '{\n  "name": "acme",\n  "private": true\n}\n');
    repo.write('.gitignore', '/node_modules\n');
    repo.write(CONFIG, config);
    repo.commit('init');

    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => key.toUpperCase() !== 'PATH'));
    env.PATH = `${npm}${delimiter}${process.env.PATH}`;
    const setup = (...args) =>
      spawnSync(process.execPath, [join(repoRoot, SETUP), ...args], { cwd: repo.dir, env, encoding: 'utf8' });
    body(repo, setup);
  } finally {
    unlinkPackages(join(repo.dir, 'node_modules'));
    repo.cleanup();
    rmSync(npm, { recursive: true, force: true });
  }
}

// The bytes of every file of the repository outside .git/ and node_modules/.
function snapshot(folder, prefix = '') {
  const found = {};
  for (const entry of readdirSync(join(folder, prefix), { withFileTypes: true })) {
    if (entry.name === '.git' || entry.name === 'node_modules') continue;
    const rel = `${prefix}${entry.name}`;
    if (entry.isDirectory()) Object.assign(found, snapshot(folder, `${rel}/`));
    else found[rel] = readFileSync(join(folder, rel)).toString('base64');
  }
  return found;
}

const stateOf = (repo) => ({
  files: snapshot(repo.dir),
  commits: git(repo, 'rev-list', '--count', 'HEAD').trim(),
  status: git(repo, 'status', '--porcelain'),
});

const commitCount = (repo) => Number(git(repo, 'rev-list', '--count', 'HEAD'));
const committed = (repo) => git(repo, 'show', '--name-only', '--format=', 'HEAD').split('\n').filter(Boolean);
const text = (repo, rel) => readFileSync(join(repo.dir, rel), 'utf8');
const shown = (run) => `stdout: ${run.stdout}\nstderr: ${run.stderr}`;

// The run stopped for the Developer's decision about eslint.config.mjs.
function asks(run, label) {
  assert.equal(run.status, 3, `${label}\n${shown(run)}`);
  assert.ok(run.stdout.startsWith(DIFFERS), `${label}\n${shown(run)}`);
  assert.ok(run.stdout.trimEnd().endsWith(CHOICES), `${label}\n${shown(run)}`);
}

test('[R192-68] setup asks about an eslint.config.mjs with an extra rule and changes nothing', () => {
  withRepo(EXTRA_RULE, (repo, setup) => {
    const before = stateOf(repo);
    const run = setup();
    asks(run, 'extra rule');
    assert.ok(
      run.stdout.split(/\r?\n/).some((line) => line.startsWith('-') && line.includes('no-console')),
      shown(run),
    );
    assert.deepEqual(stateOf(repo), before);
  });
});

test('[R192-69] setup keeps a config that differs from the baseline only in format, without a question', () => {
  withRepo(FORMAT_ONLY, (repo, setup) => {
    const run = setup();
    assert.equal(run.status, 0, shown(run));
    assert.equal(run.stdout.includes(DIFFERS), false, shown(run));
    assert.equal(run.stdout.includes('Choices:'), false, shown(run));
    assert.equal(text(repo, CONFIG), FORMAT_ONLY);
  });
});

test('[R192-70] --keep leaves the differing config as it is and commits lint.workflow.json', () => {
  withRepo(EXTRA_RULE, (repo, setup) => {
    const before = commitCount(repo);
    const run = setup('--keep', CONFIG);
    assert.equal(run.status, 0, shown(run));
    assert.equal(text(repo, CONFIG), EXTRA_RULE);
    assert.equal(commitCount(repo), before + 1);
    assert.ok(committed(repo).includes(WORKFLOW), committed(repo).join(', '));
    assert.deepEqual(JSON.parse(git(repo, 'show', `HEAD:${WORKFLOW}`)), { addon: 'eslint-node-esm' });
  });
});

test('[R192-71] --replace writes the baseline over the differing config and commits it', async () => {
  // The baseline in plain Prettier format, which is what the new .prettierrc.json `{}` gives.
  const baseline = await format(BASELINE, { parser: 'babel' });
  withRepo(EXTRA_RULE, (repo, setup) => {
    const before = commitCount(repo);
    const run = setup('--replace', CONFIG);
    assert.equal(run.status, 0, shown(run));
    assert.equal(text(repo, CONFIG), baseline);
    assert.equal(commitCount(repo), before + 1);
    assert.ok(committed(repo).includes(CONFIG), committed(repo).join(', '));
    assert.equal(git(repo, 'show', `HEAD:${CONFIG}`), baseline);
  });
});

test('[R192-72] setup asks about a config with one added comment or with invalid JavaScript', () => {
  const cases = {
    'added comment': BASELINE.replace('  prettier,\n]);', '  // acme note\n  prettier,\n]);'),
    'invalid JavaScript': `${BASELINE}export const = ;\n`,
  };
  for (const [label, config] of Object.entries(cases)) {
    withRepo(config, (repo, setup) => {
      const before = stateOf(repo);
      asks(setup(), label);
      assert.deepEqual(stateOf(repo), before, label);
    });
  }
});
