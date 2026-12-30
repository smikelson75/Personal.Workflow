import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readModule } from '../../core/skills/pull-work/scripts/module-reader-core.mjs';
import {
  changedNamed,
  moduleHits,
  readPublicFunctions,
  suiteLines,
  usersOf,
} from '../../core/skills/pull-work/scripts/public-functions-core.mjs';

const file = (path, source, kind = 'production') => ({ path, kind, module: readModule(source) });
const hits = (files, ignoreCase = false) =>
  moduleHits({ path: 'src/m.mjs', files, ignoreCase }).map(({ name, hit }) => `${name}:${hit}`);
const MODULE = file('src/m.mjs', 'export const a = 1;\nexport const b = 2;');

const importsA = (specifier) => `import { a } from '${specifier}';`;

test('only a relative specifier names a module, without its query and with its escapes decoded', () => {
  const unused = (path, user, specifier) =>
    moduleHits({
      path,
      files: [file(path, 'export const a = 1;'), file(user, importsA(specifier))],
      ignoreCase: false,
    }).length;
  assert.equal(unused('src/m.mjs', 'bin/c.mjs', '../src/m.mjs?x#y'), 0);
  assert.equal(unused('src/m n.mjs', 'src/n.mjs', './m%20n.mjs'), 0);
  for (const [path, specifier] of [
    ['out.mjs', '../../out.mjs'],
    ['bin/a/b.mjs', './a%2fb.mjs'],
    ['bin/%zz.mjs', './%zz.mjs'],
    ['bin/a\\b.mjs', './a\\\\b.mjs'],
    ['pkg', 'pkg'],
  ]) {
    assert.equal(unused(path, 'bin/c.mjs', specifier), 1, specifier);
  }
});

test('usersOf names the files that use a name, a whole use as a use of every name, and never the module', () => {
  const files = [
    file('src/M.mjs', "import { a } from './M.mjs';\nexport const a = 1;\nexport const b = 2;"),
    file('t/a.test.mjs', importsA('../src/m.mjs'), 'test'),
    file('t/b.test.mjs', "run(await import('../src/m.mjs'));", 'test'),
    file('t/c.test.mjs', "import * as m from '../src/m.mjs';\nm.b;", 'test'),
  ];
  const users = (name, ignoreCase) => usersOf({ path: 'src/m.mjs', name, files, ignoreCase });
  assert.deepEqual(users('a', true), ['t/a.test.mjs', 't/b.test.mjs']);
  assert.deepEqual(users('b', true), ['t/b.test.mjs', 't/c.test.mjs']);
  assert.deepEqual(usersOf({ path: 'src/M.mjs', name: 'a', files, ignoreCase: false }), []);
});

test('a test namespace uses its members, or all names when it escapes or is not bound', () => {
  const inTest = (source) => hits([MODULE, file('t/x.test.mjs', source, 'test')]);
  const bound = "import * as m from '../src/m.mjs';\n";
  assert.deepEqual(inTest(`${bound}m.a;`), ['a:tests', 'b:unused']);
  assert.deepEqual(inTest(`${bound}run(m);`), ['a:tests', 'b:tests']);
  assert.deepEqual(inTest(`${bound}m.a;\nrun(await import('../src/m.mjs'));`), ['a:tests', 'b:tests']);
});

test('a production namespace uses all names, and a module never uses itself', () => {
  assert.deepEqual(hits([MODULE, file('bin/c.mjs', "import * as m from '../src/m.mjs';\nm.a;")]), []);
  const own = file('src/m.mjs', "import { a } from './m.mjs';\nexport const a = 1;");
  assert.deepEqual(hits([own]), ['a:unused']);
});

test('a star offers the names of its targets but not their default, each file once', () => {
  const files = [
    file('src/m.mjs', "export * from './n.mjs';\nexport const a = 1;"),
    file('src/n.mjs', "export * from './o.mjs';\nexport default 1;\nexport const b = 2;"),
    file('src/o.mjs', "export * from './n.mjs';\nexport const c = 3;"),
    file('bin/c.mjs', "import { c } from '../src/m.mjs';"),
  ];
  assert.deepEqual(hits(files), ['a:unused', 'b:unused']);
});

