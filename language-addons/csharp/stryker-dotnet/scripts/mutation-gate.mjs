// Runs Stryker.NET from the unit-test project folder, applies the R130 Mutation Contract
// rules to mutation-report.json and the console log, and prints one contract-valid JSON
// line to stdout. The full build + Stryker log is saved to reports/stryker-dotnet/stryker.log.
// Exit codes: 0 complete with no survivors (or nothing in scope to mutate),
// 1 incomplete run or tool failure, 2 complete run with survivors.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, matchesGlob, relative, resolve } from 'node:path';

const WIN = process.platform === 'win32';
const args = process.argv.slice(2);
const opts = {
  config: 'stryker-config.json',
  unit: null,
  configuration: 'Release',
  since: null,
};

const posix = (p) => p.split('\\').join('/');
let resolvedUnitSuite = null;
const unitSuite = () => resolvedUnitSuite ?? (opts.unit ? posix(opts.unit).replace(/\/+$/, '') : null);
const zeroCounts = () => ({
  killed: 0,
  survived: 0,
  noCoverage: 0,
  timeout: 0,
  compileError: 0,
  typeRejected: 0,
  runtimeError: 0,
  untested: 0,
});

function emit(code, { files = [], counts = zeroCounts(), survivors = [], cause = null, log = null } = {}) {
  const suite = unitSuite();
  const result = {
    files,
    unitSuites: suite ? [suite] : [],
    counts,
    survivors,
    cause,
    log,
  };
  process.stdout.write(`${JSON.stringify(result)}\n`);
  process.exit(code);
}

for (let i = 0; i < args.length; i++) {
  const arg = args[i];
  if (arg === '--config') {
    if (i + 1 >= args.length) emit(1, { cause: 'missing value for --config' });
    opts.config = args[++i];
  } else if (arg === '--unit') {
    if (i + 1 >= args.length) emit(1, { cause: 'missing value for --unit' });
    opts.unit = args[++i];
  } else if (arg === '--configuration') {
    if (i + 1 >= args.length) emit(1, { cause: 'missing value for --configuration' });
    opts.configuration = args[++i];
  } else if (arg === '--since') {
    if (i + 1 >= args.length) emit(1, { cause: 'missing value for --since' });
    opts.since = args[++i];
  } else {
    emit(1, { cause: `unknown argument: ${arg}` });
  }
}

const cwd = process.cwd();
const rel = (p) => posix(relative(cwd, resolve(cwd, p)));
const configPath = resolve(cwd, opts.config);
if (!existsSync(configPath)) emit(1, { cause: `config not found: ${opts.config}` });

const rawConfig = JSON.parse(readFileSync(configPath, 'utf8'));
const config = rawConfig['stryker-config'] ?? rawConfig;
const patterns = config.mutate ?? ['**/*.cs'];
const include = patterns.filter((p) => !p.startsWith('!'));
const exclude = patterns.filter((p) => p.startsWith('!')).map((p) => p.slice(1));
const inScope = (file) => include.some((g) => matchesGlob(file, g)) && !exclude.some((g) => matchesGlob(file, g));

const unitDir = resolveUnitTestDir(opts.unit);
resolvedUnitSuite = rel(unitDir);
const projectDir = findProjectDir(config.project);

let requested = [];
let requestedRepoRel = [];
if (opts.since) {
  const git = (...a) => {
    const r = spawnSync('git', a, { cwd, encoding: 'utf8' });
    if (r.status !== 0) emit(1, { cause: `git ${a.join(' ')} failed: ${(r.stderr ?? '').trim()}` });
    return r.stdout.split(/\r?\n/).filter(Boolean);
  };
  const changed = [
    ...git('diff', '--name-only', '--relative', '--diff-filter=AMR', opts.since, '--'),
    ...git('ls-files', '--others', '--exclude-standard'),
  ];
  const uniqueChanged = [...new Set(changed.map(posix))].filter(
    (f) => existsSync(join(cwd, f)) && f.endsWith('.cs'),
  );
  if (projectDir) {
    const relProj = posix(relative(cwd, projectDir)).replace(/\/+$/, '');
    if (relProj !== '') {
      const projPrefix = `${relProj}/`;
      const matched = uniqueChanged
        .filter((f) => f.startsWith(projPrefix) && inScope(f.slice(projPrefix.length)))
        .sort();
      requestedRepoRel = matched;
      requested = matched.map((f) => f.slice(projPrefix.length));
    } else {
      requestedRepoRel = uniqueChanged.filter((f) => inScope(f)).sort();
      requested = requestedRepoRel;
    }
  } else {
    requestedRepoRel = uniqueChanged.filter((f) => inScope(f)).sort();
    requested = requestedRepoRel;
  }
  if (requested.length === 0) {
    emit(0, { files: [], log: null });
  }
}

