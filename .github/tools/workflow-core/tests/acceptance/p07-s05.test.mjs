import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { lines, repoRoot, tempRepo } from '../../support/harness.mjs';

const ROUTE = '.github/skills/pull-work/scripts/route.mjs';
const trimmed = (rel) => lines(rel).map((l) => l.trimStart());

test('[R100-04] the phase format Tier line lists junior, senior, and main', () => {
  const tier = trimmed('.github/skills/work-planner/references/PHASE-FORMAT.md').find((l) =>
    l.startsWith('- **Tier:**'),
  );
  assert.ok(tier, 'no line starting - **Tier:**');
  for (const v of ['`junior`', '`senior`', '`main`']) assert.ok(tier.includes(v), `missing ${v}`);
});

test('[R100-05] pull-work hands planning to /work-planner and never loads it', () => {
  const ls = trimmed('.github/skills/pull-work/SKILL.md');
  assert.ok(ls.includes('Continue: run /work-planner <slug> in a fresh Conversation.'));
  const bad = ls.filter((l) => l.includes('load') && l.includes('work-planner'));
  assert.deepEqual(bad, []);
});

test('[R100-06] work-planner hands execution to /pull-work', () => {
  const ls = trimmed('.github/skills/work-planner/SKILL.md');
  assert.ok(ls.includes('Continue: run /pull-work <slug> in a fresh Conversation.'));
});

test('[R101-03] the Update Script installs junior on haiku and senior on sonnet', () => {
  const src = realpathSync.native(mkdtempSync(join(tmpdir(), 'wfsrc-')));
  const home = tempRepo();
  try {
    mkdirSync(join(src, 'scripts'), { recursive: true });
    for (const f of ['update-home.mjs', 'agent-pins.mjs']) {
      if (f === 'update-home.mjs') assert.ok(existsSync(join(repoRoot, 'scripts', f)), `missing scripts/${f}`);
      else if (!existsSync(join(repoRoot, 'scripts', f))) continue;
      copyFileSync(join(repoRoot, 'scripts', f), join(src, 'scripts', f));
    }
    const put = (rel, text) => {
      mkdirSync(dirname(join(src, rel)), { recursive: true });
      writeFileSync(join(src, rel), text);
    };
    put('.github/skills/demo/SKILL.md', 'line one\nline two\n');
    put('.github/hooks/h.mjs', 'export const hook = 1;\n');
    put('.github/tools/t/run.mjs', 'export const run = 1;\n');
    put('.github/user-interaction.md', '# user interaction\n');
    put('language-addons/stk/ad/SKILL.md', '# add-on skill\n');
    put('home/launch.mjs', 'export const launch = 1;\n');
    const agentsDir = join(repoRoot, '.github', 'agents');
    for (const f of readdirSync(agentsDir).filter((n) => n.endsWith('.agent.md'))) {
      put(`.github/agents/${f}`, readFileSync(join(agentsDir, f), 'utf8'));
    }
    home.write('AGENTS.md', '# Home\n\n- Pointer: see notes\n');
    home.commit('init');
    const homeDir = realpathSync.native(home.dir);
    const res = spawnSync(process.execPath, [join(src, 'scripts', 'update-home.mjs'), homeDir], {
      cwd: src,
      encoding: 'utf8',
    });
    assert.equal(res.status, 0, `${res.stdout}${res.stderr}`);
    const claude = (n) =>
      readFileSync(join(homeDir, '.claude/agents', `${n}.agent.md`), 'utf8')
        .split(/\r?\n/)
        .map((l) => l.trimStart());
    assert.ok(claude('junior-engineer').includes('model: haiku'));
    assert.ok(claude('senior-engineer').includes('model: sonnet'));
  } finally {
    home.cleanup();
    rmSync(src, { recursive: true, force: true });
  }
});

test('[R101-04] a pre-split plan redirects and plans without editing earlier phases', () => {
  const repo = tempRepo();
  try {
    repo.write('.workflow/language.md', '# Language\n\n- Plan: the ordered cards.\n');
    repo.write(
      '.workflow/specs/calc-spec.md',
      '# Behavior Spec - Demo\n\n## Requirements\n\n### R1 - a\n- Rules:\n  - v1\n',
    );
    const specCommit = repo.commit('docs: spec');
    repo.write(
      '.workflow/plans/calc/plan.md',
      `# Plan - calc

## Current state

- harness: something
- suite baseline: something
- in place: something
- Reconciled: \`${specCommit}\`
- Tests locked: \`${specCommit}\`
- gap to spec: none
- Next: plan P10
`,
    );
    const phase9 =
      '# P09 - done phase\n\n## S01 - card\n\n- **Kind:** build\n- **Tier:** delegate - x\n- **Files:** none\n- **Acceptance tests:** none\n';
    repo.write('.workflow/plans/calc/phase-09.md', phase9);
    repo.commit('docs: plan');
    const before = readFileSync(join(repo.dir, '.workflow/plans/calc/phase-09.md'));

    const pull = repo.run(ROUTE, ['pull-work', 'calc']);
    const ls = pull.stdout.split(/\r?\n/);
    assert.ok(ls.some((l) => l.startsWith('Planning is due for calc')), pull.stdout);
    assert.ok(ls.includes('Continue: run /work-planner calc in a fresh Conversation.'), pull.stdout);

    const planner = repo.run(ROUTE, ['work-planner', 'calc']);
    assert.equal(planner.status, 0, planner.stdout + planner.stderr);

    const after = readFileSync(join(repo.dir, '.workflow/plans/calc/phase-09.md'));
    assert.ok(before.equals(after), 'phase-09.md changed');
  } finally {
    repo.cleanup();
  }
});

test('[R101-05] pull-work runs an approved main Card inline in any lane', () => {
  const line = trimmed('.github/skills/pull-work/SKILL.md').find((l) => l.startsWith('- `main`:'));
  assert.ok(line, 'no line starting - `main`:');
  assert.ok(line.includes('inline'));
  assert.ok(!line.includes('small'));
});
