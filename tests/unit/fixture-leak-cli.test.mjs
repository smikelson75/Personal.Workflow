import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_URL = new URL('../../.github/skills/pull-work/scripts/fixture-leak.mjs', import.meta.url).href;
const SCRIPT_PATH = fileURLToPath(SCRIPT_URL);
const slash = (p) => p.split('\\').join('/');

class Exit extends Error {
  constructor(code) {
    super(`exit ${code}`);
    this.code = code;
  }
}

let runs = 0;

// Runs the command line in-process: every global is restored before the caller asserts.
async function runCli(args, argv1 = SCRIPT_PATH) {
  const saved = {
    out: process.stdout.write,
    err: process.stderr.write,
    log: console.log,
    exit: process.exit,
    argv: process.argv,
  };
  const out = [];
  const err = [];
  let exitCode;
  let exited = false;
  try {
    process.stdout.write = (chunk) => (out.push(String(chunk)), true);
    process.stderr.write = (chunk) => (err.push(String(chunk)), true);
    console.log = (...parts) => out.push(`${parts.join(' ')}\n`);
    process.exit = (code) => {
      throw new Exit(code);
    };
    process.argv = argv1 === null ? [process.execPath] : [process.execPath, argv1, ...args];
    try {
      await import(`${SCRIPT_URL}?run=${++runs}`);
    } catch (e) {
      if (!(e instanceof Exit)) throw e;
      exited = true;
      exitCode = e.code;
    }
  } finally {
    process.stdout.write = saved.out;
    process.stderr.write = saved.err;
    console.log = saved.log;
    process.exit = saved.exit;
    process.argv = saved.argv;
    process.exitCode = undefined;
  }
  return { stdout: out.join(''), stderr: err.join(''), exited, exitCode };
}

let root;
let paths;
const write = (p, text) => {
  mkdirSync(join(p, '..'), { recursive: true });
  writeFileSync(p, text);
};

before(() => {
  root = mkdtempSync(join(tmpdir(), 'fixture-leak-cli-'));
  paths = {
    spec: join(root, 'spec.md'),
    specDir: join(root, 'specs'),
    tests: join(root, 'tests'),
    src: join(root, 'src'),
    phase: join(root, 'phase.md'),
    clean: join(root, 'clean'),
    edge: join(root, 'edge'),
  };
  write(paths.spec, '# Spec\n\nThe total reads Bob Example total from the ledger.\n');
  write(join(paths.specDir, 'one.md'), 'first spec file mentions Alice Example total\n');
  write(join(paths.specDir, 'two.md'), 'second spec file mentions Bob Example total\n');
  write(
    join(paths.tests, 'nested', 't.test.mjs'),
    [
      "import x from 'skipped import literal';",
      'assert.equal(a, "Alice Example total");',
      'assert.equal(b, "Bob Example total");',
      'assert.equal(c, "Carol Example total");',
      'assert.equal(d, "Dave Example total");',
      'assert.equal(e, "config.settings.json");',
      'assert.equal(f, "Stryker was here!");',
      '',
    ].join('\n'),
  );
  write(
    paths.phase,
    [
      '# P1',
      '',
      '## S05 - the card',
      '',
      '- Goal: report Carol Example total.',
      '',
      '## S06 - another card',
      '',
      '- Goal: report Dave Example total.',
      '',
    ].join('\n'),
  );
  write(
    join(paths.src, 'total.mjs'),
    [
      '// header',
      'const a = 1;',
      "const alice = 'Alice Example total';",
      "const bob = 'Bob Example total';",
      "const carol = 'Carol Example total';",
      "const config = 'config.settings.json';",
      "const stryker = 'Stryker was here!';",
      '',
    ].join('\n'),
  );
  write(join(paths.src, 'nested', 'deep.mjs'), "// deep\nconst dave = 'Dave Example total';\n");
  write(join(paths.src, 'skip.test.mjs'), "const alice = 'Alice Example total';\n");
  // Two spec files that only form the test literal when glued end to end; a phase file with a card named like a missing id.
  write(join(paths.edge, 'specs', 'a.md'), 'the alpha beta');
  write(join(paths.edge, 'specs', 'b.md'), 'Gamma delta here');
  write(join(paths.edge, 'tests', 'e.test.mjs'), 'assert.equal(a, "alpha betaGamma delta");\nassert.equal(b, "Eve Example total");\n');
  write(join(paths.edge, 'src', 'e.mjs'), "const a = 'alpha betaGamma delta';\nconst b = 'Eve Example total';\n");
  write(join(paths.edge, 'phase.md'), '# P1\n\n## undefined - not a card\n\n- Goal: report Eve Example total.\n');
  write(join(paths.clean, 'ok.mjs'), "const fine = 'nothing of the tests here';\n");
  write(join(paths.clean, 'crlf.mjs'), "// one\r\n// two\r\nconst alice = 'Alice Example total';\r\n");
});