const outputDir = resolve(cwd, 'reports/stryker-dotnet');
const reportPath = join(outputDir, 'reports', 'mutation-report.json');
const logPath = join(outputDir, 'stryker.log');
const logRel = rel(logPath);
rmSync(outputDir, { recursive: true, force: true });
mkdirSync(outputDir, { recursive: true });

const spawnOpts = {
  env: process.env,
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024,
  ...(WIN ? { shell: true } : {}),
};

const build = spawnSync('dotnet', ['build', '--configuration', opts.configuration], {
  ...spawnOpts,
  cwd,
});
const buildOut = `${build.stdout ?? ''}${build.stderr ?? ''}`;
if (build.status !== 0) {
  writeFileSync(logPath, buildOut);
  const errLine = buildOut.split(/\r?\n/).find((l) => /\berror\b/i.test(l));
  const detail = errLine ? errLine.trim() : `dotnet build exited ${build.status}`;
  emit(1, { files: requestedRepoRel, cause: `build failed: ${detail}`, log: logRel });
}

const strykerArgs = [
  'stryker',
  '--config-file',
  configPath,
  '--configuration',
  opts.configuration,
  '--output',
  outputDir,
  '--break-at',
  '0',
];
if (requested.length > 0) {
  for (const file of requested) strykerArgs.push('--mutate', file);
  for (const excl of exclude) strykerArgs.push('--mutate', `!${excl}`);
}

const run = spawnSync('dotnet', strykerArgs, {
  ...spawnOpts,
  cwd: unitDir,
  maxBuffer: 256 * 1024 * 1024,
});
const strykerOut = `${run.stdout ?? ''}${run.stderr ?? ''}`;
writeFileSync(logPath, `${buildOut}${strykerOut}`);

if (/could not execute because the specified command or file was not found/i.test(strykerOut)) {
  emit(1, {
    files: requestedRepoRel,
    cause: 'dotnet-stryker is not installed - run dotnet tool restore',
    log: logRel,
  });
}

if (!existsSync(reportPath)) {
  const errLine = strykerOut.split(/\r?\n/).find((l) => /\b(ERR|ERROR)\b/.test(l));
  const detail = errLine ? errLine.trim() : `exited ${run.status}`;
  emit(1, { files: requestedRepoRel, cause: `stryker did not finish: ${detail}`, log: logRel });
}

const data = JSON.parse(readFileSync(reportPath, 'utf8'));
const unitDirPrefix = `${unitSuite()}/`;
const testFiles = Object.keys(data.testFiles ?? {}).map(rel);
const nonUnitFolders = [
  ...new Set(
    testFiles
      .filter((f) => !f.startsWith(unitDirPrefix))
      .map((f) => {
        const parts = f.split('/');
        return parts[0] === 'tests' && parts.length >= 2 ? `${parts[0]}/${parts[1]}` : posix(dirname(f));
      }),
  ),
].sort();

const counts = zeroCounts();
const survivors = [];
const reportFiles = [];
let totalMutants = 0;
let ignored = 0;

for (const [file, entry] of Object.entries(data.files ?? {})) {
  const fileRel = rel(file);
  reportFiles.push(fileRel);
  for (const m of entry.mutants ?? []) {
    totalMutants += 1;
    const status = m.status;
    if (status === 'Killed') counts.killed += 1;
    else if (status === 'Timeout') counts.timeout += 1;
    else if (status === 'Survived') {
      counts.survived += 1;
      const line = m.location?.start?.line ?? 0;
      survivors.push({
        id: `${fileRel}:${line}:${m.mutatorName}`,
        file: fileRel,
        line,
        mutator: m.mutatorName,
        status: 'survived',
      });
    } else if (status === 'NoCoverage') {
      counts.noCoverage += 1;
      const line = m.location?.start?.line ?? 0;
      survivors.push({
        id: `${fileRel}:${line}:${m.mutatorName}`,
        file: fileRel,
        line,
        mutator: m.mutatorName,
        status: 'no-coverage',
      });
    } else if (status === 'CompileError') counts.compileError += 1;
    else if (status === 'RuntimeError') counts.runtimeError += 1;
    else if (status === 'Pending') counts.untested += 1;
    else if (status === 'Ignored') ignored += 1;
  }
}

