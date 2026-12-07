import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, delimiter, dirname, join, sep } from 'node:path';
import { repoRoot, tempRepo } from '../../.github/tools/workflow-core/support/harness.mjs';

const WIN = process.platform === 'win32';
const OPTS = { skip: WIN ? false : 'needs win32 (.cmd stubs)' };

const ADDONS = {
  csharp: ['dotnet-editorconfig', 'stryker-dotnet'],
  'node-javascript': ['eslint-javascript', 'stryker-javascript', 'vitest-javascript'],
  'node-typescript': ['eslint-typescript', 'stryker-typescript', 'vitest-typescript'],
};

const STUB = `import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const argv = process.argv.slice(2);
function walk(root, rel, out) {
  for (const name of readdirSync(join(root, rel))) {
    const r = rel ? rel + '/' + name : name;
    if (statSync(join(root, r)).isDirectory()) walk(root, r, out);
    else out[r] = readFileSync(join(root, r), 'utf8');
  }
}
let plugin = null;
const i = argv.indexOf('--plugin-dir');
if (i >= 0 && argv[i + 1] && existsSync(argv[i + 1])) {
  plugin = {};
  walk(argv[i + 1], '', plugin);
}
writeFileSync(process.env.WF_STUB_OUT, JSON.stringify({ name: 'stub', argv, cwd: process.cwd(), plugin }));
process.exit(Number(process.env.WF_STUB_EXIT ?? 0));
`;

function put(root, rel, text) {
  const target = join(root, rel);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, text);
}

function makeHome() {
  const repo = tempRepo();
  const dir = realpathSync.native(repo.dir);
  for (const f of ['launch.mjs', 'launch.cmd']) {
    const src = join(repoRoot, 'home', f);
    if (existsSync(src)) copyFileSync(src, join(dir, f));
  }
  put(dir, '.git/personal-workflow/manifest.json', '{"version":"3f9a2c1","status":"complete","files":[]}');
  for (const [id, skills] of Object.entries(ADDONS)) {
    for (const skill of skills) {
      const link = skill.startsWith('stryker-') ? '\nSee [protocol](../mutation-testing/protocol.md)\n' : '\n\n';
      put(dir, `.workflow-core/language-addons/${id}/${skill}/SKILL.md`, `# ${skill}${link}`);
    }
  }
  put(dir, '.workflow-core/language-addons/csharp/dotnet-editorconfig/references/BASELINE.md', '# baseline for csharp\n');
  put(dir, '.workflow-core/language-addons/mutation-testing/protocol.md', '# mutation protocol\n');
  mkdirSync(join(dir, '.workflow-core/hooks/scripts'), { recursive: true });
  copyFileSync(join(repoRoot, '.github/hooks/scripts/guard-locked-tests.mjs'), join(dir, '.workflow-core/hooks/scripts/guard-locked-tests.mjs'));
  return { repo, dir };
}

function makeProject(stack) {
  const repo = tempRepo();
  const dir = realpathSync.native(repo.dir);
  repo.write('tests/acceptance/add.test.mjs', "test('add', () => {});\n");
  repo.write('src/add.mjs', 'export const add = (a, b) => a + b;\n');
  const lock = repo.commit('tests');
  repo.write('AGENTS.md', `# Project\n\n- Stack: ${stack}\n`);
  repo.write(
    '.workflow/plans/calc/plan.md',
    ['# calc plan', '', '- Spec: [calc-spec.md](../../specs/calc-spec.md)', '- Lane: standard', '- Next: P01 S02', `- Tests locked: \`${lock}\``, '- Oracle: `tests/acceptance/`', ''].join('\n'),
  );
  repo.commit('plan');
  return { repo, dir, lock };
}

function makeBin() {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'wfbin-')));
  const bin = join(root, 'bin');
  mkdirSync(bin);
  put(bin, 'claude.cmd', '@node "%~dp0stub.mjs" %*\r\n');
  put(bin, 'copilot.cmd', '@node "%~dp0stub.mjs" %*\r\n');
  put(bin, 'stub.mjs', STUB);
  return { root, bin };
}

function setup(stack) {
  const home = makeHome();
  home.repo.commit('home');
  const project = makeProject(stack);
  const b = makeBin();
  return {
    home,
    project,
    b,
    cleanup() {
      home.repo.cleanup();
      project.repo.cleanup();
      rmSync(b.root, { recursive: true, force: true });
    },
  };
}

function launch(env, harness, args = [], tag = harness) {
  const out = join(env.b.root, `${tag}.json`);
  const vars = {};
  for (const [k, v] of Object.entries(process.env)) if (k.toLowerCase() !== 'path') vars[k] = v;
  vars.PATH = `${env.b.bin}${delimiter}${process.env.PATH ?? process.env.Path ?? ''}`;
  vars.WF_STUB_OUT = out;
  const res = spawnSync(process.execPath, [join(env.home.dir, 'launch.mjs'), harness, ...args], {
    cwd: env.project.dir,
    env: vars,
    encoding: 'utf8',
  });
  const record = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : null;
  return { res, record };
}

function lines(res) {
  return `${res.stdout}\n${res.stderr}`.split(/\r?\n/);
}

test('[R38-19] launch claude for node-javascript prints its three skills and exposes exactly those folders', OPTS, () => {
  const env = setup('node-javascript');
  try {
    const { res, record } = launch(env, 'claude');
    assert.ok(record, 'the harness stub did not run');
    assert.ok(record.plugin, 'plugin folder was missing during the run');
    assert.ok(
      lines(res).includes('Language Add-on: node-javascript (eslint-javascript, stryker-javascript, vitest-javascript)'),
      `output was: ${res.stdout}${res.stderr}`,
    );
    const folders = [...new Set(Object.keys(record.plugin).filter((k) => k.startsWith('skills/')).map((k) => k.split('/')[1]))].sort();
    assert.deepEqual(folders, ['eslint-javascript', 'stryker-javascript', 'vitest-javascript']);
  } finally {
    env.cleanup();
  }
});

test('[R38-20] launch copilot for powershell warns with an available list that omits mutation-testing', OPTS, () => {
  const env = setup('powershell');
  try {
    const { res, record } = launch(env, 'copilot');
    assert.ok(record, 'the harness stub did not run');
    const warning = lines(res).find((l) => l.startsWith("warning: no Language Add-on for stack 'powershell'; available:"));
    assert.ok(warning, `output was: ${res.stdout}${res.stderr}`);
    const list = warning.split('available:')[1].replace(/\.[^.]*$/, '').split(',').map((s) => s.trim());
    assert.ok(list.includes('node-javascript'), warning);
    assert.ok(!list.includes('mutation-testing'), warning);
  } finally {
    env.cleanup();
  }
});
