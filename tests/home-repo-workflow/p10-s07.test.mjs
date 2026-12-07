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
import { fileURLToPath } from 'node:url';
import { repoRoot, tempRepo } from '../../.github/tools/workflow-core/support/harness.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function walk(dir) {
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}

test('[R130-13] each Stryker skill has one own-stack Mutation stack line, Setup and Repair, and no protocol or gate text', () => {
  const skills = [
    ['csharp', 'stryker-dotnet', 'language-addons/csharp/stryker-dotnet/SKILL.md'],
    ['node-javascript', 'stryker-javascript', 'language-addons/node-javascript/stryker-javascript/SKILL.md'],
    ['node-typescript', 'stryker-typescript', 'language-addons/node-typescript/stryker-typescript/SKILL.md'],
  ];
  for (const [stack, addon, rel] of skills) {
    const text = readFileSync(join(ROOT, rel), 'utf8');
    const lines = text.split(/\r?\n/).filter((l) => l.includes('Mutation stack'));
    assert.equal(lines.length, 1, `${rel}: Mutation stack lines: ${lines.length}`);
    assert.equal(lines[0], `- **Mutation stack:** ${stack}`, `${rel}: Mutation stack line must name exactly ${stack}`);
    assert.ok(text.includes('mutation.workflow.json'), `${rel}: no mutation.workflow.json`);
    assert.ok(text.includes(`"addon": "${addon}"`), `${rel}: no "addon": "${addon}"`);
    assert.ok(text.includes(`Mutation stopped naming ${addon}`), `${rel}: no "Mutation stopped naming ${addon}"`);
    assert.ok(text.includes(`build(mutation): set up ${addon}`), `${rel}: no "build(mutation): set up ${addon}"`);
    assert.match(text, /^## Setup\s*$/m, `${rel}: no ## Setup`);
    assert.match(text, /^## Repair\s*$/m, `${rel}: no ## Repair`);
    for (const banned of ['.github/skills/', 'Mutation command', 'protocol.md']) {
      assert.ok(!text.includes(banned), `${rel}: contains ${banned}`);
    }
  }
});

test('[R130-14] language-addons has no mutation-testing folder and no file mentions protocol.md or mutation-testing/', () => {
  const addons = join(ROOT, 'language-addons');
  assert.equal(existsSync(join(addons, 'mutation-testing')), false, 'language-addons/mutation-testing exists');
  assert.ok(!readdirSync(addons).includes('mutation-testing'));
  const files = [...walk(addons), join(ROOT, 'README.md')];
  const hits = files.filter((f) => {
    const t = readFileSync(f, 'utf8');
    return t.includes('protocol.md') || t.includes('mutation-testing/');
  });
  assert.deepEqual(hits.map((f) => f.slice(ROOT.length + 1).replace(/\\/g, '/')), []);
});

test('[R130-15] updating from a source that dropped mutation-testing/protocol.md removes the installed copy', () => {
  const src = realpathSync.native(mkdtempSync(join(tmpdir(), 'wfsrc-')));
  const repo = tempRepo();
  try {
    const put = (root, rel, text) => {
      const t = join(root, rel);
      mkdirSync(dirname(t), { recursive: true });
      writeFileSync(t, text);
    };
    mkdirSync(join(src, 'scripts'), { recursive: true });
    copyFileSync(join(repoRoot, 'scripts', 'update-home.mjs'), join(src, 'scripts', 'update-home.mjs'));
    put(src, '.github/skills/demo/SKILL.md', 'line one\n');
    put(src, '.github/agents/demo.agent.md', '---\nname: demo\n---\nDemo agent\n');
    put(src, '.github/hooks/h.mjs', 'export const hook = 1;\n');
    put(src, '.github/tools/t/run.mjs', 'export const run = 1;\n');
    put(src, '.github/user-interaction.md', '# user interaction\n');
    put(src, 'language-addons/stk/ad/SKILL.md', '# add-on skill\n');
    put(src, 'home/launch.mjs', 'export const launch = 1;\n');
    put(src, 'language-addons/mutation-testing/protocol.md', '# protocol\n');
    repo.write('AGENTS.md', '# Home\n\n- Pointer: see notes\n');
    repo.commit('init');
    const home = realpathSync.native(repo.dir);
    const run = () => spawnSync(process.execPath, [join(src, 'scripts', 'update-home.mjs'), home], { cwd: src, encoding: 'utf8' });

    const first = run();
    assert.equal(first.status, 0, first.stdout + first.stderr);
    const target = join(home, '.workflow-core/language-addons/mutation-testing/protocol.md');
    assert.ok(existsSync(target), 'first install did not place protocol.md');

    rmSync(join(src, 'language-addons/mutation-testing'), { recursive: true, force: true });
    const second = run();
    assert.equal(second.status, 0, second.stdout + second.stderr);
    assert.equal(existsSync(target), false, 'protocol.md still installed');
    const m = /^Files: \d+ installed, \d+ replaced, (\d+) removed$/m.exec(second.stdout);
    assert.ok(m, `no Files line in: ${second.stdout}`);
    assert.ok(Number(m[1]) >= 1, `removed count ${m[1]}`);
  } finally {
    repo.cleanup();
    rmSync(src, { recursive: true, force: true });
  }
});