const suite = (path, source, listed = [], card = 'S01') => ({ path, card, listed, module: readModule(source) });
const linesOf = (suites, ignoreCase = false) =>
  suiteLines({ suites, ignoreCase, counts: (path) => path.startsWith('src/') });

test('readPublicFunctions reads the sub-bullets directly below the field, with or without backticks', () => {
  const section = [
    '- **Public functions:**',
    '  - `src/m.mjs: a(x) -> number - used by bin/c.mjs`',
    '  - src/m.mjs: $b - used by bin/c.mjs',
    '  - no colon here',
    '  - src/m.mjs: (x) -> number',
    '- **Done when:** PENDING',
    '  - src/m.mjs: late()',
  ].join('\r\n');
  assert.deepEqual(readPublicFunctions(section), [
    { path: 'src/m.mjs', name: 'a' },
    { path: 'src/m.mjs', name: '$b' },
  ]);
  assert.deepEqual(readPublicFunctions('- **Public functions:** none\n  - src/m.mjs: a()'), []);
  assert.deepEqual(readPublicFunctions('- **Kind:** build'), []);
});

test('suite lines are in path, line, and name order, one per file and name, at the first use', () => {
  const second = suite('t/unit/b.test.mjs', "import { z } from '../../src/m.mjs';");
  const first = suite(
    't/unit/a.test.mjs',
    "import * as m from '../../src/m.mjs';\nm.d; m.c;\nimport { b } from '../../src/n.mjs';\nm.c; m.b;",
  );
  assert.deepEqual(linesOf([second, first]), [
    'Unlisted function: t/unit/a.test.mjs:2 c - S01',
    'Unlisted function: t/unit/a.test.mjs:2 d - S01',
    'Unlisted function: t/unit/a.test.mjs:3 b - S01',
    'Unlisted function: t/unit/b.test.mjs:1 z - S01',
  ]);
});

test('a listed path and a used path that differ in letter case are the same only with ignoreCase', () => {
  const one = suite('t/unit/a.test.mjs', "import { a } from '../../src/m.mjs';", [{ path: 'src/M.mjs', name: 'a' }]);
  assert.deepEqual(linesOf([one], true), []);
  assert.deepEqual(linesOf([one]), ['Unlisted function: t/unit/a.test.mjs:1 a - S01']);
});

test('a changed path that differs from a Card path in letter case is named only with ignoreCase', () => {
  const args = { files: ['src/M.mjs'], deleted: [], changed: ['src/m.mjs'] };
  assert.deepEqual(changedNamed({ ...args, ignoreCase: true }), ['src/m.mjs']);
  assert.deepEqual(changedNamed({ ...args, ignoreCase: false }), []);
});

test('a deleted path gives no line, and a glob entry names the changed paths it matches', () => {
  const changed = ['src/gone.mjs', 'src/a.mjs', 'src/b.txt'];
  assert.deepEqual(
    changedNamed({ files: ['src/gone.mjs', 'src/*.mjs'], deleted: ['src/gone.mjs'], changed, ignoreCase: false }),
    ['src/a.mjs'],
  );
  assert.deepEqual(
    changedNamed({ files: ['src/gone.mjs'], deleted: ['src/gone.mjs'], changed, ignoreCase: false }),
    [],
  );
});

test('a module that does not count and a bare specifier give no line, and an unbound whole use is not checked', () => {
  const source = "import fs from 'node:fs';\nimport x from 'pkg';\nimport { h } from '../helpers.mjs';\n";
  assert.deepEqual(linesOf([suite('t/unit/a.test.mjs', source)]), []);
  assert.deepEqual(linesOf([suite('t/unit/a.test.mjs', "run(await import('../../src/m.mjs'));")]), [
    'Not checked: t/unit/a.test.mjs - uses src/m.mjs as a whole',
  ]);
});

test('a deleted glob entry names nothing, and an entry of only stars is a glob', () => {
  const args = { changed: ['a.mjs'], ignoreCase: false };
  assert.deepEqual(changedNamed({ ...args, files: ['*.mjs'], deleted: ['*.mjs'] }), []);
  assert.deepEqual(changedNamed({ ...args, files: ['*'], deleted: [] }), ['a.mjs']);
});

