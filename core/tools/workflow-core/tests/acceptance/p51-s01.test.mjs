import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const SCRIPT = 'core/skills/work-planner/scripts/product-map.mjs';
const MAP = '.workflow/product-map.json';
const BASE = { calc: ['src/'], ledger: ['src/ledger/'] };

const specText = (slug) => `# Behavior Spec - ${slug}

## Requirements

### R1 - ${slug} totals
- Rules:
  - It prints the total.
`;

const planText = (slug) => `# Plan - ${slug}

- Spec: [${slug}-spec.md](../../specs/${slug}-spec.md)
- Lane: standard
- Next: plan P01
- Oracle: \`tests/${slug}\`

## Phases

| # | Phase | Status | Covers | Detail |
|---|-------|--------|--------|--------|
`;

const mapText = (products) => `${JSON.stringify({ products }, null, 2)}\n`;

function setIgnoreCase(repo, value) {
  const res = spawnSync('git', ['config', 'core.ignorecase', String(value)], { cwd: repo.dir, encoding: 'utf8' });
  assert.equal(res.status, 0, `git config failed: ${res.stderr}`);
}

// A repository with a spec and a Plan per slug; `map` is the map file's text, or null for no map file.
function withRepo({ slugs = ['calc', 'ledger'], map = mapText(BASE) }, body) {
  const repo = tempRepo();
  try {
    for (const slug of slugs) {
      repo.write(`.workflow/specs/${slug}-spec.md`, specText(slug));
      repo.write(`.workflow/plans/${slug}/plan.md`, planText(slug));
      repo.write(`tests/${slug}/a.test.mjs`, 'export const a = 1;\n');
    }
    repo.write('src/total.mjs', 'export const total = 1;\n');
    repo.write('src/ledger/run.mjs', 'export const run = 1;\n');
    if (map !== null) repo.write(MAP, map);
    repo.commit('fixture');
    body(repo);
  } finally {
    repo.cleanup();
  }
}

const owner = (repo, ...paths) => repo.run(SCRIPT, ['owner', ...paths]);

function expectOwners(repo, paths, expected) {
  const r = owner(repo, ...paths);
  assert.equal(r.stdout, expected.map((line) => `${line}\n`).join(''), r.stderr);
  assert.equal(r.status, 0);
}

test('[R212-01] owner prints one line per path, in the order given', () => {
  withRepo({}, (repo) => {
    expectOwners(
      repo,
      ['src/total.mjs', 'src/ledger/run.mjs', 'tools/old.mjs'],
      ['src/total.mjs: calc', 'src/ledger/run.mjs: ledger', 'tools/old.mjs: no owner'],
    );
  });
});

test('[R212-02] two Products that list the same file both own it, in alphabetical order', () => {
  const map = mapText({ ledger: ['src/shared/spawn.mjs'], calc: ['src/shared/spawn.mjs'] });
  withRepo({ map }, (repo) => {
    expectOwners(repo, ['src/shared/spawn.mjs'], ['src/shared/spawn.mjs: calc, ledger']);
  });
});

test('[R212-03] a file inside an Oracle is owned by that Plan, also against a map folder', () => {
  withRepo({}, (repo) => {
    expectOwners(repo, ['tests/calc/a.test.mjs'], ['tests/calc/a.test.mjs: calc']);
  });
  withRepo({ map: mapText({ calc: ['src/'], ledger: ['src/ledger/', 'tests/'] }) }, (repo) => {
    expectOwners(repo, ['tests/calc/a.test.mjs'], ['tests/calc/a.test.mjs: calc']);
  });
});

test('[R212-04] owner with no map file prints No Product Map and exits 3', () => {
  withRepo({ map: null }, (repo) => {
    const r = owner(repo, 'src/total.mjs');
    assert.equal(r.stdout, 'No Product Map\n', r.stderr);
    assert.equal(r.status, 3);
    assert.equal(existsSync(join(repo.dir, MAP)), false);
  });
});

const withEntry = (entry) => mapText({ calc: ['src/', entry], ledger: ['src/ledger/'] });

const BROKEN = [
  ['text that is not JSON', '{ "products": {\n'],
  ['a second root key', `${JSON.stringify({ products: BASE, version: 1 }, null, 2)}\n`],
  ['a value that is no array', mapText({ calc: 'src/', ledger: ['src/ledger/'] })],
  ['a slug with no spec', mapText({ ...BASE, ghost: ['src/ghost/'] })],
  ['entry ../other/', withEntry('../other/')],
  ['entry src/./a.mjs', withEntry('src/./a.mjs')],
  ['entry /abs/x', withEntry('/abs/x')],
  ['entry C:/x', withEntry('C:/x')],
  ['entry with a backslash', withEntry('src\\a.mjs')],
  ['entry src/*.mjs', withEntry('src/*.mjs')],
  ['entry .workflow/x', withEntry('.workflow/x')],
  ['entry inside an Oracle', withEntry('tests/calc/a.test.mjs')],
];

test('[R212-05] a map that breaks a Data rule is named in one line, exits 2, and stays byte-identical', () => {
  for (const [name, map] of BROKEN) {
    withRepo({ map }, (repo) => {
      const before = readFileSync(join(repo.dir, MAP));
      const r = owner(repo, 'src/total.mjs');
      assert.match(r.stdout, /^Product Map not valid - [^\n]+\n$/, `${name}: ${r.stderr}`);
      assert.equal(r.status, 2, name);
      assert.deepEqual(readFileSync(join(repo.dir, MAP)), before, name);
    });
  }
});

test('[R212-06] letter case is folded only when core.ignorecase is true', () => {
  withRepo({}, (repo) => {
    setIgnoreCase(repo, true);
    expectOwners(repo, ['SRC/Ledger/Run.mjs'], ['SRC/Ledger/Run.mjs: ledger']);
    setIgnoreCase(repo, false);
    expectOwners(repo, ['SRC/Ledger/Run.mjs'], ['SRC/Ledger/Run.mjs: no owner']);
  });
});

test('[R212-07] the longest covering path decides, and a folder covers only the files under it', () => {
  const map = mapText({ calc: ['src/', 'src/ledger/tax.mjs'], ledger: ['src/ledger/'] });
  withRepo({ map }, (repo) => {
    expectOwners(
      repo,
      ['src/ledger/tax.mjs', 'src/ledgerx/run.mjs'],
      ['src/ledger/tax.mjs: calc', 'src/ledgerx/run.mjs: calc'],
    );
  });
});

test('[R212-08] owner with no path and an unknown verb are usage errors', () => {
  withRepo({}, (repo) => {
    for (const args of [['owner'], ['bogus', 'src/total.mjs']]) {
      const r = repo.run(SCRIPT, args);
      assert.equal(r.stdout, '', args.join(' '));
      assert.ok(r.stderr.startsWith('usage: node product-map.mjs'), `${args.join(' ')}: ${r.stderr}`);
      assert.equal(r.status, 2, args.join(' '));
    }
  });
});

test('[R212-09] an empty array and a missing key are valid, and one spec still reads the map', () => {
  withRepo({ map: mapText({ calc: [] }) }, (repo) => {
    expectOwners(repo, ['src/total.mjs'], ['src/total.mjs: no owner']);
  });
  withRepo({ slugs: ['calc'], map: mapText({ calc: ['src/'] }) }, (repo) => {
    expectOwners(repo, ['src/total.mjs'], ['src/total.mjs: calc']);
  });
});
