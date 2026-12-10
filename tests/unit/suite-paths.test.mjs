import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rewriteSuitePaths, SuitePathError } from '../../.github/skills/retire-product/scripts/suite-paths.mjs';

const OPTIONS = {
  fromPath: 'old/suite/a.test.mjs',
  toPath: 'new/deep/er/old-a.test.mjs',
  moves: new Map([
    ['old/suite/a.test.mjs', 'new/deep/er/old-a.test.mjs'],
    ['old/suite/help.mjs', 'new/deep/er/old-help.mjs'],
  ]),
  dropped: new Set(['old/suite/gone.mjs']),
  tracked: new Set([
    'old/suite/a.test.mjs',
    'old/suite/help.mjs',
    'old/suite/gone.mjs',
    'old/suite/data/x.json',
    'old/keep.mjs',
    'lib/util.mjs',
    'new/deep/er/p.test.mjs',
  ]),
  oracles: ['old/suite'],
};

const rewrite = (text, overrides = {}) => rewriteSuitePaths(text, { ...OPTIONS, ...overrides });
const unchanged = (text) => assert.equal(rewrite(text), text);

test('static, side-effect, re-export, and dynamic imports are rewritten with their quote kept', () => {
  assert.equal(
    rewrite("import { a } from '../../lib/util.mjs';"),
    "import { a } from '../../../lib/util.mjs';",
  );
  assert.equal(rewrite('import "../keep.mjs";'), 'import "../../../old/keep.mjs";');
  assert.equal(rewrite("export * from './help.mjs';"), "export * from './old-help.mjs';");
  assert.equal(rewrite("await import('./help.mjs');"), "await import('./old-help.mjs');");
  assert.equal(rewrite("[...await import('./help.mjs')]"), "[...await import('./old-help.mjs')]");
});

test('new URL with import.meta.url is rewritten and keeps a trailing slash', () => {
  assert.equal(
    rewrite("new URL('../../', import.meta.url)"),
    "new URL('../../../', import.meta.url)",
  );
  assert.equal(
    rewrite("new URL('../../lib', import.meta.url)"),
    "new URL('../../../lib', import.meta.url)",
  );
  unchanged("new URL('../../', base)");
});

test('a target in the destination folder gets a ./ prefix', () => {
  assert.equal(
    rewrite("new URL('../../new/deep/er/', import.meta.url)"),
    "new URL('./', import.meta.url)",
  );
  assert.equal(rewrite("join(__dirname, '../../new/deep/er')"), "join(__dirname, '.')");
});

test('resolve and join rewrite the leading run of literals for each folder base', () => {
  assert.equal(
    rewrite("resolve(import.meta.dirname, '..', '..')"),
    "resolve(import.meta.dirname, '..', '..', '..')",
  );
  assert.equal(
    rewrite('path.join(__dirname, "../..", "lib", name, "x")'),
    'path.join(__dirname, "..", "..", "..", "lib", name, "x")',
  );
  assert.equal(
    rewrite("join(dirname(fileURLToPath(import.meta.url)), '..', 'keep.mjs')"),
    "join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'old', 'keep.mjs')",
  );
  assert.equal(
    rewrite("resolve(import.meta.dirname, '..', '..', 'lib' + suffix)"),
    "resolve(import.meta.dirname, '..', '..', '..', 'lib' + suffix)",
  );
});

test('other strings, templates, comments, regex literals, and unknown targets are unchanged', () => {
  unchanged("const s = '../../lib/util.mjs';");
  unchanged('const s = "import x from \'./help.mjs\'";');
  unchanged("const s = `import x from './help.mjs'`;");
  unchanged('import(`./help.mjs`);');
  unchanged("// import x from './help.mjs';\n/* resolve(__dirname, '..') */");
  unchanged("import x from './untracked.mjs';");
  unchanged("import x from '../../../outside.mjs';");
  unchanged("import('./help' + ext);");
  unchanged("resolve(root, '..');");
  unchanged('resolve(import.meta.dirname);');
});

test('code after quotes in regex literals and inside template substitutions is still rewritten', () => {
  assert.equal(
    rewrite("s.replace(/'/g, ''); a = b / 2; import('./help.mjs');"),
    "s.replace(/'/g, ''); a = b / 2; import('./old-help.mjs');",
  );
  assert.equal(
    rewrite("`a ${ { k: `}` }.k + join(__dirname, 'help.mjs') } '` + import('./help.mjs')"),
    "`a ${ { k: `}` }.k + join(__dirname, 'old-help.mjs') } '` + import('./old-help.mjs')",
  );
});

test('CRLF line endings are kept', () => {
  assert.equal(
    rewrite("import a from './help.mjs';\r\nconst b = 1;\r\n"),
    "import a from './old-help.mjs';\r\nconst b = 1;\r\n",
  );
});

test('a reference to a dropped file throws with the literal, target, and line', () => {
  assert.throws(
    () => rewrite("const a = 1;\nimport g from './gone.mjs';"),
    (e) =>
      e instanceof SuitePathError &&
      e.literal === './gone.mjs' &&
      e.target === 'old/suite/gone.mjs' &&
      e.line === 2,
  );
});

test('a reference to a folder at or inside an oracle path throws with the line of its first literal', () => {
  assert.throws(
    () => rewrite("join(\n  __dirname,\n  'data',\n);"),
    (e) => e instanceof SuitePathError && e.target === 'old/suite/data' && e.line === 3,
  );
  assert.throws(
    () => rewrite("new URL('./', import.meta.url)"),
    (e) => e instanceof SuitePathError && e.target === 'old/suite',
  );
});
