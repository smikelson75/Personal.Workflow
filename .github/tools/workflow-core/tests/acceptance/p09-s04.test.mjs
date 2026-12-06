import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = join(repoRoot, '.github/skills/pull-work/scripts/mutation-run.mjs');

const GATE_SCRIPT = `import { writeFileSync } from 'node:fs';
writeFileSync(process.env.FAKE_MARKER, 'ran');
console.log('{"status":"pass","score":100,"log":"x.log"}');
process.exit(0);
`;

const planText = (base) => `# Plan - demo

## Phases

| Phase | Name | Status | Covers |
| --- | --- | --- | --- |
| P03 | third | planned | R1 |

## Current state

- Phase base: \`${base}\`
- Next: P03
`;

const phaseText = (mutationLine) => `# P03 - third

- **Outcome:** something
- **Gate:**
  - suite: pass
${mutationLine}
`;

const normalize = (s) => (s ?? '').replace(/\r\n/g, '\n');

function setup({ gateLine, config }) {
  const repo = tempRepo();
  const scratch = mkdtempSync(join(tmpdir(), 'wfcore-s04-'));
  repo.write('README.md', 'demo\n');
  const base = repo.commit('chore: base');
  repo.write('.workflow/plans/demo/plan.md', planText(base));
  repo.write('.workflow/plans/demo/phase-03.md', phaseText(gateLine));
  repo.write('.github/skills/fake-mut/SKILL.md', '# fake-mut\n\n- **Mutation stack:** fake-stack\n');
  repo.write('.github/skills/fake-mut/scripts/mutation-gate.mjs', GATE_SCRIPT);
  if (config !== undefined) repo.write('mutation.workflow.json', config);
  repo.commit('chore: fixture');
  return { repo, scratch, marker: join(scratch, 'marker.txt') };
}

function run(ctx, { home = false, args = ['demo', 'P03'] } = {}) {
  const env = { ...process.env, FAKE_MARKER: ctx.marker };
  delete env.WORKFLOW_HOME;
  if (home) env.WORKFLOW_HOME = mkdtempSync(join(ctx.scratch, 'home-'));
  const res = spawnSync(process.execPath, [SCRIPT, ...args], {
    cwd: ctx.repo.dir,
    env,
    encoding: 'utf8',
  });
  return { status: res.status, stdout: normalize(res.stdout), stderr: normalize(res.stderr) };
}

function done(ctx) {
  ctx.repo.cleanup();
  rmSync(ctx.scratch, { recursive: true, force: true });
}

function porcelain(ctx) {
  return normalize(spawnSync('git', ['status', '--porcelain'], { cwd: ctx.repo.dir, encoding: 'utf8' }).stdout);
}

const nonEnabled = (id, gateLine, expected) =>
  test(`[${id}] non-enabled Gate line prints the Brief line and runs nothing`, () => {
    const ctx = setup({ gateLine, config: '{"addon": "fake-mut"}\n' });
    try {
      const res = run(ctx);
      assert.equal(res.stdout, `${expected}\n`);
      assert.equal(res.status, 0);
      assert.equal(existsSync(ctx.marker), false);
    } finally {
      done(ctx);
    }
  });

nonEnabled('R127-01', '  - mutation: none', 'Mutation: none');
nonEnabled(
  'R127-02',
  '  - mutation: skipped - no Mutation Config at mutation.workflow.json',
  'Mutation: skipped - no Mutation Config at mutation.workflow.json',
);
nonEnabled(
  'R127-03',
  '  - mutation: unsupported for node - no mutation Language Add-on installed',
  'Mutation: skipped - unsupported for node - no mutation Language Add-on installed',
);

test('[R127-04] enabled line with Mutation Config none is skipped', () => {
  const ctx = setup({ gateLine: '  - mutation: fake-mut (fake-stack)', config: '{"addon": "none"}\n' });
  try {
    const res = run(ctx);
    assert.equal(res.stdout, 'Mutation: skipped - Mutation Config is none\n');
    assert.equal(res.status, 0);
    assert.equal(existsSync(ctx.marker), false);
  } finally {
    done(ctx);
  }
});

test('[R127-05] enabled line with no Mutation Config stops with exit 1', () => {
  const ctx = setup({ gateLine: '  - mutation: fake-mut (fake-stack)' });
  try {
    const planPath = join(ctx.repo.dir, '.workflow/plans/demo/plan.md');
    const planBefore = readFileSync(planPath, 'utf8');
    const res = run(ctx);
    assert.equal(res.status, 1);
    const out = res.stdout.split('\n').filter((l) => l !== '');
    assert.equal(out[0], 'Mutation stopped: no Mutation Config at mutation.workflow.json');
    assert.equal(out[out.length - 1], 'Continue: run /fake-mut in a fresh Conversation.');
    assert.equal(porcelain(ctx), '');
    assert.equal(readFileSync(planPath, 'utf8'), planBefore);
    assert.equal(existsSync(ctx.marker), false);
  } finally {
    done(ctx);
  }
});

test('[R126-04] enabled line with an invalid Mutation Config stops with exit 1', () => {
  const ctx = setup({
    gateLine: '  - mutation: fake-mut (fake-stack)',
    config: '{"addon": "../../tools/evil"}\n',
  });
  try {
    const res = run(ctx);
    assert.equal(res.status, 1);
    assert.equal(
      res.stdout.split('\n')[0],
      "Mutation stopped: Mutation Config is invalid - addon '../../tools/evil' does not match [a-z0-9][a-z0-9-]*",
    );
    assert.equal(existsSync(ctx.marker), false);
  } finally {
    done(ctx);
  }
});

test('[R126-05] Home layout never runs an add-on found only in the Project Repo', () => {
  const ctx = setup({ gateLine: '  - mutation: fake-mut (fake-stack)', config: '{"addon": "fake-mut"}\n' });
  try {
    const res = run(ctx, { home: true });
    assert.equal(res.status, 1);
    assert.equal(res.stdout.split('\n')[0], "Mutation stopped: add-on 'fake-mut' is not installed");
    assert.equal(existsSync(ctx.marker), false);
  } finally {
    done(ctx);
  }
});

test('[R127-06] one argument prints usage and exits 2', () => {
  const ctx = setup({ gateLine: '  - mutation: none' });
  try {
    const res = run(ctx, { args: ['demo'] });
    assert.equal(res.status, 2);
    assert.equal(res.stderr.trim(), 'usage: node mutation-run.mjs <slug> <PNN>');
    assert.equal(existsSync(ctx.marker), false);
  } finally {
    done(ctx);
  }
});