test('a specifier that is not relative from its start, or that names the parent of the root, gives no path', () => {
  for (const [path, specifier] of [
    ['bin/pkg/m.mjs', 'pkg/./m.mjs'],
    ['..', '.././..'],
  ]) {
    const files = [file(path, 'export const a = 1;'), file('bin/c.mjs', importsA(specifier))];
    assert.equal(moduleHits({ path, files, ignoreCase: false }).length, 1, specifier);
  }
});

test('a star or an import of a package is skipped, and a module that is not among the files has no hits', () => {
  const files = [
    file('src/m.mjs', "export * from 'pkg';\nexport const a = 1;"),
    file('bin/c.mjs', "import x from 'pkg';"),
  ];
  assert.deepEqual(hits(files, true), ['a:unused']);
  assert.deepEqual(hits([]), []);
});

test('only the namespaces of the module itself decide how a test file uses it, and one escape uses all', () => {
  const inTest = (source) => hits([MODULE, file('t/x.test.mjs', source, 'test')]);
  const other = "import * as n from '../src/n.mjs';\nn.a;\nrun(await import('../src/m.mjs'));";
  assert.deepEqual(inTest(other), ['a:tests', 'b:tests']);
  const twice = "import * as x from '../src/m.mjs';\nimport * as y from '../src/m.mjs';\nrun(x);\ny.a;";
  assert.deepEqual(inTest(twice), ['a:tests', 'b:tests']);
});

test('the field is found on any line, only at the start of a line, with trailing space, and with LF ends', () => {
  const field = '- **Public functions:**';
  const entry = '  - src/m.mjs: a()';
  const listed = [{ path: 'src/m.mjs', name: 'a' }];
  assert.deepEqual(readPublicFunctions(['- **Kind:** build', `${field}  `, entry].join('\n')), listed);
  assert.deepEqual(readPublicFunctions([`see ${field}`, entry].join('\n')), []);
  assert.deepEqual(readPublicFunctions([entry, '- **Kind:** build'].join('\n')), []);
});

test('an entry loses only backticks around the whole of it, and needs a path before the colon', () => {
  const read = (entry) => readPublicFunctions(`- **Public functions:**\n  - ${entry}`);
  assert.deepEqual(read('`src/m.mjs: a()`  '), [{ path: 'src/m.mjs', name: 'a' }]);
  assert.deepEqual(read('src/m.mjs: `a`'), []);
  assert.equal(
    read('`src/m.mjs: a()` - used by bin/c.mjs').some((found) => found.path === 'src/m.mjs'),
    false,
  );
  assert.deepEqual(read(': a()'), []);
});

const wholeLines = (source) => linesOf([suite('t/unit/a.test.mjs', source)]);
const notChecked = (name) => `Not checked: t/unit/a.test.mjs - uses src/${name}.mjs as a whole`;

test('a suite uses a module as a whole by its own bindings alone', () => {
  const m = "'../../src/m.mjs'";
  const n = "'../../src/n.mjs'";
  const listed = [
    { path: 'src/m.mjs', name: 'a' },
    { path: 'src/n.mjs', name: 'a' },
  ];
  const lines = (source) => linesOf([suite('t/unit/a.test.mjs', source, listed)]);
  assert.deepEqual(lines(`run(await import(${m}));\nimport * as n from ${n};\nn.a;`), [notChecked('m')]);
  assert.deepEqual(lines(`import * as m from ${m};\nimport * as n from ${n};\nm.a;\nn.a;`), []);
  assert.deepEqual(lines(`import * as m from ${m};\nrun(m);`), [notChecked('m')]);
  assert.deepEqual(lines(`import * as x from ${m};\nimport * as y from ${m};\nrun(x);\ny.a;`), [notChecked('m')]);
});

test('a whole use of a package gives no line, and whole modules are in path order', () => {
  assert.deepEqual(wholeLines("run(await import('pkg'));"), []);
  assert.deepEqual(wholeLines("run(await import('../../src/n.mjs'), await import('../../src/m.mjs'));"), [
    notChecked('m'),
    notChecked('n'),
  ]);
});
