// Pre-landing verification and Branch Landing for /retire-product. Every decision is in `retire-land-command-core.mjs`;
// this shell does the Git, file, and child process work.
// Exit 0: ok. Exit 2: usage on stderr. Exit 3: stop on stdout. Exit 4: main-moved. Exit 5/6: hook-rejected.
// Usage: node retire-land.mjs <verify <slug> [into <t1>[, <t2>...]] | land <slug> [into <t1>[, <t2>...]] [--subject "<text>"] [--resynced]>
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { git } from '../../pull-work/scripts/branch.mjs';
import { directBatches } from '../../pull-work/scripts/gate-suites-core.mjs';
import { startedLine } from '../../pull-work/scripts/gate-suites.mjs';
import { landingPort } from '../../pull-work/scripts/landing-port.mjs';
import { findTagged } from '../../pull-work/scripts/tracked-docs.mjs';
import { retireLand } from './retire-land-command-core.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));

const nonEmpty = (text) => text.split(/\r?\n/).filter((line) => line !== '');

function mustGit(args) {
  const res = git(args);
  if (res.status !== 0) throw new Error(`git ${args[0]} failed: ${(res.stderr || res.stdout).trim()}`);
  return res;
}

function resolveWorkflowCheck() {
  const candidates = [
    process.env.WORKFLOW_HOME
      ? join(process.env.WORKFLOW_HOME, '.workflow-core/tools/workflow-check/bin/workflow-check.mjs')
      : null,
    resolve(HERE, '../../../tools/workflow-check/bin/workflow-check.mjs'),
    resolve('.github/tools/workflow-check/bin/workflow-check.mjs'),
  ].filter(Boolean);
  return candidates.find((p) => existsSync(p)) ?? candidates[0];
}

function runWorkflowCheck() {
  const binPath = resolveWorkflowCheck();
  const res = spawnSync(process.execPath, [binPath], { encoding: 'utf8' });
  if (res.error) throw res.error;
  return {
    ok: res.status === 0,
    output: [...nonEmpty(res.stdout), ...nonEmpty(res.stderr)].filter((l) => l.trim() !== ''),
  };
}

function testFilesIn(folder) {
  return readdirSync(folder, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.test.mjs'))
    .map((entry) => `${folder}/${entry.name}`);
}

// The test files of one Oracle path: the file itself, or those of the folder, of its `acceptance` folder, and of its `unit` folder.
function testFilesAt(path) {
  if (!existsSync(path)) return [];
  if (path.endsWith('.test.mjs')) return [path];
  const accDir = `${path}/acceptance`;
  const unitDir = `${path}/unit`;
  return [
    ...testFilesIn(path),
    ...(existsSync(accDir) ? testFilesIn(accDir) : []),
    ...(existsSync(unitDir) ? testFilesIn(unitDir) : []),
  ];
}

function planSlugs() {
  if (!existsSync('.workflow/plans')) return [];
  return readdirSync('.workflow/plans', { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(`.workflow/plans/${d.name}/plan.md`))
    .map((d) => d.name);
}

function suiteEnv() {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  return env;
}

// The results of the starts; throws the error of the first start that could not run.
function started(runs) {
  const broken = runs.find((res) => res.error);
  if (broken) throw broken.error;
  return runs;
}

function runHarness(command) {
  return started([spawnSync(startedLine(command), { shell: true, encoding: 'utf8', env: suiteEnv() })])[0];
}

// The test files in as many starts as their names need.
function runTests(files) {
  const env = suiteEnv();
  const command = [process.execPath, '--test', '--test-reporter=tap'];
  const [program, ...options] = command;
  return started(
    directBatches(command, files).map((batch) => spawnSync(program, [...options, ...batch], { encoding: 'utf8', env })),
  );
}

const retirePort = () => ({
  ...landingPort('retire-product'),
  workflowCheck: runWorkflowCheck,
  planSlugs,
  testFilesAt,
  runHarness,
  runTests,
  repoPath: (location) => relative(process.cwd(), location).replace(/\\/g, '/'),
  switchTo: (branch) => {
    mustGit(['switch', branch]);
  },
  tagged: (slugs) => findTagged(slugs).map((d) => d.path),
  subjects: () => nonEmpty(mustGit(['log', '--no-show-signature', '--reverse', '--format=%s', 'main..HEAD']).stdout),
  mergeBase: () => mustGit(['merge-base', 'main', 'HEAD']).stdout.trim(),
  addedPaths: (base) =>
    mustGit(['diff', '--name-only', '-z', '--no-renames', '--diff-filter=A', base, 'HEAD'])
      .stdout.split('\0')
      .filter((p) => p !== ''),
});

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const out = retireLand(process.argv.slice(2), retirePort());
    process.stdout.write(out.stdout);
    process.stderr.write(out.stderr);
    process.exitCode = out.code;
  } catch (err) {
    process.stderr.write(`${err.message}\n`);
    process.exitCode = 1;
  }
}
