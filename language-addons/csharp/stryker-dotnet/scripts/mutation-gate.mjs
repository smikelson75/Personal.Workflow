// Mutation Contract gate for Stryker.NET. Builds the solution, runs Stryker from the unit-test
// project folder on the files changed since --since that match the config's mutate globs, applies
// the Run Completeness rules to mutation-report.json and the console log, and prints one JSON
// result line and nothing else. The full Stryker log is saved, not printed.
// Exit codes: 0 complete with no survivor (or nothing to mutate), 1 incomplete run or tool
// failure (`cause` says why), 2 complete run with survivors or uncovered mutants.
// Usage: node mutation-gate.mjs --since <git-ref> [--config stryker-config.json]
//          [--unit <unit-test-dir>] [--configuration Release] [--output reports/mutation/stryker-dotnet]
// Without --unit, the single tests/*UnitTests folder is used.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, matchesGlob, relative, resolve } from 'node:path';

const MAX_BUFFER = 256 * 1024 * 1024;
const SURVIVOR_STATUS = { Survived: 'survived', NoCoverage: 'no-coverage' };

const cwd = process.cwd();
const posix = (p) => p.split('\\').join('/');
const rel = (p) => posix(relative(cwd, resolve(cwd, p)));

const result = {
  files: [],
  unitSuites: [],
  counts: { killed: 0, survived: 0, noCoverage: 0, timeout: 0, ignored: 0 },
  survivors: [],
  cause: null,
  log: null,
};

function parseArgs(argv) {
  const opts = {
    config: 'stryker-config.json',
    unit: null,
    configuration: 'Release',
    output: 'reports/mutation/stryker-dotnet',
    since: null,
  };
  for (let i = 0; i < argv.length; i += 2) {
    const name = ['--config', '--unit', '--configuration', '--output', '--since'].find((flag) => flag === argv[i]);
    if (!name) throw new Error(`unknown option: ${argv[i]}`);
    opts[name.slice(2)] = argv[i + 1];
  }
  return opts;
}

