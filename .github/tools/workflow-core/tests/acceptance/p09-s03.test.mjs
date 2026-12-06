import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = join(repoRoot, '.github/skills/work-planner/scripts/mutation-check.mjs');
const ADDON = 'fake-mut';

function put(base, rel, text) {
  const target = join(base, rel);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, text);
}

function addonFiles(base, stack, { gate = true, stackLine = true } = {}) {
  put(base, 'SKILL.md', `# ${ADDON}\n\n${stackLine ? `- **Mutation stack:** ${stack}\n` : '- **Other:** x\n'}`);
  if (gate) put(base, 'scripts/mutation-gate.mjs', 'process.exit(0);\n');
}

function setup(layout) {
  const repo = tempRepo();
  const home = layout === 'home' ? mkdtempSync(join(tmpdir(), 'wfhome-')) : null;
  const env = { ...process.env };
  if (home) env.WORKFLOW_HOME = home;
  else delete env.WORKFLOW_HOME;
  repo.write('mutation.workflow.json', `{"addon": "${ADDON}"}\n`);
  return {
    repo,
    home,
    env,
    // install the add-on in the trusted root of the layout
    install(stack, opts) {
      if (home) addonFiles(join(home, '.workflow-core/language-addons', stack, ADDON), stack, opts);
      else addonFiles(join(repo.dir, '.github/skills', ADDON), stack, opts);
    },
    run() {
      const res = spawnSync(process.execPath, [SCRIPT], { cwd: repo.dir, env, encoding: 'utf8' });
      return {
        status: res.status,
        stdout: (res.stdout ?? '').replace(/\r\n/g, '\n'),
        stderr: (res.stderr ?? '').replace(/\r\n/g, '\n'),
      };
    },
    cleanup() {
      repo.cleanup();
      if (home) rmSync(home, { recursive: true, force: true });
    },
  };
}

function withSetup(layout, fn) {
  const s = setup(layout);
  try {
    return fn(s);
  } finally {
    s.cleanup();
  }
}

const OK = 'mutation: fake-mut (fake-stack)\n';
const notInstalled = "warning: mutation: add-on 'fake-mut' is not installed\n";

function skipped(cause) {
  return `warning: mutation: ${cause}\nmutation: skipped - ${cause}\n`;
}

test('[R17-15] Home layout resolves the add-on and Stack matches', () => {
  withSetup('home', (s) => {
    s.install('fake-stack');
    s.repo.write('AGENTS.md', '# Project\n\nStack: fake-stack\n');
    const r = s.run();
    assert.equal(r.status, 0);
    assert.equal(r.stdout, OK);
  });
});

test('[R17-16] copy layout resolves the add-on under .github/skills', () => {
  withSetup('copy', (s) => {
    s.install('fake-stack');
    s.repo.write('AGENTS.md', '# Project\n\nStack: fake-stack\n');
    const r = s.run();
    assert.equal(r.status, 0);
    assert.equal(r.stdout, OK);
  });
});

test('[R17-17] add-on stack differs from Stack: exits 3 with skipped line', () => {
  withSetup('copy', (s) => {
    s.install('fake-ts');
    s.repo.write('AGENTS.md', '# Project\n\nStack: fake-js\n');
    const r = s.run();
    assert.equal(r.status, 3);
    assert.equal(r.stdout, skipped("add-on 'fake-mut' is for stack 'fake-ts' but Stack: is 'fake-js'"));
  });
});

test('[R17-18] missing AGENTS.md or missing Stack: line reports Stack: is none', () => {
  const expected = skipped("add-on 'fake-mut' is for stack 'fake-stack' but Stack: is 'none'");
  withSetup('copy', (s) => {
    s.install('fake-stack');
    const r = s.run();
    assert.equal(r.status, 3);
    assert.equal(r.stdout, expected);
  });
  withSetup('copy', (s) => {
    s.install('fake-stack');
    s.repo.write('AGENTS.md', '# Project\n\nNo stack statement here.\n');
    const r = s.run();
    assert.equal(r.status, 3);
    assert.equal(r.stdout, expected);
  });
});

test('[R17-19] list item "- stack: other, fake-stack" matches', () => {
  withSetup('copy', (s) => {
    s.install('fake-stack');
    s.repo.write('AGENTS.md', '# Project\n\n- stack: other, fake-stack\n');
    const r = s.run();
    assert.equal(r.status, 0);
    assert.equal(r.stdout, OK);
  });
});

test('[R126-02] Home layout ignores an add-on only in the Project Repo', () => {
  withSetup('home', (s) => {
    addonFiles(join(s.repo.dir, '.github/skills', ADDON), 'fake-stack');
    s.repo.write('AGENTS.md', '# Project\n\nStack: fake-stack\n');
    const r = s.run();
    assert.equal(r.status, 3);
    assert.equal(r.stdout, skipped("add-on 'fake-mut' is not installed"));
    assert.ok(r.stdout.startsWith(notInstalled));
  });
});

test('[R126-03] copy layout add-on lacking the gate script or the Mutation stack line is not installed', () => {
  withSetup('copy', (s) => {
    s.install('fake-stack', { gate: false });
    s.repo.write('AGENTS.md', '# Project\n\nStack: fake-stack\n');
    const r = s.run();
    assert.equal(r.status, 3);
    assert.equal(r.stdout, skipped("add-on 'fake-mut' is not installed"));
  });
  withSetup('copy', (s) => {
    s.install('fake-stack', { stackLine: false });
    s.repo.write('AGENTS.md', '# Project\n\nStack: fake-stack\n');
    const r = s.run();
    assert.equal(r.status, 3);
    assert.equal(r.stdout, skipped("add-on 'fake-mut' is not installed"));
  });
});
