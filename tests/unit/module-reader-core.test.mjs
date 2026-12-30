import { test } from 'node:test';
import assert from 'node:assert/strict';
import { callSpans, readModule } from '../../core/skills/pull-work/scripts/module-reader-core.mjs';

const usesOf = (source) => readModule(source).uses.map(({ specifier, name }) => [specifier, name]);

test('exports lists each public name once in file order', () => {
  const source = [
    'export const a = 1, b = [2, 3], c = { d: 4 }',
    'export async function e() {}',
    'export function* f() {}',
    'export let [g, , h = 5, ...i] = list',
    'export var { j: { k }, ...l } = object;',
    'export default class M {}',
    "export { e as 'n m', f as default };",
    'export const o = `${a}}`, p = () => {',
    '  return 1;',
    '}',
    'const q = 2',
  ].join('\n');
  assert.deepEqual(readModule(source).exports, [
    'a',
    'b',
    'c',
    'e',
    'f',
    'g',
    'h',
    'i',
    'k',
    'l',
    'default',
    'n m',
    'o',
    'p',
  ]);
});

test('export from adds a use and a name, and a star goes to stars', () => {
  const found = readModule(
    "export * from './a.mjs';\nexport * as ns from './b.mjs';\nexport { c as d } from './c.mjs';",
  );
  assert.deepEqual(found.exports, ['ns', 'd']);
  assert.deepEqual(found.stars, ['./a.mjs']);
  assert.deepEqual(
    found.uses.map(({ specifier, name, line }) => [specifier, name, line]),
    [
      ['./a.mjs', null, 1],
      ['./b.mjs', null, 2],
      ['./c.mjs', 'c', 3],
    ],
  );
});

test('static imports give default and named uses, and a side-effect import none', () => {
  const source =
    "import a, { b as c, default as d } from './x.mjs';\nimport './y.mjs';\nconst e = { import: 1, export: 2 };";
  assert.deepEqual(usesOf(source), [
    ['./x.mjs', 'default'],
    ['./x.mjs', 'b'],
    ['./x.mjs', 'default'],
  ]);
});

test('a destructured dynamic import uses its keys, and a rest element the whole module', () => {
  assert.deepEqual(usesOf("const { a, b: c = 1 } = await import('./x.mjs');"), [
    ['./x.mjs', 'a'],
    ['./x.mjs', 'b'],
  ]);
  assert.deepEqual(usesOf("const { a, ...rest } = await import('./x.mjs');"), [['./x.mjs', null]]);
  assert.deepEqual(usesOf("const { a } = await import('./x.mjs').then(load);"), [['./x.mjs', null]]);
  assert.deepEqual(usesOf("await import(name); import(`./x.mjs`); import('./x.mjs' + y);"), []);
});

test('a namespace lists its members, also after catch and in a template', () => {
  const source = [
    "import * as one from './one.mjs';",
    "const two = await import('./two.mjs').catch(() => ({}));",
    'one.a(); `${two?.b}`; other.one; ({ one: 1 });',
  ].join('\n');
  assert.deepEqual(readModule(source).namespaces, [
    { specifier: './one.mjs', members: [{ name: 'a', line: 3 }], escapes: false },
    { specifier: './two.mjs', members: [{ name: 'b', line: 3 }], escapes: false },
  ]);
});

test('a namespace escapes when used any other way, but not when bound again', () => {
  const twice = "const m = await import('./x.mjs');\nm.a;\nconst m = await import('./x.mjs');\nm.b;";
  assert.deepEqual(
    readModule(twice).namespaces.map((space) => space.escapes),
    [false, false],
  );
  for (const use of ['run(m);', "m['a'];", 'export { m };']) {
    assert.equal(readModule(`import * as m from './x.mjs';\n${use}`).namespaces[0].escapes, true, use);
  }
});

const exportsOf = (source) => readModule(source).exports;
const HIDDEN = 'export const z = 1;';

test('nothing inside a comment is read', () => {
  for (const source of [
    `// ${HIDDEN}`,
    `/* ${HIDDEN} */`,
    `/* ${HIDDEN}`,
    `/* a / ${HIDDEN} */`,
    `x = /a/; /* ${HIDDEN} */`,
  ]) {
    assert.deepEqual(exportsOf(source), [], source);
  }
});

test('nothing inside a string is read, also after an escape', () => {
  for (const quote of ["'", '"']) {
    for (const inside of ['', `\\${quote} `, '\\ ']) {
      const source = `x = ${quote}${inside}${HIDDEN}${quote};`;
      assert.deepEqual(exportsOf(source), [], source);
    }
  }
});

