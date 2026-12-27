import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';
import { lines, repoRoot, tempRepo } from '../../support/harness.mjs';

const SKILL = 'core/skills/pull-work/SKILL.md';
const MUTATION_RUN = 'core/skills/pull-work/scripts/mutation-run.mjs';
const INSTRUCTIONS_FILE = ['AGENTS', 'md'].join('.');

function section(rel, headingPrefix) {
  const all = lines(rel);
  const start = all.findIndex((l) => l === headingPrefix || l.startsWith(`${headingPrefix} `));
  assert.ok(start !== -1, `${rel} must have a "${headingPrefix}" heading`);
  let end = all.length;
  for (let i = start + 1; i < all.length; i += 1) {
    if (/^## /.test(all[i])) {
      end = i;
      break;
    }
  }
  return all.slice(start + 1, end);
}

test('[R128-11] pull-work Mutation Fix Rounds section holds all six mutation-round.mjs commands and no cap command', () => {
  const body = section(SKILL, '## Mutation Fix Rounds').join('\n');
  for (const verb of ['open', 'check', 'fail', 'verdict', 'settle', 'late']) {
    const cmd = `node .github/skills/pull-work/scripts/mutation-round.mjs ${verb} <slug> <PNN>`;
    assert.ok(body.includes(cmd), `## Mutation Fix Rounds must hold "${cmd}"`);
  }
  assert.ok(!body.includes('mutation-round.mjs cap'), '## Mutation Fix Rounds must not hold "mutation-round.mjs cap"');
});

test('[R128-12] pull-work Gate step 1 routes to Mutation Fix Rounds and Triage drops mutant rows', () => {
  const step1 = lines(SKILL).find((l) => l.startsWith('1. mutation'));
  assert.ok(step1 !== undefined, `${SKILL} must have a line starting "1. mutation"`);
  assert.ok(step1.includes('Mutation Fix Rounds'), 'step 1 must hold "Mutation Fix Rounds"');
  assert.ok(!step1.includes('triage'), 'step 1 must not hold "triage"');

  const triageLines = section(SKILL, '## Triage');
  for (const line of triageLines) {
    assert.ok(!line.toLowerCase().includes('mutant'), `## Triage must not hold "mutant": ${line}`);
  }
});

test('[R128-13] pull-work Commits table has rows for a mutation round with and without a kept test', () => {
  const rows = section(SKILL, '## Commits').filter((l) => l.startsWith('|'));
  assert.ok(
    rows.some((r) => r.includes('test(<slug>): kill PNN mutation survivors')),
    '## Commits table must have a row holding "test(<slug>): kill PNN mutation survivors"',
  );
  assert.ok(
    rows.some((r) => r.includes('docs(<slug>): record PNN mutation round')),
    '## Commits table must have a row holding "docs(<slug>): record PNN mutation round"',
  );
  assert.ok(
    !rows.some((r) => r.includes('block SNN mutation fixes')),
    '## Commits table must have no row holding "block SNN mutation fixes"',
  );
});

test('[R128-14] pull-work Mutation Fix Rounds has - Ladder: and - Exit 3: naming senior-engineer', () => {
  const roundLines = section(SKILL, '## Mutation Fix Rounds');
  assert.ok(
    roundLines.some((l) => l.startsWith('- Ladder:')),
    '## Mutation Fix Rounds must have a line starting "- Ladder:"',
  );
  const exit3 = roundLines.find((l) => l.startsWith('- Exit 3:'));
  assert.ok(exit3 !== undefined, '## Mutation Fix Rounds must have a line starting "- Exit 3:"');
  assert.ok(exit3.includes('senior-engineer'), '"- Exit 3:" line must name "senior-engineer"');
});

test('[R129-10] pull-work names mutation-reviewer on exactly one line starting - Exit 4:', () => {
  const matches = lines(SKILL).filter((l) => l.includes('mutation-reviewer'));
  assert.equal(matches.length, 1, `${SKILL} must name "mutation-reviewer" on exactly one line`);
  assert.ok(
    matches[0].startsWith('- Exit 4:'),
    `the line naming "mutation-reviewer" must start "- Exit 4:", got: ${matches[0]}`,
  );
});

