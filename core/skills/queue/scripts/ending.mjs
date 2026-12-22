// Prints one random Entry ending: 5 characters from a-z and 0-9, then one line feed. Read-only.
// Exit 0: printed. Exit 2: usage.
// Usage: node ending.mjs   (run from the Project Repo root)
import { randomInt } from 'node:crypto';

const USAGE = 'usage: node ending.mjs';
const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
const LENGTH = 5;

function runCli(argv) {
  if (argv.length !== 0) return { code: 2, lines: [USAGE] };
  let ending = '';
  for (let i = 0; i < LENGTH; i += 1) ending += ALPHABET[randomInt(ALPHABET.length)];
  return { code: 0, lines: [ending] };
}

const { code, lines } = runCli(process.argv.slice(2));
process[code === 0 ? 'stdout' : 'stderr'].write(`${lines.join('\n')}\n`);
process.exitCode = code;
