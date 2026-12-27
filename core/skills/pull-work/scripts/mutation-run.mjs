// Reads a phase Gate's mutation line and prints the Brief line; runs no gate script yet.
// Exit 0: pass or skipped. Exit 1: stop (stdout). Exit 2: usage or a missing item, on stderr
//   (from S08, exit 2 also means survivors, with stdout).
// Usage: node mutation-run.mjs <slug> <PNN> [--since <ref>] [--facts <path>]   (run from the repository root)
//   --since names the commit the gate script diffs from; --facts writes the whole gate result to a file.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { WAIVER_FILE, readConfig, readWaivers, resolveAddon, sourceLines } from './mutation-contract.mjs';
import { changedLines, killedLinesBreach, resultBreach, splitWaived, waiversLine } from './mutation-result-core.mjs';

const USAGE = 'usage: node mutation-run.mjs <slug> <PNN>';
const PLANS = '.workflow/plans';

class Stop {
  constructor(code, lines, stream = 'stdout') {
    this.code = code;
    this.lines = lines;
    this.stream = stream;
  }
}

const OPTIONS = new Map([
  ['--since', 'since'],
  ['--facts', 'facts'],
]);

// The options after <slug> <PNN> as { since?, facts? }, or null when they break the usage.
function parseOptions(args) {
  const options = {};
  for (let i = 0; i < args.length; i += 2) {
    const name = OPTIONS.get(args[i]);
    const value = args[i + 1];
    if (name === undefined || Object.hasOwn(options, name)) return null;
    if (value === undefined || value === '' || value.startsWith('-')) return null;
    options[name] = value;
  }
  return options;
}

function parseArgs(argv) {
  const [slug, phase, ...rest] = argv;
  const options = parseOptions(rest);
  const valid =
    slug !== undefined && !slug.startsWith('-') && phase !== undefined && /^P\d+$/.test(phase) && options !== null;
  if (!valid) throw new Stop(2, [USAGE], 'stderr');
  return { slug, number: phase.slice(1).padStart(2, '0'), options };
}

// The full sha of the commit that --since names; a name that is no commit is a usage error.
function commitSha(ref) {
  const res = git(['rev-parse', '--verify', '--quiet', '--end-of-options', `${ref}^{commit}`]);
  if (res.status !== 0) throw new Stop(2, [USAGE], 'stderr');
  return res.stdout.trim();
}

// The value of the first `- mutation:` line after the `- **Gate:**` line, or null.
function mutationValue(text) {
  const lines = text.split(/\r?\n/);
  const gate = lines.findIndex((line) => line.startsWith('- **Gate:**'));
  if (gate === -1) return null;
  for (const line of lines.slice(gate + 1)) {
    const match = /^\s*- mutation:\s*(.*)$/s.exec(line);
    if (match) return match[1].replace(/`/g, '').trim();
  }
  return null;
}

function run(argv) {
  const { slug, number, options } = parseArgs(argv);
  const since = options.since === undefined ? null : commitSha(options.since);
  const file = `${PLANS}/${slug}/phase-${number}.md`;
  if (!existsSync(file)) throw new Stop(2, [`phase file not found: ${file}`], 'stderr');
  const value = mutationValue(readFileSync(file, 'utf8'));
  if (value === null) throw new Stop(2, [`no Gate mutation line in ${file}`], 'stderr');

  if (value === 'none') return ['Mutation: none'];
  if (value.startsWith('skipped - ')) return [`Mutation: ${value}`];
  if (value.startsWith('unsupported for ')) return [`Mutation: skipped - ${value}`];

  const config = readConfig(process.cwd());
  if (config.kind === 'none') return ['Mutation: skipped - Mutation Config is none'];
  const cont = `Continue: run /${value.split(' ')[0]} in a fresh Conversation.`;
  if (config.kind === 'missing') {
    throw new Stop(1, ['Mutation stopped: no Mutation Config at mutation.workflow.json', cont]);
  }
  if (config.kind === 'invalid') {
    throw new Stop(1, [`Mutation stopped: Mutation Config is invalid - ${config.detail}`, cont]);
  }
  return runGate(slug, config, cont, { since, facts: options.facts });
}

function phaseBase(slug) {
  const file = `${PLANS}/${slug}/plan.md`;
  if (!existsSync(file)) throw new Stop(2, [`plan not found: ${file}`], 'stderr');
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = /^- Phase base:\s*(.*)$/s.exec(line);
    if (match) return match[1].replace(/`/g, '').trim();
  }
  throw new Stop(2, [`no Phase base line in ${file}`], 'stderr');
}