const files = opts.since ? requestedRepoRel : reportFiles.sort();
const attempted = totalMutants - ignored - counts.typeRejected;
const pct = (n, d) => (d > 0 ? (100 * n) / d : 0);
const fmtPct = (p) => `${Number(p.toFixed(1))}%`;
const compilePct = pct(counts.compileError, attempted);
const timeoutPct = pct(counts.timeout, attempted);
const measured = counts.killed + counts.timeout + counts.survived + counts.noCoverage;

const safeModeMatch = /Safe Mode! Stryker will remove all mutations in ([^\r\n]+)/.exec(strykerOut);

let cause = null;
if (nonUnitFolders.length > 0) {
  cause = `non-unit tests ran against mutants: ${nonUnitFolders.join(', ')}`;
} else if (/Identifying projects to mutate in .+\.slnx?/i.test(strykerOut)) {
  cause = 'non-unit tests ran against mutants: solution mode ran';
} else if (safeModeMatch) {
  cause = `every mutant of ${safeModeMatch[1].trim()} was dropped`;
} else if (compilePct > 10) {
  cause = `compile errors ${counts.compileError} of ${attempted} attempted mutants (${fmtPct(compilePct)}) exceed the 10% limit`;
} else if (timeoutPct > 10) {
  cause = `timeouts ${counts.timeout} of ${attempted} attempted mutants (${fmtPct(timeoutPct)}) exceed the 10% limit`;
} else if (counts.runtimeError > 0 || counts.untested > 0) {
  cause = `runtime-error or untested mutants remain: ${counts.runtimeError} runtime-error, ${counts.untested} untested`;
} else if (/Number of tests found:\s*0\b/i.test(strykerOut) || testFiles.length === 0) {
  cause = 'zero tests were discovered';
} else if (measured === 0) {
  cause = `zero testable mutants in ${files.join(', ')}`;
}

if (cause !== null) {
  emit(1, { files, counts, survivors, cause, log: logRel });
}

emit(survivors.length > 0 ? 2 : 0, { files, counts, survivors, cause: null, log: logRel });

function resolveUnitTestDir(explicitDir) {
  if (explicitDir) {
    const full = resolve(cwd, explicitDir);
    if (!existsSync(full)) emit(1, { cause: `unit-test directory not found: ${explicitDir}` });
    return full;
  }
  const testsRoot = join(cwd, 'tests');
  if (existsSync(testsRoot)) {
    const matches = readdirSync(testsRoot, { withFileTypes: true })
      .filter((e) => e.isDirectory() && /UnitTests$/i.test(e.name))
      .map((e) => join(testsRoot, e.name));
    if (matches.length === 1) return matches[0];
    if (matches.length > 1) {
      emit(1, { cause: `multiple unit-test projects found (${matches.map(rel).join(', ')}); pass --unit <dir>` });
    }
  }
  emit(1, { cause: 'unit-test project folder not found under tests/*UnitTests; pass --unit <dir>' });
}

function findProjectDir(projectFileName) {
  if (!projectFileName) return null;
  const roots = [join(cwd, 'src'), cwd];
  for (const root of roots) {
    if (!existsSync(root)) continue;
    const found = walkForFile(root, projectFileName);
    if (found) return dirname(found);
  }
  return null;
}

function walkForFile(dir, targetName) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'bin' || entry.name === 'obj' || entry.name === '.git' || entry.name === 'node_modules') {
      continue;
    }
    const full = join(dir, entry.name);
    if (entry.isFile() && entry.name.toLowerCase() === targetName.toLowerCase()) return full;
    if (entry.isDirectory()) {
      const nested = walkForFile(full, targetName);
      if (nested) return nested;
    }
  }
  return null;
}
