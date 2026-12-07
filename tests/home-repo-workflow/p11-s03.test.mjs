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
import { repoRoot, tempRepo } from '../../.github/tools/workflow-core/support/harness.mjs';

const BASE_FILES = {
  '.github/skills/demo/SKILL.md': 'line one\nline two\n',
  '.github/hooks/h.mjs': 'export const hook = 1;\n',
  '.github/tools/t/run.mjs': 'export const run = 1;\n',
  '.github/user-interaction.md': '# user interaction\n',
  'language-addons/stk/ad/SKILL.md': '# add-on skill\n',
  'home/launch.mjs': 'export const launch = 1;\n',
};

const AGENT_SOURCE =
  '---\nname: mutation-reviewer\ndescription: "x"\nmodel:\n  - Claude Sonnet 5.5 (copilot)\nreasoning-effort: medium\n---\nBody of mutation-reviewer\n';

function put(root, rel, text) {
  const target = join(root, rel);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, text);
}

function makeSource() {
  const src = realpathSync.native(mkdtempSync(join(tmpdir(), 'wfsrc-')));
  const scriptsDir = join(repoRoot, 'scripts');
  mkdirSync(join(src, 'scripts'), { recursive: true });
  for (const f of readdirSync(scriptsDir)) {
    if (f.endsWith('.mjs')) copyFileSync(join(scriptsDir, f), join(src, 'scripts', f));
  }
  for (const [rel, text] of Object.entries(BASE_FILES)) put(src, rel, text);
  put(src, '.github/agents/mutation-reviewer.agent.md', AGENT_SOURCE);
  return src;
}

test('[R132-06] mutation-reviewer installs with its Claude pins derived and its Copilot pins kept', () => {
  const src = makeSource();
  const repo = tempRepo();
  repo.write('AGENTS.md', '# Home\n\n- Pointer: see notes\n');
  repo.commit('init');
  const home = realpathSync.native(repo.dir);
  try {
    const res = spawnSync(process.execPath, [join(src, 'scripts', 'update-home.mjs'), home], {
      cwd: src,
      encoding: 'utf8',
    });
    const stdout = res.stdout ?? '';
    assert.equal(res.status, 0, stdout + (res.stderr ?? ''));

    const claudeFile = join(home, '.claude', 'agents', 'mutation-reviewer.agent.md');
    assert.ok(existsSync(claudeFile), 'Claude form missing');
    const lines = readFileSync(claudeFile, 'utf8').split(/\r?\n/);
    const close = lines.indexOf('---', 1);
    assert.ok(lines[0] === '---' && close > 0, `no frontmatter: ${lines.join('|')}`);
    const fm = lines.slice(1, close);
    assert.equal(fm.filter((l) => l === 'model: sonnet').length, 1, fm.join('|'));
    assert.equal(fm.filter((l) => l === 'effort: medium').length, 1, fm.join('|'));
    assert.equal(fm.some((l) => /^reasoning-effort:/.test(l)), false, fm.join('|'));

    const copilotFile = join(home, '.github', 'agents', 'mutation-reviewer.agent.md');
    assert.ok(existsSync(copilotFile), 'Copilot form missing');
    assert.equal(
      readFileSync(copilotFile).equals(readFileSync(join(src, '.github', 'agents', 'mutation-reviewer.agent.md'))),
      true,
      'Copilot form differs from source',
    );

    const outLines = stdout.split(/\r?\n/);
    assert.equal(
      outLines.some((l) => l.startsWith('Agent default: mutation-reviewer')),
      false,
      stdout,
    );
  } finally {
    repo.cleanup();
    rmSync(src, { recursive: true, force: true });
  }
});