after(() => {
  rmSync(root, { recursive: true, force: true });
});

const hitLine = (file, line, lit) => `${slash(file)}:${line}: test literal ${JSON.stringify(lit)}`;
const lines = (stdout) => stdout.split('\n').filter(Boolean);

test('reports each test literal found in a product file, with its path, line and the hit count, and exits 1', async () => {
  const r = await runCli(['--spec', paths.spec, '--tests', paths.tests, '--src', paths.src, '--phase', paths.phase, '--card', 'S05']);
  assert.equal(r.exited, true);
  assert.equal(r.exitCode, 1);
  assert.equal(r.stderr, '');
  const out = lines(r.stdout);
  const total = join(paths.src, 'total.mjs');
  assert.deepEqual(out.slice(0, -1).sort(), [
    hitLine(join(paths.src, 'nested', 'deep.mjs'), 2, 'Dave Example total'),
    hitLine(total, 3, 'Alice Example total'),
    hitLine(total, 7, 'Stryker was here!'),
  ].sort());
  assert.equal(out[out.length - 1], 'fixture-leak: 3 hits');
});

test('a literal in the spec, in the named card, or a contract string is not reported', async () => {
  const r = await runCli(['--spec', paths.spec, '--tests', paths.tests, '--src', paths.src, '--phase', paths.phase, '--card', 'S05']);
  const text = r.stdout;
  assert.equal(text.includes('Bob Example total'), false);
  assert.equal(text.includes('Carol Example total'), false);
  assert.equal(text.includes('config.settings.json'), false);
  assert.equal(text.includes('skipped import literal'), false);
});

test('a test file under the source paths is never searched', async () => {
  const r = await runCli(['--spec', paths.spec, '--tests', paths.tests, '--src', paths.src]);
  assert.equal(r.stdout.includes('skip.test.mjs'), false);
});

test('without a phase and card, no card text counts as spec', async () => {
  const bare = await runCli(['--spec', paths.spec, '--tests', paths.tests, '--src', paths.src]);
  assert.equal(bare.stdout.includes('Carol Example total'), true);
  assert.equal(bare.stdout.includes('Dave Example total'), true);
  const phaseOnly = await runCli(['--spec', paths.spec, '--tests', paths.tests, '--src', paths.src, '--phase', paths.phase]);
  assert.equal(phaseOnly.stdout.includes('Carol Example total'), true);
  const cardOnly = await runCli(['--spec', paths.spec, '--tests', paths.tests, '--src', paths.src, '--card', 'S05']);
  assert.equal(cardOnly.stdout.includes('Carol Example total'), true);
  assert.equal(lines(cardOnly.stdout).pop(), 'fixture-leak: 4 hits');
});

test('a phase file that does not exist is ignored', async () => {
  const r = await runCli([
    '--spec', paths.spec, '--tests', paths.tests, '--src', paths.src,
    '--phase', join(root, 'missing-phase.md'), '--card', 'S05',
  ]);
  assert.equal(r.exitCode, 1);
  assert.equal(r.stdout.includes('Carol Example total'), true);
});

test('a card id that is not in the phase file adds nothing to the spec', async () => {
  const r = await runCli(['--spec', paths.spec, '--tests', paths.tests, '--src', paths.src, '--phase', paths.phase, '--card', 'S99']);
  assert.equal(r.stdout.includes('Carol Example total'), true);
  assert.equal(r.stdout.includes('Dave Example total'), true);
});