function git(args) {
  return spawnSync('git', args, { cwd: process.cwd(), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

// On a Working Branch the gate diffs from merge-base(main, HEAD); on main it keeps the legacy Phase base.
function sinceRef(slug) {
  const branch = git(['symbolic-ref', '-q', '--short', 'HEAD']);
  if (branch.status === 0 && branch.stdout.trim() !== 'main') {
    const base = git(['merge-base', 'main', 'HEAD']);
    if (base.status === 0) return base.stdout.trim();
  }
  return phaseBase(slug);
}

// Changed paths from git status -z: [{ path, source }] (source: a rename's original path).
function changedEntries() {
  const fields = git(['status', '--porcelain', '-z', '--untracked-files=all']).stdout.split('\0');
  if (fields[fields.length - 1] === '') fields.pop();
  const entries = [];
  for (let i = 0; i < fields.length; i += 1) {
    const code = fields[i].slice(0, 2);
    const entry = { path: fields[i].slice(3), source: null };
    if (/[RC]/.test(code)) {
      i += 1;
      if (code.includes('R')) entry.source = fields[i];
    }
    entries.push(entry);
  }
  return entries;
}

function breachStop(detail, addon, log = null, changed = []) {
  const lines = [`Mutation stopped: gate script broke the Mutation Contract - ${detail}`];
  if (typeof log === 'string' && existsSync(log)) lines.push(`Log: ${log}`);
  lines.push(...changed);
  lines.push(`Continue: run /${addon} in a fresh Conversation.`);
  return new Stop(1, lines);
}

const isStrings = (v) => Array.isArray(v) && v.every((s) => typeof s === 'string');

// Returns the name of the first invalid result field, or null.
function badField(result) {
  if (!isStrings(result.files)) return 'files';
  if (!isStrings(result.unitSuites)) return 'unitSuites';
  const c = result.counts;
  if (c === null || typeof c !== 'object' || Array.isArray(c)) return 'counts';
  if (!Number.isInteger(c.killed)) return 'counts.killed';
  if (!Number.isInteger(c.survived)) return 'counts.survived';
  if (!Array.isArray(result.survivors)) return 'survivors';
  if (!(result.cause === null || (typeof result.cause === 'string' && result.cause !== ''))) return 'cause';
  if (!(result.log === undefined || result.log === null || typeof result.log === 'string')) return 'log';
  return null;
}

// Runs the gate script; `added` holds the paths that the run changed.
function spawnGate(dir, args, ref) {
  const paths = () => changedEntries().flatMap((e) => [e.path, e.source].filter((p) => p !== null));
  const before = new Set(paths());
  const res = spawnSync(process.execPath, [join(dir, 'scripts', 'mutation-gate.mjs'), ...args, '--since', ref], {
    cwd: process.cwd(),
    encoding: 'utf8',
  });
  return { res, added: paths().filter((p) => !before.has(p)) };
}

// The one JSON object line of the gate script's stdout as { line, result }, or null.
function parseOutput(stdout) {
  const outLines = stdout.split(/\r?\n/).filter((l) => l.trim() !== '');
  if (outLines.length !== 1) return null;
  try {
    const result = JSON.parse(outLines[0]);
    if (result === null || typeof result !== 'object' || Array.isArray(result)) return null;
    return { line: outLines[0], result };
  } catch {
    return null;
  }
}

// The breach detail of a result with valid fields against the exit code, else null.
function exitBreach(status, result) {
  if (status === 0 && result.survivors.length > 0) return 'exit 0 with survivors';
  if (status === 2 && result.survivors.length === 0) return 'exit 2 with no survivors';
  if (status === 1 && result.cause === null) return 'exit 1 with no cause';
  const detail = resultBreach(result);
  if (detail !== null) return detail;
  if (typeof result.log === 'string' && !existsSync(result.log)) return `log ${result.log} does not exist`;
  return null;
}

function runGate(slug, config, cont, { since, facts }) {
  const ref = since ?? sinceRef(slug);
  const found = resolveAddon(process.cwd(), config.addon);
  if (!found) throw new Stop(1, [`Mutation stopped: add-on '${config.addon}' is not installed`, cont]);
  const { waivers, breach: malformed } = readWaivers(process.cwd());
  if (malformed !== undefined) {
    throw new Stop(1, [
      `Mutation stopped: Waiver File is malformed - ${malformed}`,
      `Continue: repair ${WAIVER_FILE} by hand or restore it from git, then rerun /pull-work ${slug}.`,
    ]);
  }
  const { res, added } = spawnGate(found.dir, config.args, ref);

  let parsedLog = null;
  const breach = (detail) => breachStop(detail, config.addon, parsedLog, changedLines(added, slug));
  if (res.status !== 0 && res.status !== 1 && res.status !== 2) throw breach(`exit code ${res.status}`);
  const output = parseOutput(res.stdout ?? '');
  if (output === null) throw breach('stdout is not one JSON line');
  const { line, result } = output;
  parsedLog = result.log;
  const bad = badField(result);
  if (bad !== null) throw breach(`result field ${bad} is invalid`);
  const detail = killedLinesBreach(result) ?? exitBreach(res.status, result);
  if (detail !== null) throw breach(detail);
  if (added.length > 0) throw breach('run changed the working tree');

  const split = splitWaived(result.survivors, waivers, sourceLines(process.cwd()));
  if (facts !== undefined) {
    const waived = split.waived.map((survivor) => survivor.id);
    const data = { addon: config.addon, since: ref, status: res.status, result, waived };
    writeFileSync(facts, `${JSON.stringify(data)}\n`);
  }
  return gateLines(config.addon, { status: res.status, line, result }, split, waivers.length);
}

// The lines of a result that broke no contract rule; throws the Stop of exit 1 or 2.
function gateLines(addon, { status, line, result }, { open, waived }, persisted) {
  if (status === 1) {
    const lines = [`Mutation stopped: ${result.cause}`];
    if (typeof result.log === 'string') lines.push(`Log: ${result.log}`);
    lines.push(`Continue: run /${addon} in a fresh Conversation.`);
    throw new Stop(1, lines);
  }
  let matched = 0;
  if (status === 2) {
    if (waived.length === 0) throw new Stop(2, [`Mutation result: ${line}`]);
    if (open.length > 0) {
      const rest = JSON.stringify({ ...result, survivors: open });
      throw new Stop(2, [`Mutation result: ${rest}`, `Waived: ${waived.length}`]);
    }
    matched = waived.length;
  }

  const lines = passLines(addon, result);
  if (persisted > 0) lines.push(waiversLine(persisted, matched, 0));
  return lines;
}

function passLines(addon, result) {
  const files = result.files;
  if (files.length === 0) return [`Mutation: ${addon} - nothing to mutate`];
  const c = result.counts ?? {};
  const [killed, timeout, survived, noCoverage] = [c.killed, c.timeout, c.survived, c.noCoverage].map((n) => n ?? 0);
  const denom = killed + timeout + survived + noCoverage;
  const score = denom === 0 ? '100.0' : (((killed + timeout) / denom) * 100).toFixed(1);
  const lines = [
    `Mutation: ${addon} - ${files.length} files, ${killed} killed, ${survived} survived, ${noCoverage} no coverage, score ${score}%`,
  ];
  if (result.log) lines.push(`Mutation log: ${result.log}`);
  return lines;
}

try {
  const lines = run(process.argv.slice(2));
  process.stdout.write(`${lines.join('\n')}\n`);
  process.exitCode = 0;
} catch (err) {
  if (!(err instanceof Stop)) throw err;
  const out = err.stream === 'stderr' ? process.stderr : process.stdout;
  out.write(`${err.lines.join('\n')}\n`);
  process.exitCode = err.code;
}