test('template text is not read, also when escaped or never closed, and a substitution is code', () => {
  for (const source of [
    `x = \`\\n ${HIDDEN}\`;`,
    `x = \`\\ ${HIDDEN}\`;`,
    `x = \`${HIDDEN}`,
    `x = \`\${a.b} ${HIDDEN}\`;`,
    `x = \`\${/ ${HIDDEN} /}\`;`,
  ]) {
    assert.deepEqual(exportsOf(source), [], source);
  }
  assert.deepEqual(exportsOf(`{ \`a\` } ${HIDDEN}`), ['z']);
  assert.deepEqual(usesOf("x = `${ {} && await import('./x.mjs') }`;"), [['./x.mjs', null]]);
});

test('nothing inside a regular expression is read where a value may start', () => {
  for (const source of [
    `/ ${HIDDEN} /.test(s);`,
    `x = / ${HIDDEN} /;`,
    'x = /[ export const z ]/;',
    `function f() { return / ${HIDDEN} /; }`,
    `if (a) / ${HIDDEN} /.test(s);`,
    `run(); if (!a) / ${HIDDEN} /.test(s);`,
    `run(); while (a.b) / ${HIDDEN} /.test(s);`,
    `with (a) / ${HIDDEN} /.test(s);`,
    `for (;;) / ${HIDDEN} /.test(s);`,
    `for await (const x of y) / ${HIDDEN} /.test(x);`,
  ]) {
    assert.deepEqual(exportsOf(source), [], source);
  }
});

test('a slash after a value divides, so the code after it is read', () => {
  for (const value of ['f(a)', '(a)', 'a[0]', 'a++', 'a--', '`a`', 'a', "'a'", 'o.return']) {
    const source = `x = ${value} / 1; ${HIDDEN} y = 2 / 1;`;
    assert.deepEqual(exportsOf(source), ['z'], source);
  }
  assert.deepEqual(exportsOf(`('x'); ${HIDDEN}`), ['z']);
});

test('a hashbang line is not read', () => {
  assert.deepEqual(exportsOf('#!/usr/bin/env node export const z\nexport const a = 1;'), ['a']);
});

test('a declaration ends at a new line after a complete operand, and goes on otherwise', () => {
  for (const value of ['b', 'f()', 'c[0]', '{}', 'c++', 'c--', "'x'", '`x`']) {
    const source = `export const a = ${value}\nfoo, d = 1;`;
    assert.deepEqual(exportsOf(source), ['a'], source);
  }
  for (const value of ['c +\nfoo', 'typeof\nfoo', 'b\nin c', 'b\ninstanceof c', 'b\nof c', 'b\n+ c']) {
    const source = `export const a = ${value}, d = 1;`;
    assert.deepEqual(exportsOf(source), ['a', 'd'], source);
  }
  assert.deepEqual(exportsOf('export const a = function f() {}, d = 1;'), ['a', 'd']);
  assert.deepEqual(exportsOf('export const a = b; c(), d = 1;'), ['a']);
  assert.deepEqual(exportsOf('export const a = 1'), ['a']);
  assert.deepEqual(exportsOf('export const a = f(b), d = `${c}`, e = 1;'), ['a', 'd', 'e']);
  assert.deepEqual(exportsOf('export const a = `x${b, c}`, d = 1;'), ['a', 'd']);
});

test('every declarator and every pattern entry gives its names', () => {
  assert.deepEqual(exportsOf('export let a, b;'), ['a', 'b']);
  assert.deepEqual(exportsOf('export const { a } = x, b = 1;'), ['a', 'b']);
  assert.deepEqual(exportsOf('export const { a: { b } = {}, c } = d;'), ['b', 'c']);
  assert.deepEqual(exportsOf('export const [{ x }, [y]] = z;'), ['x', 'y']);
  assert.deepEqual(exportsOf('export function g() {}\nexport class K {}'), ['g', 'K']);
  assert.deepEqual(exportsOf('const e = { export: 1, import: 2 };'), []);
});

test('a computed key makes the dynamic import a whole use', () => {
  assert.deepEqual(usesOf("const { [key]: v } = await import('./x.mjs');"), [['./x.mjs', null]]);
});

test('only an import with from takes names, and an export list without from takes none', () => {
  assert.deepEqual(usesOf("import a from './x.mjs';"), [['./x.mjs', 'default']]);
  assert.deepEqual(usesOf("import { a } of './x.mjs';"), []);
  assert.deepEqual(usesOf('import a from name;'), []);
  assert.deepEqual(usesOf("export { a };\nrun('./x.mjs');"), []);
});

