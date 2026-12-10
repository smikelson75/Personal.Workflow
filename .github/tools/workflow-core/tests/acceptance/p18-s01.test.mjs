import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { test } from 'node:test';

// The tool names are built from parts so this file, which lives under `.github/`,
// never spells one (R126).
const TOOL_NAMES = ['stryk' + 'er', 'grem' + 'lins', 'cargo-' + 'mut' + 'ants'];

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

// Returns `<path>:<line>: <name>` for every case-insensitive tool-name match
// in a file path or a file line under `<root>/.github`.
function toolNameMatches(root) {
  const base = join(root, '.github');
  const found = [];
  for (const file of walk(base)) {
    const rel = relative(root, file).split('\\').join('/');
    for (const name of TOOL_NAMES) {
      if (rel.toLowerCase().includes(name)) found.push(`${rel}: path names ${name}`);
    }
    const text = readFileSync(file, 'utf8');
    text.split(/\r?\n/).forEach((line, i) => {
      const lower = line.toLowerCase();
      for (const name of TOOL_NAMES) {
        if (lower.includes(name)) found.push(`${rel}:${i + 1}: ${name}`);
      }
    });
  }
  return found;
}

test('[R126-12] the Personal.Workflow `.github/` tree holds 0 case-insensitive mutation tool names', () => {
  const found = toolNameMatches('.');
  assert.deepEqual(found, [], `.github/ must name no mutation tool:\n${found.join('\n')}`);
});

test('[R126-13] the R126-12 scan reports a tool name in a skill line and in a script path', () => {
  const root = mkdtempSync(join(tmpdir(), 'p18-s01-'));
  try {
    mkdirSync(join(root, '.github/skills/onboard-project'), { recursive: true });
    writeFileSync(
      join(root, '.github/skills/onboard-project/SKILL.md'),
      `# Onboard\n\n- TypeScript -> \`${TOOL_NAMES[0].toUpperCase()}-js\`\n`,
    );
    mkdirSync(join(root, '.github/skills/work-planner/scripts'), { recursive: true });
    writeFileSync(join(root, `.github/skills/work-planner/scripts/${TOOL_NAMES[2]}.mjs`), '// empty\n');
    const found = toolNameMatches(root);
    assert.deepEqual(found.sort(), [
      `.github/skills/onboard-project/SKILL.md:3: ${TOOL_NAMES[0]}`,
      `.github/skills/work-planner/scripts/${TOOL_NAMES[2]}.mjs: path names ${TOOL_NAMES[2]}`,
    ].sort());
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
