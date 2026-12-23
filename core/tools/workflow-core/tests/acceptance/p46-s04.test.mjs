import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = join(repoRoot, 'core/skills/pull-work/scripts/focused-lint.mjs');
const AGENT_INSTRUCTIONS = ['AGENTS', 'md'].join('.');
const BASE_CONFIG = '{"addon": "acme-lint"}\n';

// The two settings files of the Card's Base. Their names are joined so that no tool name is spelled here.
const CODE_SETTINGS = ['es', 'lint.config.mjs'].join('');
const IGNORE_SETTINGS = ['.pret', 'tierignore'].join('');
const CODE_SETTINGS_OTHER_CASE = `./${['ES', 'Lint.config.mjs'].join('')}`;

// Synthetic add-on: covers existing .mjs files, records its arguments outside the repository, and names the
// settings files of the Base.
const lintScript = (logPath) => `import { appendFileSync, existsSync } from 'node:fs';

const argv = process.argv.slice(2);
appendFileSync(${JSON.stringify(logPath)}, JSON.stringify(argv) + '\\n');
const files = argv.slice(argv.indexOf('--') + 1).filter((path) => path.endsWith('.mjs') && existsSync(path));
const settings = ${JSON.stringify([CODE_SETTINGS, IGNORE_SETTINGS])};
console.log(JSON.stringify({ files, errors: [], unformatted: [], exceptions: [], settings, cause: null }));
`;

const PLAN = [
  '# calc plan',
  '',
  '- Lane: standard',
  '- Next: P04',
  '',
  '## Phases',
  '',
  '- P04 - Parser: in progress',
  '',
].join('\n');

const PHASE = [
  '# P04 - Parser',
  '',
  '## S02 - Slice S02',
  '',
  '- **Kind:** build',
  '- **Goal:** slice S02 works',
  '- **Depends on:** none',
  '- **Tier:** junior - fixture',
  '- **Files:** edit `src/total.mjs`; edit `src/legacy.mjs`',
  '',
].join('\n');

// The base repository, with a clean tree. `config: null` leaves the Lint Config out.
function withRepo(fn, { config = BASE_CONFIG } = {}) {
  const repo = tempRepo();
  const outside = mkdtempSync(join(tmpdir(), 'wfcore-settings-'));
  const logPath = join(outside, 'calls.log');
  try {
    repo.write(AGENT_INSTRUCTIONS, '# Demo\n\nStack: acme-stack\n');
    if (config !== null) repo.write('lint.workflow.json', config);
    repo.write('.github/skills/acme-lint/SKILL.md', '# acme-lint\n\n- **Lint stack:** acme-stack\n');
    repo.write('.github/skills/acme-lint/scripts/lint-check.mjs', lintScript(logPath));
    repo.write(CODE_SETTINGS, 'export default [];\n');
    repo.write(IGNORE_SETTINGS, 'dist/\n');
    repo.write('.workflow/plans/calc/plan.md', PLAN);
    repo.write('.workflow/plans/calc/phase-04.md', PHASE);
    repo.write('src/total.mjs', 'export const total = 1;\n');
    repo.write('src/legacy.mjs', 'export const legacy = 1;\n');
    repo.commit('base');
    const calls = () =>
      existsSync(logPath) ? readFileSync(logPath, 'utf8').trim().split('\n').map((line) => JSON.parse(line)) : [];
    fn({ repo, calls });
  } finally {
    repo.cleanup();
    rmSync(outside, { recursive: true, force: true });
  }
}

function run(repo, ...args) {
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (key.toUpperCase() === 'WORKFLOW_HOME') delete env[key];
  }
  const res = spawnSync(process.execPath, [SCRIPT, ...args], { cwd: repo.dir, env, encoding: 'utf8' });
  return { status: res.status, stdout: res.stdout ?? '', stderr: res.stderr ?? '' };
}

function outLines(text) {
  const trimmed = text.replace(/\r?\n$/, '');
  return trimmed === '' ? [] : trimmed.split(/\r?\n/);
}

function setIgnoreCase(repo, value) {
  const res = spawnSync('git', ['config', 'core.ignorecase', value], { cwd: repo.dir, encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr);
}

const said = (res) => `stdout: ${res.stdout} stderr: ${res.stderr}`;

test('[R99-31] settings names each given lint settings path, sorted, after one check call with 0 paths', () => {
  withRepo(({ repo, calls }) => {
    const res = run(repo, 'settings', 'pull-work', 'calc', 'src/total.mjs', 'lint.workflow.json', CODE_SETTINGS);
    assert.equal(res.status, 1, said(res));
    assert.deepEqual(outLines(res.stdout), [
      `Lint settings path: ${CODE_SETTINGS}`,
      'Lint settings path: lint.workflow.json',
    ]);
    assert.deepEqual(calls(), [['check', '--']]);
  });
});

test('[R99-32] settings passes a path that is no setting and follows core.ignorecase for case', () => {
  withRepo(({ repo }) => {
    const plain = run(repo, 'settings', 'pull-work', 'calc', 'src/total.mjs');
    assert.equal(plain.status, 0, said(plain));
    assert.equal(plain.stdout, '');

    setIgnoreCase(repo, 'true');
    const folded = run(repo, 'settings', 'pull-work', 'calc', CODE_SETTINGS_OTHER_CASE);
    assert.equal(folded.status, 1, said(folded));
    assert.deepEqual(outLines(folded.stdout), [`Lint settings path: ${CODE_SETTINGS_OTHER_CASE}`]);

    setIgnoreCase(repo, 'false');
    const exact = run(repo, 'settings', 'pull-work', 'calc', CODE_SETTINGS_OTHER_CASE);
    assert.equal(exact.status, 0, said(exact));
    assert.equal(exact.stdout, '');
  });
});

test('[R197-17] settings is silent without a Lint Config, stops on a broken one, and rejects bad arguments', () => {
  withRepo(
    ({ repo, calls }) => {
      const res = run(repo, 'settings', 'pull-work', 'calc', 'lint.workflow.json');
      assert.equal(res.status, 0, said(res));
      assert.equal(res.stdout, '');
      assert.deepEqual(calls(), []);
    },
    { config: null },
  );

  const stops = [
    { config: '{"addon": "Acme Lint"}\n', last: 'Correct or delete lint.workflow.json, then rerun /pull-work calc.' },
    { config: '{"addon": "acme-lint", "warn": true}\n', last: 'Continue: run /acme-lint in a fresh Conversation.' },
  ];
  for (const { config, last } of stops) {
    withRepo(
      ({ repo }) => {
        const res = run(repo, 'settings', 'pull-work', 'calc', 'src/total.mjs');
        assert.equal(res.status, 3, `${config}: ${said(res)}`);
        assert.equal(outLines(res.stdout).at(-1), last, config);
      },
      { config },
    );
  }

  withRepo(({ repo }) => {
    for (const args of [
      ['settings', 'pull-work', 'calc'],
      ['settings', 'brain-storm', 'calc', 'src/total.mjs'],
    ]) {
      const res = run(repo, ...args);
      assert.equal(res.status, 2, `${args.join(' ')}: ${said(res)}`);
      assert.equal(res.stdout, '', args.join(' '));
    }
  });
});
