// Runs one phase's mutation Gate: classifies the phase file's `mutation:` line, then the
// Mutation Config. The Gate line is only read, never run. Writes no file.
// Not enabled, or Mutation Config none: prints one `Mutation: ...` line and exits 0.
// Stop (exit 1): `Mutation stopped: <cause>`, `Log: <log>` when a log is known, then `Continue: ...`.
// Exit 2: a usage line, or an unreadable Gate line, on stderr.
// Usage: node mutation-run.mjs <slug> <PNN>   (run from the repository root)
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { CONFIG_FILE, readConfig, resolveAddon } from './mutation-contract.mjs';

const USAGE = 'usage: node mutation-run.mjs <slug> <PNN>';
const PLANS = '.workflow/plans';
const GATE_LINE = /^\s+- mutation:\s*(.*)$/;
const ENABLED_ADDON = /^([a-z0-9][a-z0-9-]*) \([^()]*\)$/;

class Stop {
  constructor(code, lines, stream = 'stdout') {
    this.code = code;
    this.lines = lines;
    this.stream = stream;
  }
}

function parseArgs(argv) {
  const [slug, phase, ...extra] = argv;
  const match = /^P(\d+)$/.exec(phase ?? '');
  const valid = slug !== undefined && !slug.startsWith('-') && match !== null && extra.length === 0;
  if (!valid) throw new Stop(2, [USAGE], 'stderr');
  return { slug, number: match[1] };
}

// The value of the phase file's first `mutation:` Gate line, without surrounding backticks.
function gateValue(slug, number) {
  const file = `${PLANS}/${slug}/phase-${number}.md`;
  if (!existsSync(file)) throw new Stop(2, [`No phase file ${file}.`], 'stderr');
  const match = readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .map((line) => GATE_LINE.exec(line))
    .find(Boolean);
  if (!match) throw new Stop(2, [`No mutation Gate line in ${file}.`], 'stderr');
  return match[1].trim().replace(/^`+|`+$/g, '');
}

// The Brief line for a Gate line that is not enabled, or null when it is.
function briefLine(value) {
  if (value === 'none' || value.startsWith('skipped - ')) return `Mutation: ${value}`;
  if (value.startsWith('unsupported for ')) return `Mutation: skipped - ${value}`;
  return null;
}

// The stop shared by every Gate failure. The add-on to continue with is the config's,
// else the one the Gate line names; with neither, the plan goes back to the planner.
function stopped(cause, { slug, value, config, log }) {
  const addon = config.addon ?? ENABLED_ADDON.exec(value)?.[1];
  const command = addon === undefined ? `/work-planner ${slug}` : `/${addon}`;
  return new Stop(1, [
    `Mutation stopped: ${cause}`,
    ...(log === undefined ? [] : [`Log: ${log}`]),
    `Continue: run ${command} in a fresh Conversation.`,
  ]);
}

function mutationRun(argv) {
  const { slug, number } = parseArgs(argv);
  const top = spawnSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' });
  if (top.status === 0) process.chdir(top.stdout.trim());

  const value = gateValue(slug, number);
  const brief = briefLine(value);
  if (brief !== null) return [brief];

  const config = readConfig(process.cwd());
  const stop = (cause) => stopped(cause, { slug, value, config });
  if (config.kind === 'none') return ['Mutation: skipped - Mutation Config is none'];
  if (config.kind === 'missing') throw stop(`no Mutation Config at ${CONFIG_FILE}`);
  if (config.kind === 'invalid') throw stop(`Mutation Config is invalid - ${config.detail}`);
  if (resolveAddon(config.addon) === null) throw stop(`add-on '${config.addon}' is not installed`);
  return [];
}

try {
  const lines = mutationRun(process.argv.slice(2));
  if (lines.length > 0) process.stdout.write(`${lines.join('\n')}\n`);
} catch (err) {
  if (!(err instanceof Stop)) throw err;
  const out = err.stream === 'stderr' ? process.stderr : process.stdout;
  out.write(`${err.lines.join('\n')}\n`);
  process.exitCode = err.code;
}
