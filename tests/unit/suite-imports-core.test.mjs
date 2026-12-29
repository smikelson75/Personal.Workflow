import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  directImports,
  isUnitSuite,
} from '../../language-addons/node-esm/stryker-node-esm/scripts/suite-imports-core.mjs';

const SUITE = 'tests/unit/a.test.mjs';
const named = (source) => directImports(SUITE, source);

test('isUnitSuite needs a .test.mjs file in a unit folder below a tests folder', () => {
  for (const path of ['tests/unit/a.test.mjs', 'x/tests/y/unit/z/a.test.mjs', 'unit/tests/unit/a.test.mjs']) {
    assert.equal(isUnitSuite(path), true, path);
  }
  for (const path of [
    'tests/a.test.mjs',
    'unit/tests/a.test.mjs',
    'src/unit/a.test.mjs',
    'tests/unit.test.mjs',
    'tests/unit/a.mjs',
    'Tests/unit/a.test.mjs',
    'tests/units/a.test.mjs',
  ]) {
    assert.equal(isUnitSuite(path), false, path);
  }
});

test('directImports reads static imports, re-exports, and plain dynamic imports, sorted and once', () => {
  const source = [
    '#!/usr/bin/env node',
    "import '../../src/e.mjs';",
    "import d, { x as y } from '../../src/d.mjs';",
    'import * as ns from "../../src/c.mjs";',
    "export * from '../../src/b.mjs';",
    "export { z } from './a.mjs';",
    "await import('../../src/f.mjs', { with: {} });",
    "const all = [...(await import('../../src/d.mjs'))];",
  ].join('\n');
  assert.deepEqual(named(source), [
    'src/b.mjs',
    'src/c.mjs',
    'src/d.mjs',
    'src/e.mjs',
    'src/f.mjs',
    'tests/unit/a.mjs',
  ]);
});

test('directImports skips member calls, computed specifiers, and bare or escaped specifiers', () => {
  const source = [
    "x.import('./a.mjs');",
    "x?.import('./b.mjs');",
    "import(base + './c.mjs');",
    "import('./d' + '.mjs');",
    'import(`./e.mjs`);',
    "import 'node:test';",
    "import '.hidden.mjs';",
    "import './f\\x.mjs';",
    "load('./g.mjs');",
  ].join('\n');
  assert.deepEqual(named(source), []);
});

test('directImports reads no comment, string, template text, or regex literal as code', () => {
  const source = [
    "// import './a.mjs';",
    "/* import './b.mjs'; */",
    'const s = "import \'./c.mjs\'";',
    "const t = `import './d.mjs' ${1} import './e.mjs'`;",
    "const r = /import('.\\/f.mjs')/;",
    'if (s) /`/.test(s);',
    'const u = `${/`/.test(s)}`;',
    "const q = (1) / 2; import './kept.mjs'; const v = q / 2;",
  ].join('\n');
  assert.deepEqual(named(source), ['tests/unit/kept.mjs']);
});

test('directImports reads code inside a template substitution', () => {
  const source = "const t = `a ${ { b: `${await import('./in.mjs')}` }.b } import './no.mjs'`;\nimport './after.mjs';";
  assert.deepEqual(named(source), ['tests/unit/after.mjs', 'tests/unit/in.mjs']);
});

test('directImports resolves as Node does and drops what it cannot resolve', () => {
  assert.deepEqual(
    named("import '../../src/a.mjs?v=1'; import '../../src/b%20c.mjs#x'; import '../../src/d%23.mjs';"),
    ['src/a.mjs', 'src/b c.mjs', 'src/d#.mjs'],
  );
  assert.deepEqual(named("import './%E0%A4%A.mjs'; import './a%2Fb.mjs'; import '../../../out.mjs';"), []);
});

// Each probe ends in an import that is found only when the `/` after `before` is read rightly:
// a regex read as division opens a template at its backtick, and a division read as a regex
// runs to the `/` of the import's own specifier.
const AFTER = "; import './k.mjs';";
const assertRegexAfter = (before) => assert.deepEqual(named(`${before} /\`/${AFTER}`), ['tests/unit/k.mjs'], before);
const assertDivisionAfter = (before) => assert.deepEqual(named(`${before} / 2${AFTER}`), ['tests/unit/k.mjs'], before);

test('directImports reads a regex literal where no value has ended', () => {
  for (const before of ['', 'x =', 'x = /**/', 'x = 1; /* c */']) assertRegexAfter(before);
  assertRegexAfter('x = /**//a/.test(s); y =');
  assert.deepEqual(named(`x = /**//\`/${AFTER}`), ['tests/unit/k.mjs']);
  const keywords = 'await case default delete do else extends in instanceof new of return throw typeof void yield';
  for (const keyword of keywords.split(' ')) assertRegexAfter(keyword);
  for (const head of ['for await', 'for', 'if', 'while', 'with']) assertRegexAfter(`${head} (a)`);
});

test('directImports reads a division where a value has ended', () => {
  for (const before of ['x = a', 'x = a[0]', 'x = a++', 'x = a--', 'x = (a)', "x = 's'", 'x = `t`', 'x = o.return']) {
    assertDivisionAfter(before);
  }
});

test('directImports reads a whole regex literal, with its classes and no more than its flags', () => {
  assert.deepEqual(named(`x = /b[a\`]/${AFTER}`), ['tests/unit/k.mjs']);
  assert.deepEqual(named('x = /a/ + \'import "./x.mjs"\';'), []);
});

test('directImports reads no comment as a regex literal, terminated or not', () => {
  assert.deepEqual(named("x = /* y / import './x.mjs' */ 1;"), []);
  assert.deepEqual(named("/* import './x.mjs';"), []);
});

test('directImports keeps an escaped character inside its string or template', () => {
  for (const escaped of [' ', 'n']) {
    for (const [quote, inner] of [
      ["'", '"'],
      ['"', "'"],
      ['`', "'"],
    ]) {
      const source = `s = ${quote}a\\${escaped} import ${inner}./x.mjs${inner}${quote};`;
      assert.deepEqual(named(source), [], source);
    }
  }
});

test('directImports finds where each template substitution starts and ends', () => {
  for (const source of [
    "t = `a ${/'/.test(s) || import('./k.mjs')}`;",
    "t = `${a.b || import('./k.mjs')}`;",
    "t = `${f({}, import('./k.mjs'))}`;",
    "function f() { const t = `a`; }\nimport './k.mjs';",
    "import './k.mjs'; t = `unterminated",
  ]) {
    assert.deepEqual(named(source), ['tests/unit/k.mjs'], source);
  }
});

test('directImports skips the whole shebang line', () => {
  assert.deepEqual(named("#!/usr/bin/env `\nimport './k.mjs';"), ['tests/unit/k.mjs']);
});

test('directImports reads a source that starts with a parenthesis or stops inside an import', () => {
  assert.deepEqual(named("(await import('./k.mjs'));"), ['tests/unit/k.mjs']);
  for (const source of ['const from', 'import', 'import(', "import('./x.mjs'"]) {
    assert.deepEqual(named(source), [], source);
  }
});

test('directImports reads only an import or from that names a plain string', () => {
  for (const source of ["o = { import: './x.mjs', y: 1 };", "from('./x.mjs');", 'import(/./g);']) {
    assert.deepEqual(named(source), [], source);
  }
});

test('directImports drops a bare specifier with a dot segment and the parent of the repo', () => {
  assert.deepEqual(named("import 'pkg/./x.mjs'; import '../../..';"), []);
});
