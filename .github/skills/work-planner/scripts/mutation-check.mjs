// Reports what the repository's Mutation Config says about mutation testing.
// Exit 0: an optional `warning: mutation: <cause>` line, then one `mutation: <line>`.
// Exit 3: `warning: mutation: <cause>`, then `mutation: skipped - <cause>` (the default answer).
// Exit 2: a usage line on stderr.
// Writes nothing unless --record-none, which records `none` as the Mutation Config; never commits.
// Usage: node mutation-check.mjs [--record-none]   (run from the repository root)
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readStack } from '../../agents-md/scripts/stack-line.mjs';
import { CONFIG_FILE, readConfig, resolveAddon } from '../../pull-work/scripts/mutation-contract.mjs';

const USAGE = 'usage: node mutation-check.mjs [--record-none]';
const NONE_CONFIG = '{"addon": "none"}\n';

const answer = (line, cause) => ({
  code: 0,
  lines: [...(cause ? [`warning: mutation: ${cause}`] : []), `mutation: ${line}`],
});

const skipped = (cause) => ({
  code: 3,
  lines: [`warning: mutation: ${cause}`, `mutation: skipped - ${cause}`],
});

function check(root) {
  const config = readConfig(root);
  if (config.kind === 'missing') return skipped(`no Mutation Config at ${CONFIG_FILE}`);
  if (config.kind === 'invalid') return skipped(`Mutation Config is invalid - ${config.detail}`);
  if (config.kind === 'none') return answer('none', 'Mutation Config is none');
  return checkAddon(config.addon, root);
}

// The add-on must be installed and be for a stack the repository states.
function checkAddon(addon, root) {
  const found = resolveAddon(addon, process.env, root);
  if (!found) return skipped(`add-on '${addon}' is not installed`);

  const ids = readStack(root) ?? [];
  const stack = found.stacks.find((id) => ids.includes(id));
  if (stack === undefined) {
    return skipped(
      `add-on '${addon}' is for stack '${found.stacks.join(', ')}' but Stack: is '${ids.join(', ') || 'none'}'`,
    );
  }
  return answer(`${addon} (${stack})`);
}

function recordNone(root) {
  writeFileSync(join(root, CONFIG_FILE), NONE_CONFIG);
  return answer('none');
}

const [flag, ...extra] = process.argv.slice(2);

if ((flag !== undefined && flag !== '--record-none') || extra.length > 0) {
  process.stderr.write(`${USAGE}\n`);
  process.exitCode = 2;
} else {
  const result = flag === '--record-none' ? recordNone(process.cwd()) : check(process.cwd());
  process.stdout.write(`${result.lines.join('\n')}\n`);
  process.exitCode = result.code;
}
