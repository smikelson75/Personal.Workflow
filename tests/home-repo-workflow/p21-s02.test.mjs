import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { Linter } from 'eslint';
import { read, repoRoot } from '../../core/tools/workflow-core/support/harness.mjs';

const ROOT_CONFIG = 'eslint.config.mjs';
const UPDATE_SCRIPT = 'scripts/update-home.mjs';

const isAllowed = (specifier) => specifier.startsWith('node:') || /^\.{1,2}(\/|$)/.test(specifier);

// Reports the specifier of every import, re-export, and dynamic import with a literal that is not allowed.
const packageImports = {
  create(context) {
    const visit = ({ source }) => {
      if (typeof source?.value === 'string' && !isAllowed(source.value)) {
        context.report({ node: source, message: source.value });
      }
    };
    return {
      ImportDeclaration: visit,
      ExportNamedDeclaration: visit,
      ExportAllDeclaration: visit,
      ImportExpression: visit,
    };
  },
};

const LINTER_CONFIG = {
  files: ['**/*.mjs'],
  plugins: { check: { rules: { 'package-imports': packageImports } } },
  linterOptions: { noInlineConfig: true },
  rules: { 'check/package-imports': 'error' },
};

// One line `<path>: <specifier>` for each import that R131 forbids. A file that cannot be parsed gives its error.
function forbiddenImports(sources) {
  const linter = new Linter();
  return [...sources].flatMap(([path, text]) =>
    linter.verify(text, LINTER_CONFIG, { filename: path }).map(({ message }) => `${path}: ${message}`),
  );
}

// The text of every .mjs file of Personal.Workflow that Git does not ignore, outside each tests/ folder and
// without the root eslint.config.mjs.
function productSources() {
  const args = ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', '*.mjs'];
  const res = spawnSync('git', args, { cwd: repoRoot, encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr);
  const paths = [...new Set(res.stdout.split('\0'))].filter(
    (path) =>
      path !== '' && path !== ROOT_CONFIG && !path.split('/').includes('tests') && existsSync(join(repoRoot, path)),
  );
  return new Map(paths.map((path) => [path, read(path)]));
}

test('[R131-18] only the root eslint.config.mjs imports packages outside tests/', () => {
  const sources = productSources();
  for (const path of [UPDATE_SCRIPT, 'home/launch.mjs', 'core/tools/workflow-check/src/glossary-model.mjs']) {
    assert.ok(sources.has(path), `${path} is not checked`);
  }
  assert.deepEqual(forbiddenImports(sources), []);
  assert.notDeepEqual(forbiddenImports([[ROOT_CONFIG, read(ROOT_CONFIG)]]), []);
});

test('[R131-19] a package import in scripts/update-home.mjs is named with its file and specifier', () => {
  const imports = [
    "import prettier from 'prettier';",
    "import 'prettier';",
    "export * from 'prettier';",
    "await import('prettier');",
  ];
  for (const line of imports) {
    const sources = productSources();
    sources.set(UPDATE_SCRIPT, `${sources.get(UPDATE_SCRIPT)}\n${line}\n`);
    assert.deepEqual(forbiddenImports(sources), [`${UPDATE_SCRIPT}: prettier`], line);
  }
});