test('every file of a spec directory counts, and every listed path is read', async () => {
  const r = await runCli(['--spec', paths.specDir, paths.spec, '--tests', paths.tests, '--src', paths.src]);
  const out = lines(r.stdout);
  assert.equal(r.stdout.includes('Alice Example total'), false);
  assert.equal(r.stdout.includes('Bob Example total'), false);
  assert.equal(out[out.length - 1], 'fixture-leak: 3 hits');
});

test('paths that do not exist, stray words and unknown flags are ignored', async () => {
  const r = await runCli([
    'stray', '--bogus', 'value',
    '--spec', join(root, 'no-such-spec.md'), paths.spec,
    '--tests', join(root, 'no-such-tests'), paths.tests,
    '--src', join(root, 'no-such-src'), paths.src,
  ]);
  assert.equal(r.exitCode, 1);
  assert.equal(r.stderr, '');
  assert.equal(lines(r.stdout).pop(), 'fixture-leak: 4 hits');
});

test('with no leak the only line is the zero count and it exits 0', async () => {
  const r = await runCli(['--spec', paths.spec, '--tests', paths.tests, '--src', join(paths.clean, 'ok.mjs')]);
  assert.equal(r.stdout, 'fixture-leak: 0 hits\n');
  assert.equal(r.exited, true);
  assert.equal(r.exitCode, 0);
});

test('line numbers hold for CRLF files', async () => {
  const r = await runCli(['--spec', paths.spec, '--tests', paths.tests, '--src', join(paths.clean, 'crlf.mjs')]);
  assert.equal(r.stdout, `${hitLine(join(paths.clean, 'crlf.mjs'), 3, 'Alice Example total')}\nfixture-leak: 1 hits\n`);
  assert.equal(r.exitCode, 1);
});

test('spec files are separate texts: a literal that only forms across the end of one and the start of the next is not in the spec', async () => {
  const r = await runCli(['--spec', join(paths.edge, 'specs'), '--tests', join(paths.edge, 'tests'), '--src', join(paths.edge, 'src'), '--phase', paths.phase]);
  assert.equal(r.stdout.includes('alpha betaGamma delta'), true);
});

test('a phase file without a card id adds no card text, whatever its headings say', async () => {
  const r = await runCli(['--spec', paths.spec, '--tests', join(paths.edge, 'tests'), '--src', join(paths.edge, 'src'), '--phase', join(paths.edge, 'phase.md')]);
  assert.equal(r.stdout.includes('Eve Example total'), true);
  assert.equal(r.exitCode, 1);
});

test('imported as a library, the command line does not run', async () => {
  for (const argv1 of [join(root, 'other-script.mjs'), null]) {
    const r = await runCli(['--tests', paths.tests, '--src', paths.src], argv1);
    assert.deepEqual(r, { stdout: '', stderr: '', exited: false, exitCode: undefined });
  }
});

test('files are classified by their path inside the working folder: a tests ancestor outside it does not hide a product file, tests inside it do', async () => {
  const saved = process.cwd();
  const spec = join(root, 'spec.md');
  const lit = "const alice = 'Alice Example total';\n";
  write(join(root, 'tests', 'app', 'src', 'p.mjs'), lit);
  write(join(root, 'work', 'tests', 'q.mjs'), lit);
  write(join(root, 'work', 'src', 'r.mjs'), lit);
  try {
    process.chdir(join(root, 'tests', 'app'));
    const outside = await runCli(['--spec', spec, '--tests', join(paths.tests, 'nested'), '--src', join(root, 'tests', 'app', 'src', 'p.mjs')]);
    assert.equal(outside.stdout.includes('p.mjs:1: test literal "Alice Example total"'), true);
    process.chdir(join(root, 'work'));
    const inside = await runCli(['--spec', spec, '--tests', join(paths.tests, 'nested'), '--src', join(root, 'work', 'tests', 'q.mjs'), join(root, 'work', 'src', 'r.mjs')]);
    assert.equal(inside.stdout.includes('q.mjs'), false);
    assert.equal(inside.stdout.includes('r.mjs:1: test literal "Alice Example total"'), true);
  } finally {
    process.chdir(saved);
  }
});