test('a use tells whether it is dynamic', () => {
  const dynamic = (source) => readModule(source).uses.map((use) => use.dynamic);
  assert.deepEqual(dynamic("import { a } from './x.mjs';\nexport * from './y.mjs';"), [false, false]);
  assert.deepEqual(dynamic("const { a } = await import('./x.mjs');"), [true]);
  assert.deepEqual(dynamic("run(await import('./x.mjs'));"), [true]);
});

test('a dynamic import takes one plain string, with or without a trailing comma', () => {
  assert.deepEqual(usesOf("import('./x.mjs',);"), [['./x.mjs', null]]);
  for (const source of ["import('./x.mjs', options);", "import('./x.mjs' y);", "a.import('./x.mjs');"]) {
    assert.deepEqual(usesOf(source), [], source);
  }
});

test('a namespace is bound when the awaited import ends its expression', () => {
  const bound = (tail) => readModule(`const m = await import('./x.mjs')${tail}`).namespaces.length;
  for (const tail of ['', ';', ', n = 1;', ')', '}', '\nm.a;', '.catch(load);', '.catch(() => 1);']) {
    assert.equal(bound(tail), 1, tail);
  }
  for (const tail of [' || other;', '.then(load);', '.catch(load).then(run);', '.catch(() => 1).then(run);']) {
    assert.equal(bound(tail), 0, tail);
  }
  assert.equal(readModule("try { const m = await import('./x.mjs') } catch (e) {}").namespaces.length, 1);
});

test('only const with await binds a namespace or keys, and anything else uses the whole module', () => {
  const whole = [['./x.mjs', null]];
  for (const source of [
    "const m = yield import('./x.mjs');",
    "const { a } = yield import('./x.mjs');",
    "let m = await import('./x.mjs');",
    "let { a } = await import('./x.mjs');",
    "for (const m of await import('./x.mjs')) {}",
    "for (const { a } of await import('./x.mjs')) {}",
    "const 'm' = await import('./x.mjs');",
    "{ a } = await import('./x.mjs');",
    "m = await import('./x.mjs');",
    "= await import('./x.mjs');",
    "a } = await import('./x.mjs');",
    "await import('./x.mjs');",
    "import('./x.mjs');",
  ]) {
    assert.deepEqual(usesOf(source), whole, source);
    assert.deepEqual(readModule(source).namespaces, [], source);
  }
});

test('a namespace member is a plain read, and every other use escapes', () => {
  const space = (use) => readModule(`import * as m from './x.mjs';\n${use}`).namespaces[0];
  for (const use of ['run(m, x);', 'm + x;', "m?.['a'];", 'm', 'm.']) {
    assert.deepEqual(space(use), { specifier: './x.mjs', members: [], escapes: true }, use);
  }
  for (const use of ['({ a: 1, m: 2 });', 'x = `m']) {
    assert.deepEqual(space(use), { specifier: './x.mjs', members: [], escapes: false }, use);
  }
  assert.equal(readModule("m;\nimport * as m from './x.mjs';").namespaces[0].escapes, true);
});

test('a source that stops in the middle of a statement is read without an error', () => {
  for (const source of [
    'export',
    'export *',
    'export {a',
    'export {a}',
    'export const',
    'export let a',
    'export const {a',
    'export const {a,',
    'import',
    'import a',
    'import a,',
    'import a from',
    'import {a',
    'import {a}',
    'import(',
    "import('./x.mjs'",
    "const m = await import('./x.mjs').",
    "const m = await import('./x.mjs').catch(",
  ]) {
    assert.doesNotThrow(() => readModule(source), source);
  }
  assert.deepEqual(exportsOf('export const'), []);
});

test('a bracket in a template that is never closed is text, not code', () => {
  assert.deepEqual(exportsOf('export const {[`)\\'), []);
  assert.deepEqual(readModule("const m = await import('./x.mjs').catch`(\\").namespaces, []);
});

test('callSpans gives the line of each called word and of its closing bracket', () => {
  const source = ["test('a', () => {", '  t.ok(`)', '${f(1)}`);', '});', "// g(', ')')", "const s = 'h(';"].join('\n');
  assert.deepEqual(callSpans(source), [
    { line: 1, end: 4 },
    { line: 2, end: 3 },
    { line: 3, end: 3 },
  ]);
});

test('callSpans ends an unclosed call on the last line, and a word without a bracket is no call', () => {
  assert.deepEqual(callSpans('f(a,\nb'), [{ line: 1, end: 2 }]);
  assert.deepEqual(callSpans('const a = b;'), []);
});
