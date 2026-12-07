// The AGENTS.md Stack statement, as an importable module with no side effects.
// readStack(root) returns the Stack IDs from the first `Stack:` line of <root>/AGENTS.md,
// or null when the file or the line is missing.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const STACK_LINE = /^(?:- )?stack:\s*(.+)$/i;

export function readStack(root = process.cwd()) {
  let text;
  try {
    text = readFileSync(join(root, 'AGENTS.md'), 'utf8');
  } catch {
    return null;
  }
  for (const line of text.split(/\r?\n/)) {
    const match = STACK_LINE.exec(line);
    if (match) return match[1].split(',').map((id) => id.trim()).filter(Boolean);
  }
  return null;
}