function git(...args) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: MAX_BUFFER });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${(r.stderr ?? '').trim()}`);
  return r.stdout.split('\0').filter(Boolean);
}

// Every `dotnet` call goes through here; STRYKER_DOTNET_SHIM stands in for the SDK when set.
function dotnet(args, dir) {
  const shim = process.env.STRYKER_DOTNET_SHIM;
  const [command, commandArgs] = shim ? [process.execPath, [shim, ...args]] : ['dotnet', args];
  const run = spawnSync(command, commandArgs, { cwd: dir, encoding: 'utf8', maxBuffer: MAX_BUFFER });
  if (run.error?.code === 'ENOENT') throw new Error('dotnet is not installed - install the .NET SDK');
  return run;
}

function resolveUnitDir(explicitDir) {
  if (explicitDir) {
    const full = resolve(cwd, explicitDir);
    if (!existsSync(full)) throw new Error(`unit-test directory not found: ${explicitDir}`);
    return full;
  }
  const testsRoot = join(cwd, 'tests');
  const matches = existsSync(testsRoot)
    ? readdirSync(testsRoot, { withFileTypes: true })
        .filter((e) => e.isDirectory() && /UnitTests$/i.test(e.name))
        .map((e) => join(testsRoot, e.name))
    : [];
  if (matches.length === 1) return matches[0];
  if (matches.length > 1) {
    throw new Error(`multiple unit-test projects found (${matches.map(rel).join(', ')}); pass --unit <dir>`);
  }
  throw new Error('unit-test project folder not found under tests/*UnitTests; pass --unit <dir>');
}

function findFile(dir, targetName) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (['bin', 'obj', '.git', 'node_modules'].includes(entry.name)) continue;
    const full = join(dir, entry.name);
    if (entry.isFile() && entry.name.toLowerCase() === targetName.toLowerCase()) return full;
    if (entry.isDirectory()) {
      const nested = findFile(full, targetName);
      if (nested) return nested;
    }
  }
  return null;
}

// The folder of the config's `project`, or null when the config names none that exists.
function findProjectDir(projectFileName) {
  if (!projectFileName) return null;
  for (const root of [join(cwd, 'src'), cwd]) {
    const found = existsSync(root) ? findFile(root, projectFileName) : null;
    if (found) return dirname(found);
  }
  return null;
}

// Committed, uncommitted, and untracked C# files since `ref` that still exist and are in scope,
// as pairs of the repo-relative path and the path Stryker's mutate globs see. With a project,
// those globs are relative to its folder; without one, test folders are left out.
function changedInScope(ref, projectDir, unit, include, exclude) {
  const changed = [
    ...git('diff', '--name-only', '-z', '--relative', '--no-renames', '--diff-filter=AMR', ref, '--'),
    ...git('ls-files', '-z', '--others', '--exclude-standard'),
  ];
  const prefix = projectDir && rel(projectDir) ? `${rel(projectDir)}/` : '';
  const isTest = (file) =>
    file.startsWith(`${unit}/`) || file.split('/').slice(0, -1).some((part) => /^tests$|Tests$/i.test(part));
  const inScope = (file) => include.some((g) => matchesGlob(file, g)) && !exclude.some((g) => matchesGlob(file, g));
  return [...new Set(changed.map(posix))]
    .filter((f) => f.endsWith('.cs') && existsSync(join(cwd, f)))
    .filter((f) => (projectDir ? f.startsWith(prefix) : !isTest(f)))
    .sort()
    .map((file) => ({ file, target: file.slice(prefix.length) }))
    .filter(({ target }) => inScope(target));
}

function build(configuration) {
  const run = dotnet(['build', '--configuration', configuration], cwd);
  if (run.status === 0) return;
  const error = `${run.stdout ?? ''}\n${run.stderr ?? ''}`.split(/\r?\n/).find((line) => /\berror\b/i.test(line));
  throw new Error(`build failed before mutation started: ${error?.trim() ?? `exit code ${run.status ?? run.signal}`}`);
}

// Runs Stryker from the unit-test folder, saves its log, and returns the log with the parsed report.
function runStryker(opts, configPath, unitDir, mutate) {
  const outputDir = resolve(cwd, opts.output);
  const reportPath = join(outputDir, 'reports', 'mutation-report.json');
  const logPath = join(outputDir, 'stryker.log');
  // A report left by an earlier run must not be read as this run's.
  rmSync(reportPath, { force: true });
  mkdirSync(outputDir, { recursive: true });

  const args = [
    'stryker',
    '--config-file', configPath,
    '--configuration', opts.configuration,
    '--output', outputDir,
    '--reporter', 'json',
    '--break-at', '0',
    ...mutate.flatMap((pattern) => ['--mutate', pattern]),
  ];
  const run = dotnet(args, unitDir);
  const log = `${run.stdout ?? ''}${run.stderr ?? ''}`;
  writeFileSync(logPath, log);
  result.log = rel(logPath);

  if (!existsSync(reportPath)) {
    if (/Could not execute because the specified command or file was not found|Run "dotnet tool restore"/i.test(log)) {
      throw new Error('dotnet-stryker is not installed - run dotnet tool restore');
    }
    const error = log.split(/\r?\n/).find((line) => /\b(ERR|ERROR)\b/.test(line));
    throw new Error(`stryker did not finish: ${error?.trim() ?? `exit code ${run.status ?? run.signal}`}`);
  }
  return { log, report: JSON.parse(readFileSync(reportPath, 'utf8')) };
}

// Fills the result's counts and survivors, and returns the number of mutants in each status.
function tally(report) {
  const total = {};
  for (const [path, entry] of Object.entries(report.files ?? {})) {
    const file = rel(path);
    for (const m of entry.mutants ?? []) {
      total[m.status] = (total[m.status] ?? 0) + 1;
      if (SURVIVOR_STATUS[m.status]) {
        result.survivors.push({
          id: `${file}#${m.id}`,
          file,
          line: m.location.start.line,
          mutator: m.mutatorName,
          status: SURVIVOR_STATUS[m.status],
        });
      }
    }
  }
  result.counts = {
    killed: total.Killed ?? 0,
    survived: total.Survived ?? 0,
    noCoverage: total.NoCoverage ?? 0,
    timeout: total.Timeout ?? 0,
    ignored: total.Ignored ?? 0,
  };
  return total;
}

