import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = join(repoRoot, '.github/skills/work-planner/scripts/mutation-check.mjs');
const CONFIG = 'mutation.workflow.json';
const NONE_OUT = 'warning: mutation: Mutation Config is none\nmutation: none\n';

function copyEnv() {
  const env = { ...process.env };
  delete env.WORKFLOW_HOME;
  return env;
}

function check(repo, args, env) {
  const res = spawnSync(process.execPath, [SCRIPT, ...args], {
    cwd: repo.dir,
    env,
    encoding: 'utf8',
  });
  return {
    status: res.status,
    stdout: (res.stdout ?? '').replace(/\r\n/g, '\n'),
    stderr: (res.stderr ?? '').replace(/\r\n/g, '\n'),
  };
}

function porcelain(repo) {
  const res = spawnSync('git', ['status', '--porcelain'], { cwd: repo.dir, encoding: 'utf8' });
  return res.stdout;
}

function cleanRepo() {
  const repo = tempRepo();
  repo.write('README.md', 'fixture\n');
  repo.commit('init');
  return repo;
}

test('[R17-11] a none Mutation Config exits 0 with the none warning and the none line', () => {
  const repo = cleanRepo();
  try {
    repo.write(CONFIG, '{"addon": "none"}\n');
    const res = check(repo, [], copyEnv());
    assert.equal(res.status, 0, res.stderr);
    assert.equal(res.stdout, NONE_OUT);
  } finally {
    repo.cleanup();
  }
});

test('[R17-12] a missing Mutation Config exits 3 with the skipped line in the Home and copy layouts and changes nothing', () => {
  const home = mkdtempSync(join(tmpdir(), 'wfcore-home-'));
  const expected =
    'warning: mutation: no Mutation Config at mutation.workflow.json\n' +
    'mutation: skipped - no Mutation Config at mutation.workflow.json\n';
  try {
    for (const env of [{ ...process.env, WORKFLOW_HOME: home }, copyEnv()]) {
      const repo = cleanRepo();
      try {
        const before = porcelain(repo);
        const res = check(repo, [], env);
        assert.equal(res.status, 3, res.stderr);
        assert.equal(res.stdout, expected);
        assert.equal(porcelain(repo), before);
      } finally {
        repo.cleanup();
      }
    }
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test('[R17-13] --record-none writes the none config and a following run reports none', () => {
  const repo = cleanRepo();
  try {
    const env = copyEnv();
    const res = check(repo, ['--record-none'], env);
    assert.equal(res.status, 0, res.stderr);
    assert.equal(res.stdout, 'mutation: none\n');
    assert.deepEqual(readFileSync(join(repo.dir, CONFIG)), Buffer.from('{"addon": "none"}\n'));
    const again = check(repo, [], env);
    assert.equal(again.status, 0, again.stderr);
    assert.equal(again.stdout, NONE_OUT);
  } finally {
    repo.cleanup();
  }
});

test('[R17-14] an unknown option exits 2 with the usage line on stderr', () => {
  const repo = cleanRepo();
  try {
    const res = check(repo, ['--bogus'], copyEnv());
    assert.equal(res.status, 2);
    assert.equal(res.stderr.trim(), 'usage: node mutation-check.mjs [--record-none]');
  } finally {
    repo.cleanup();
  }
});

test('[R126-01] each invalid Mutation Config exits 3 with its detail and the file is untouched', () => {
  const cases = [
    ['not json', 'not one JSON object'],
    ['[]', 'not one JSON object'],
    ['{"addon": "../../tools/evil"}', "addon '../../tools/evil' does not match [a-z0-9][a-z0-9-]*"],
    ['{"args": []}', 'addon is missing'],
    ['{"addon": "fake-mut", "extra": 1}', "unknown key 'extra'"],
    ['{"addon": "fake-mut", "args": [1]}', 'args is not an array of strings'],
    ['{"addon": "fake-mut", "args": ["--since", "x"]}', 'args contains --since'],
    ['{"addon": "none", "args": []}', 'args is not allowed with none'],
  ];
  for (const [content, detail] of cases) {
    const repo = cleanRepo();
    try {
      repo.write(CONFIG, content);
      repo.commit('config');
      const bytes = readFileSync(join(repo.dir, CONFIG));
      const before = porcelain(repo);
      const res = check(repo, [], copyEnv());
      const cause = `Mutation Config is invalid - ${detail}`;
      assert.equal(res.status, 3, `${content}: ${res.stderr}`);
      assert.equal(res.stdout, `warning: mutation: ${cause}\nmutation: skipped - ${cause}\n`, content);
      assert.deepEqual(readFileSync(join(repo.dir, CONFIG)), bytes, content);
      assert.equal(porcelain(repo), before, content);
    } finally {
      repo.cleanup();
    }
  }
});
