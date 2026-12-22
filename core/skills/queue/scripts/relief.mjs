// Prints the active Relief on one Product as JSON { name, route, sessions }, or `none`. Read-only.
// Exit 0: printed. Exit 2: usage. Any other exit is a stop of `queue.mjs status`, with its stderr lines and stdout empty.
// Usage: node relief.mjs <slug>   (run from the repository root)
import { reliefFacts } from './queue.mjs';

const USAGE = 'usage: node relief.mjs <slug>';
// The Product slug rule of queue-file-core.mjs.
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

function runCli(argv) {
  if (argv.length !== 1 || !SLUG.test(argv[0])) return { code: 2, lines: [USAGE] };
  const relief = reliefFacts();
  if (relief?.code !== undefined) return relief;
  if (relief?.state !== 'active' || relief.product !== argv[0]) return { code: 0, lines: ['none'] };
  const { name, route, sessions } = relief;
  return { code: 0, lines: [JSON.stringify({ name, route, sessions })] };
}

const { code, lines } = runCli(process.argv.slice(2));
process[code === 0 ? 'stdout' : 'stderr'].write(`${lines.join('\n')}\n`);
process.exitCode = code;
