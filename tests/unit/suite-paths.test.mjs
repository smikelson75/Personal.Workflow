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

// Asserts the import that follows `prefix` is still seen as code, and `prefix` itself is untouched.
const rewritesAfter = (prefix) =>
  assert.equal(rewrite(`${prefix}import('./help.mjs');`), `${prefix}import('./old-help.mjs');`);

test('escapes in quoted strings and template text do not end them early', () => {
  for (const quote of ["'", '"', '`']) {
    const inner = quote === "'" ? '"./help.mjs"' : "'./help.mjs'";
    for (const escaped of ['n', ' ']) {
      unchanged(`const s = ${quote}\\${escaped} import(${inner})${quote};`);
    }
  }
});

test('unterminated comments and templates are left alone', () => {
  unchanged("/* import x from './help.mjs';");
  unchanged('const s = `abc');
});

test('quotes inside regex literals do not hide the code that follows', () => {
  rewritesAfter("/'/.test(s); ");
  rewritesAfter("s.replace(/['\"]/g, ''); ");
  rewritesAfter("s.replace(/a'b/g, ''); ");
  rewritesAfter("/* c *//'/.test(s); ");
  unchanged("const r = [/,/, \"from './help.mjs'\"];");
});

test('a regex literal may follow each expression keyword, including as the first token', () => {
  const keywords = 'await case delete do else in instanceof new of return throw typeof void yield';
  for (const keyword of keywords.split(' ')) {
    rewritesAfter(`${keyword} /'/; `);
    rewritesAfter(`x; ${keyword} /'/; `);
  }
});

test('a slash after a closing bracket, an update operator, or a keyword-named member divides', () => {
  rewritesAfter('x = (a) / 2; ');
  rewritesAfter('x = a[0] / 2; ');
  rewritesAfter('x = a++ / 2; ');
  rewritesAfter('x = a-- / 2; ');
  rewritesAfter('x = o.in / 2; ');
});

test('a slash opening a block comment is not read as a regex literal', () => {
  unchanged("/* a/ import('./help.mjs') */");
});

test('a brace that is only part of a regex literal does not start template text', () => {
  rewritesAfter('if (a) /}/.test(b);\n');
});

test('a shebang line is left alone', () => {
  unchanged("#!/usr/bin/env -S node --import './help.mjs'");
  assert.equal(
    rewrite("#!/usr/bin/env node\nimport './help.mjs';"),
    "#!/usr/bin/env node\nimport './old-help.mjs';",
  );
});

test('only a whole string argument of a rewritten form is a reference', () => {
  unchanged("import('./help.mjs' + query);");
  unchanged("new URL('./help.mjs', import.meta.url + query);");
  unchanged("new Worker('./help.mjs', import.meta.url);");
  unchanged("loader.import('./help.mjs');");
  unchanged("load(__dirname, 'help.mjs');");
  unchanged("import x from 'help.mjs';");
  unchanged("import x from 'data/./x.json';");
});

test('trailing arguments and commas do not hide a reference', () => {
  assert.equal(
    rewrite("import('./help.mjs', { with: {} });"),
    "import('./old-help.mjs', { with: {} });",
  );
  assert.equal(
    rewrite("new URL('./help.mjs', import.meta.url,);"),
    "new URL('./old-help.mjs', import.meta.url,);",
  );
});

test('form words used as the last identifier of a file are not references', () => {
  unchanged('export default resolve');
  unchanged('export default from');
});

test('the repo root is a target even when no file is tracked', () => {
  assert.equal(
    rewrite("new URL('../../', import.meta.url)", { tracked: new Set() }),
    "new URL('../../../', import.meta.url)",
  );
});

test('a quote in the new path is escaped', () => {
  const moves = new Map([['old/suite/help.mjs', "new/deep/er/it's.mjs"]]);
  assert.equal(rewrite("import './help.mjs';", { moves }), "import './it\\'s.mjs';");
});

test('the error names the whole multi-segment reference and any covering oracle stops it', () => {
  assert.throws(
    () => rewrite("join(__dirname, '.', 'data');", { oracles: ['other', 'old/suite'] }),
    (e) => e instanceof SuitePathError && e.literal === './data' && e.target === 'old/suite/data',
  );
});

test('the error message names the reference, the line, and the target', () => {
  assert.throws(
    () => rewrite("import './gone.mjs';"),
    (e) => {
      assert.match(e.message, /\.\/gone\.mjs/);
      assert.match(e.message, /\bline 1\b/);
      assert.match(e.message, /old\/suite\/gone\.mjs/);
      return true;
    },
  );
});

