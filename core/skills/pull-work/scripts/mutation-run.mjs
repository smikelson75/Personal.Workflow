// Reads a phase Gate's mutation line and prints the Brief line; runs no gate script yet.
// Exit 0: pass or skipped. Exit 1: stop (stdout). Exit 2: usage or a missing item, on stderr
//   (from S08, exit 2 also means survivors, with stdout).
// Usage: node mutation-run.mjs <slug> <PNN> [--since <ref>] [--facts <path>]   (run from the repository root)
//   --since names the commit the gate script diffs from; --facts writes the whole gate result to a file.
// Imported, it does nothing until mutationRun is called.
import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readConfig, readWaivers, resolveAddon, sourceLines } from './mutation-contract.mjs';
import { gateStep } from './mutation-result-core.mjs';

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

// Runs the gate script; `added` holds the paths that the run changed.
function spawnGate(dir, args, ref) {
  const paths = () => changedEntries().flatMap((e) => [e.path, e.source].filter((p) => p !== null));
  const before = new Set(paths());
  const res = spawnSync(process.execPath, [join(dir, 'scripts', 'mutation-gate.mjs'), ...args, '--since', ref], {
    cwd: process.cwd(),
    encoding: 'utf8',
  });
  return { status: res.status, stdout: res.stdout ?? '', added: paths().filter((p) => !before.has(p)) };
}

function runGate(slug, config, cont, { since, facts }) {
  const ref = since ?? sinceRef(slug);
  const found = resolveAddon(process.cwd(), config.addon);
  if (!found) throw new Stop(1, [`Mutation stopped: add-on '${config.addon}' is not installed`, cont]);
  const request = {
    addon: config.addon,
    slug,
    waivers: readWaivers(process.cwd()),
    linesOf: sourceLines(process.cwd()),
    logExists: existsSync,
  };
  const step = gateStep(request, () => spawnGate(found.dir, config.args, ref));
  if (facts !== undefined && step.facts !== null) {
    const data = { addon: config.addon, since: ref, ...step.facts };
    writeFileSync(facts, `${JSON.stringify(data)}\n`);
  }
  if (step.code !== 0) throw new Stop(step.code, step.lines);
  return step.lines;
}

// One run of the command line `args` from the current directory: { status, stdout, stderr } for a normal end and for
// every Stop. Throws every other error.
export function mutationRun(args) {
  try {
    return { status: 0, stdout: `${run(args).join('\n')}\n`, stderr: '' };
  } catch (err) {
    if (!(err instanceof Stop)) throw err;
    const output = { status: err.code, stdout: '', stderr: '' };
    output[err.stream] = `${err.lines.join('\n')}\n`;
    return output;
  }
}

// True when this file is the script that Node was started with, also through a linked folder.
function isMainScript() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isMainScript()) {
  const { status, stdout, stderr } = mutationRun(process.argv.slice(2));
  process.stdout.write(stdout);
  process.stderr.write(stderr);
  process.exitCode = status;
}