test('[R129-11] pull-work has no - Exit 6: line and Escalate Only has no waiver cap line', () => {
  const roundLines = section(SKILL, '## Mutation Fix Rounds');
  assert.ok(
    !roundLines.some((l) => l.startsWith('- Exit 6:')),
    '## Mutation Fix Rounds must have no line starting "- Exit 6:"',
  );

  const escalateLines = section(SKILL, '## Escalate Only');
  assert.ok(
    !escalateLines.some((l) => l.includes('waiver cap')),
    '## Escalate Only must have no line holding "waiver cap"',
  );
});

test('[Q-clean-mutation-pass] exit 0 gate prints at most 2 Mutation lines and SKILL.md keeps reviewer off clean pass', () => {
  const repo = tempRepo();
  repo.write('.gitignore', 'reports/\n');
  repo.write(INSTRUCTIONS_FILE, 'Stack: fake-stack\n');
  repo.write('.workflow/language.md', '# Language\n\n- `Session` - a unit of work\n');
  repo.write('src/a.mjs', 'export const a = 1;\n');
  repo.write('src/b.mjs', 'export const b = 2;\n');
  const baseSha = repo.commit('base');

  repo.write(
    '.workflow/plans/calc/plan.md',
    [
      '# calc plan',
      '',
      '- Spec: [calc-spec.md](../../specs/calc-spec.md)',
      '- Lane: standard',
      '- Next: gate P01',
      `- Tests locked: \`${baseSha}\``,
      '- Oracle: `tests/acceptance`',
      `- Phase base: \`${baseSha}\``,
      `- Reconciled: \`${baseSha}\``,
      '',
    ].join('\n'),
  );
  repo.write(
    '.workflow/plans/calc/phase-01.md',
    [
      '# P01 - Core',
      '',
      '- **Outcome:** Calc works',
      '- **Covers:** R1',
      '- **Gate:**',
      '  - suite: `node --test`',
      '  - mutation: fake-mut (fake-stack)',
      '',
    ].join('\n'),
  );
  repo.write('mutation.workflow.json', '{"addon": "fake-mut"}\n');
  repo.write('.github/skills/fake-mut/SKILL.md', '# fake-mut\n\n- **Mutation stack:** fake-stack\n');
  repo.write(
    '.github/skills/fake-mut/scripts/mutation-gate.mjs',
    [
      "import { mkdirSync, writeFileSync } from 'node:fs';",
      "mkdirSync('reports', { recursive: true });",
      "writeFileSync('reports/m.log', 'native log\\n');",
      'console.log(JSON.stringify({',
      "  files: ['src/a.mjs', 'src/b.mjs'],",
      "  unitSuites: ['tests/unit.test.mjs'],",
      '  counts: { killed: 4, survived: 0 },',
      '  survivors: [],',
      '  cause: null,',
      "  log: 'reports/m.log',",
      '}));',
      '',
    ].join('\n'),
  );
  repo.commit('fixture: clean pass');

  try {
    const env = { ...process.env };
    delete env.WORKFLOW_HOME;
    const res = spawnSync(process.execPath, [join(repoRoot, MUTATION_RUN), 'calc', 'P01'], {
      cwd: repo.dir,
      encoding: 'utf8',
      env,
    });
    assert.equal(res.status, 0, res.stderr);
    const outLines = res.stdout.trimEnd().split(/\r?\n/).filter(Boolean);
    const mutationLines = outLines.filter((l) => l.startsWith('Mutation'));
    assert.ok(mutationLines.length >= 1 && mutationLines.length <= 2, `expected 1-2 Mutation lines, got ${mutationLines.length}`);
  } finally {
    repo.cleanup();
  }

  const exit0 = section(SKILL, '## Mutation Fix Rounds').find((l) => l.startsWith('- Exit 0:'));
  assert.ok(exit0 !== undefined, '## Mutation Fix Rounds must have a line starting "- Exit 0:"');
  assert.ok(exit0.includes('continue the Gate'), '"- Exit 0:" line must hold "continue the Gate"');

  const reviewerLines = lines(SKILL).filter((l) => l.includes('mutation-reviewer'));
  assert.equal(reviewerLines.length, 1, `${SKILL} must name "mutation-reviewer" on one line`);
  assert.ok(
    reviewerLines[0].startsWith('- Exit 4:'),
    `mutation-reviewer must appear only on "- Exit 4:", got: ${reviewerLines[0]}`,
  );
});
