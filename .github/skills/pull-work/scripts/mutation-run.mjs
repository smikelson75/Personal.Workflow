// Reads a phase Gate's mutation line and prints the Brief line; runs no gate script yet.
// Exit 0: pass or skipped. Exit 1: stop (stdout). Exit 2: usage or a missing item, on stderr
//   (from S08, exit 2 also means survivors, with stdout).
// Usage: node mutation-run.mjs <slug> <PNN>   (run from the repository root)
import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { readConfig, resolveAddon } from './mutation-contract.mjs';

const USAGE = 'usage: node mutation-run.mjs <slug> <PNN>';
const PLANS = '.workflow/plans';

class Stop {
  constructor(code, lines, stream = 'stdout') {
    this.code = code;
    this.lines = lines;
    this.stream = stream;
  }
}

function parseArgs(argv) {
  const [slug, phase, ...extra] = argv;
  const valid =
    slug !== undefined && !slug.startsWith('-') && phase !== undefined && /^P\d+$/.test(phase) && extra.length === 0;
  if (!valid) throw new Stop(2, [USAGE], 'stderr');
  return { slug, number: phase.slice(1).padStart(2, '0') };
}

// The value of the first `- mutation:` line after the `- **Gate:**` line, or null.
function mutationValue(text) {
  const lines = text.split(/\r?\n/);
  const gate = lines.findIndex((line) => line.startsWith('- **Gate:**'));
  if (gate === -1) return null;
  for (const line of lines.slice(gate + 1)) {
    const match = /^\s*- mutation:\s*(.*)$/.exec(line);
    if (match) return match[1].replace(/`/g, '').trim();
  }
  return null;
}

function run(argv) {
  const { slug, number } = parseArgs(argv);
  const file = `${PLANS}/${slug}/phase-${number}.md`;
  if (!existsSync(file)) throw new Stop(2, [`phase file not found: ${file}`], 'stderr');
  const value = mutationValue(readFileSync(file, 'utf8'));
  if (value === null) throw new Stop(2, [`no Gate mutation line in ${file}`], 'stderr');

  if (value === 'none') return ['Mutation: none'];
  if (value.startsWith('skipped - ')) return [`Mutation: ${value}`];
  if (value.startsWith('unsupported for ')) return [`Mutation: skipped - ${value}`];

  const config = readConfig(process.cwd());
  if (config.kind === 'none') return ['Mutation: skipped - Mutation Config is none'];
  if (config.kind !== 'addon') throw new Stop(1, ['Mutation stopped: gate run is not implemented']);
  return runGate(slug, config);
}

function phaseBase(slug) {
  const file = `${PLANS}/${slug}/plan.md`;
  if (!existsSync(file)) throw new Stop(2, [`plan not found: ${file}`], 'stderr');
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = /^- Phase base:\s*(.*)$/.exec(line);
    if (match) return match[1].replace(/`/g, '').trim();
  }
  throw new Stop(2, [`no Phase base line in ${file}`], 'stderr');
}

function runGate(slug, config) {
  const ref = phaseBase(slug);
  const found = resolveAddon(process.cwd(), config.addon);
  if (!found) throw new Stop(2, [`add-on not found: ${config.addon}`], 'stderr');
  const res = spawnSync(
    process.execPath,
    [join(found.dir, 'scripts', 'mutation-gate.mjs'), ...config.args, '--since', ref],
    { cwd: process.cwd(), encoding: 'utf8' },
  );
  if (res.status !== 0) throw new Stop(1, [`Mutation stopped: gate script did not exit 0`]);
  let result;
  try {
    result = JSON.parse(res.stdout.trim());
  } catch {
    throw new Stop(1, ['Mutation stopped: gate result is not one JSON line']);
  }
  const files = Array.isArray(result.files) ? result.files : [];
  if (files.length === 0) return [`Mutation: ${config.addon} - nothing to mutate`];
  const c = result.counts ?? {};
  const [killed, timeout, survived, noCoverage] = [c.killed, c.timeout, c.survived, c.noCoverage].map((n) => n ?? 0);
  const denom = killed + timeout + survived + noCoverage;
  const score = denom === 0 ? '100.0' : (((killed + timeout) / denom) * 100).toFixed(1);
  const lines = [
    `Mutation: ${config.addon} - ${files.length} files, ${killed} killed, ${survived} survived, ${noCoverage} no coverage, score ${score}%`,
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