// What Safe Mode emptied. Stryker may name only a method there, so the file from the
// compile-error warning before it is preferred.
function safeModeDrops(log) {
  const dropped = new Set();
  let broken = null;
  for (const line of log.split(/\r?\n/)) {
    broken = line.match(/An unidentified mutation in (.+?) resulted in a compile error/)?.[1] ?? broken;
    const target = line.match(/Safe Mode! Stryker will remove all mutations in (.+?)(?: and mark them\b.*)?\s*$/)?.[1];
    if (!target) continue;
    dropped.add(rel(broken ?? target));
    broken = null;
  }
  return [...dropped];
}

// The first Run Completeness rule the run breaks, or null.
function incompleteCause(log, report, total, unit) {
  const testFiles = Object.keys(report.testFiles ?? {}).map(rel);
  const nonUnit = testFiles.filter((f) => !f.startsWith(`${unit}/`));
  const solution = log.match(/Identifying projects to mutate in (.+\.slnx?)\b/i)?.[1];
  if (nonUnit.length || solution) {
    return `non-unit tests ran against mutants: ${nonUnit.length ? nonUnit.join(', ') : rel(solution)}`;
  }

  const dropped = safeModeDrops(log);
  if (dropped.length) return `every mutant of ${dropped.join(', ')} was dropped (Safe Mode)`;

  const reported = Object.keys(report.files ?? {}).map((f) => resolve(cwd, f));
  const unmatched = result.files.filter((file) => !reported.some((path) => relative(path, resolve(cwd, file)) === ''));
  if (unmatched.length) return `requested file matched nothing: ${unmatched.join(', ')}`;

  const all = Object.values(total).reduce((sum, n) => sum + n, 0);
  const attempted = all - (total.Ignored ?? 0);
  for (const [status, label] of [['CompileError', 'compile errors'], ['Timeout', 'timeouts']]) {
    const percent = attempted ? (100 * (total[status] ?? 0)) / attempted : 0;
    if (percent > 10) return `${label} ${Number(percent.toFixed(2))}% of attempted mutants exceed the 10% limit`;
  }

  const unfinished = (total.RuntimeError ?? 0) + (total.Pending ?? 0);
  if (unfinished) return `${unfinished} runtime-error mutants remain`;

  if (testFiles.length === 0 || /Number of tests found:\s*0\b/i.test(log)) return 'no test files ran against mutants';
  const measured = ['Killed', 'Timeout', 'Survived', 'NoCoverage'].some((status) => total[status]);
  return measured ? null : 'no mutants were measured';
}

// Fills the result and returns the exit code; a thrown error is the run's cause.
function gate() {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.since) throw new Error('missing --since <ref>');
  const unitDir = resolveUnitDir(opts.unit);
  const unit = rel(unitDir);
  result.unitSuites = [unit];

  const configPath = resolve(cwd, opts.config);
  if (!existsSync(configPath)) throw new Error(`config not found: ${opts.config}`);
  const raw = JSON.parse(readFileSync(configPath, 'utf8'));
  const config = raw['stryker-config'] ?? raw;
  const patterns = config.mutate ?? [];
  const include = patterns.filter((p) => !p.startsWith('!'));
  const exclusions = patterns.filter((p) => p.startsWith('!'));

  const scope = changedInScope(
    opts.since,
    findProjectDir(config.project),
    unit,
    include.length ? include : ['**/*.cs'],
    exclusions.map((p) => p.slice(1)),
  );
  result.files = scope.map(({ file }) => file);
  if (result.files.length === 0) return 0;

  build(opts.configuration);
  const mutate = [...scope.map(({ target }) => target), ...exclusions];
  const { log, report } = runStryker(opts, configPath, unitDir, mutate);
  const total = tally(report);
  result.cause = incompleteCause(log, report, total, unit);
  if (result.cause !== null) return 1;
  return result.survivors.length > 0 ? 2 : 0;
}

try {
  process.exitCode = gate();
} catch (err) {
  result.cause = err.message;
  process.exitCode = 1;
}
process.stdout.write(`${JSON.stringify(result)}\n`);