test('a bare dot or dot-dot specifier is rewritten and keeps a trailing slash', () => {
  assert.equal(
    rewrite("new URL('..', import.meta.url)"),
    "new URL('../../../old/', import.meta.url)",
  );
  assert.throws(
    () => rewrite("new URL('.', import.meta.url)"),
    (e) => e instanceof SuitePathError && e.target === 'old/suite',
  );
});

test('require and require.resolve with a relative literal are rewritten', () => {
  assert.equal(rewrite("require('./help.mjs');"), "require('./old-help.mjs');");
  assert.equal(
    rewrite("require('../../lib/util.mjs');"),
    "require('../../../lib/util.mjs');",
  );
  assert.equal(rewrite("require.resolve('./help.mjs');"), "require.resolve('./old-help.mjs');");
});

test('require as a member name or with a non-literal argument is unchanged', () => {
  unchanged("x.require('./help.mjs');");
  unchanged("x.require.resolve('./help.mjs');");
  unchanged("require('./help.mjs' + query);");
  unchanged("require('lodash');");
});

test('only require.resolve takes a specifier, not another require member or another resolve', () => {
  unchanged("require.cache('./help.mjs');");
  unchanged("path.resolve('./help.mjs');");
  unchanged("resolve('./help.mjs');");
});

test('a bare dot naming an unmoved folder keeps a trailing slash', () => {
  assert.equal(
    rewrite("new URL('.', import.meta.url)", { oracles: [] }),
    "new URL('../../../old/suite/', import.meta.url)",
  );
});

test('an oracle path with repeated trailing slashes still covers its folder', () => {
  assert.throws(
    () => rewrite("join(__dirname, 'data');", { oracles: ['old/suite//'] }),
    (e) => e instanceof SuitePathError && e.target === 'old/suite/data',
  );
});

test('require and require.resolve find an extensionless literal among .js, .json, and .node files', () => {
  const tracked = new Set([...OPTIONS.tracked, 'old/suite/tool.js', 'lib/util.json', 'old/suite/cfg.node']);
  assert.equal(rewrite("require('./tool');", { tracked }), "require('../../../old/suite/tool');");
  assert.equal(rewrite("require('../../lib/util');", { tracked }), "require('../../../lib/util');");
  assert.equal(rewrite("require.resolve('./cfg');", { tracked }), "require.resolve('../../../old/suite/cfg');");
});

test('a moved extensionless require reaches its moved path with the extension', () => {
  const moves = new Map([...OPTIONS.moves, ['old/suite/tool.js', 'new/deep/er/old-tool.js']]);
  const tracked = new Set([...OPTIONS.tracked, 'old/suite/tool.js']);
  assert.equal(rewrite("require('./tool');", { moves, tracked }), "require('./old-tool.js');");
});

test('a tracked file wins over a folder of the same name and is checked for drops', () => {
  const tracked = new Set([...OPTIONS.tracked, 'old/suite/data.json']);
  assert.equal(rewrite("require('./data');", { tracked }), "require('../../../old/suite/data');");
  assert.throws(
    () => rewrite("require('./data');", { tracked, dropped: new Set(['old/suite/data.json']) }),
    (e) => e instanceof SuitePathError && e.target === 'old/suite/data.json' && e.line === 1,
  );
});

test('import and new URL forms do not resolve extensions', () => {
  const tracked = new Set([...OPTIONS.tracked, 'old/suite/tool.js']);
  assert.equal(rewrite("import t from './tool';", { tracked }), "import t from './tool';");
  assert.equal(rewrite("new URL('./tool', import.meta.url);", { tracked }), "new URL('./tool', import.meta.url);");
});

test('a join literal ending in a slash keeps the slash on its last segment, while resolve does not', () => {
  assert.equal(rewrite("join(__dirname, '../../');"), "join(__dirname, '..', '..', '../');");
  assert.equal(rewrite("resolve(__dirname, '../../');"), "resolve(__dirname, '..', '..', '..');");
});

test('require of a tracked file name does not add an extension to it', () => {
  const tracked = new Set([...OPTIONS.tracked, 'old/suite/help.mjs.js']);
  assert.equal(rewrite("require('./help.mjs');", { tracked }), "require('./old-help.mjs');");
});
