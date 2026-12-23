// Runs the lint add-on of the Lint Config: the file and process work around lint-core.mjs.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { lintStackOf, mergeLintResults, readConfigText, readLintRun, splitPaths } from './lint-core.mjs';
import { addonDirs, readStack } from './mutation-contract.mjs';

export const LINT_CONFIG_FILE = 'lint.workflow.json';

const MAX_BUFFER = 64 * 1024 * 1024;

function readConfig(path) {
  let text;
  try {
    text = readFileSync(path, 'utf8');
  } catch {
    return { kind: 'invalid', detail: 'not one JSON object', addon: null };
  }
  return readConfigText(text);
}

// Returns { dir, stack } of the first candidate folder that holds a lint add-on, or null.
function resolveLintAddon(root, addon) {
  for (const dir of addonDirs(root, addon)) {
    const skill = join(dir, 'SKILL.md');
    const script = join(dir, 'scripts', 'lint-check.mjs');
    if (!existsSync(skill) || !existsSync(script)) continue;
    const stack = lintStackOf(readFileSync(skill, 'utf8'));
    if (stack !== null) return { dir, stack };
  }
  return null;
}

// Starts no program. Returns null without a Lint Config, else { stopped: <cause>, addon } or { addon, args, dir }.
export function lintSetup(root) {
  const configPath = join(root, LINT_CONFIG_FILE);
  if (!existsSync(configPath)) return null;

  const config = readConfig(configPath);
  const { addon } = config;
  const stopped = (cause) => ({ stopped: cause, addon });
  if (config.kind === 'invalid') return stopped(`Lint Config is invalid - ${config.detail}`);

  const found = resolveLintAddon(root, addon);
  if (!found) return stopped(`add-on '${addon}' is not installed`);
  const { ids } = readStack(root);
  if (!ids.includes(found.stack)) {
    const shown = ids.length === 0 ? 'none' : ids.join(', ');
    return stopped(`add-on '${addon}' is for stack '${found.stack}' but Stack: is '${shown}'`);
  }
  return { addon, args: config.args, dir: found.dir };
}

// Returns null without a Lint Config, else { stopped: <cause>, addon } or { result, addon }. With `at`, the lint
// script reads the paths at that commit.
export function runLint(root, operation, paths, { at } = {}) {
  const setup = lintSetup(root);
  if (setup === null || setup.stopped !== undefined) return setup;

  const { addon, args, dir } = setup;
  const stopped = (cause) => ({ stopped: cause, addon });
  const ref = at === undefined ? [] : ['--at', at];
  const command = [process.execPath, join(dir, 'scripts', 'lint-check.mjs'), operation, ...args, ...ref, '--'];
  const results = [];
  for (const batch of splitPaths(command, paths)) {
    const [program, ...rest] = command;
    const res = spawnSync(program, [...rest, ...batch], { cwd: root, encoding: 'utf8', maxBuffer: MAX_BUFFER });
    const run = readLintRun({ status: res.status, signal: res.signal, stdout: res.stdout ?? '', given: batch });
    if (run.breach !== undefined) return stopped(`lint script broke its contract - ${run.breach}`);
    if (run.cause !== undefined) return stopped(run.cause);
    results.push(run.result);
  }
  return { result: mergeLintResults(results), addon };
}

// The two lines of a stopped outcome: the cause, then what to do next.
export function stopLines(outcome, command, slug) {
  const next =
    outcome.addon === null
      ? `Correct or delete ${LINT_CONFIG_FILE}, then rerun /${command} ${slug}.`
      : `Continue: run /${outcome.addon} in a fresh Conversation.`;
  return [`Lint stopped: ${outcome.stopped}`, next];
}

// Returns null when the lint setup is usable or absent, else the two stop lines.
export function setupStop(root, command, slug) {
  const outcome = runLint(root, 'check', []);
  if (outcome === null || outcome.stopped === undefined) return null;
  return stopLines(outcome, command, slug);
}
