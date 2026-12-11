// Flags string literals from a card's acceptance tests that reappear verbatim in
// the product files it changed but not in the spec or the card: the signature of
// code special-cased to pass a test. Exit 1 when any are found, 0 otherwise.
// Usage: node fixture-leak.mjs --spec <spec.md> --tests <paths...> --src <paths...>
//          [--phase <phase-file> --card <SNN>]
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const MIN_LENGTH = 8;
const CODE_EXT = /^\.(c|cc|cpp|cs|go|java|js|jsx|kt|mjs|cjs|php|ps1|py|rb|rs|swift|ts|tsx)$/i;
const TEST_DIRS = new Set(['test', 'tests', '__tests__']);

function parseArgs(argv) {
  const out = { spec: [], tests: [], src: [], phase: [], card: [] };
  let key = null;
  for (const a of argv) {
    if (a.startsWith('--')) key = a.slice(2);
    else if (key in out) out[key].push(a);
  }
  return out;
}

function files(paths) {
  const result = [];
  const walk = (p) => {
    if (!existsSync(p)) return;
    if (statSync(p).isDirectory()) readdirSync(p).forEach((n) => walk(join(p, n)));
    else result.push(p);
  };
  paths.forEach(walk);
  return result;
}

const IMPORT_LINE = /^\s*(import|export\s.*\sfrom|using|#include|from\s\S+\simport)\b|\brequire\(/;

// A test file is named *.test.* or *.spec.*, or sits under a test/, tests/ or __tests__/ directory.
export function isTestFile(path) {
  const segments = path.split(/[\\/]/);
  const name = segments[segments.length - 1];
  return /\.(test|spec)\./.test(name) || segments.slice(0, -1).some((s) => TEST_DIRS.has(s));
}

// The path a scanned file is classified by: relative to the working folder when the
// file lies inside it, so ancestors outside the repository do not make a product file a test.
export function scanPath(path, cwd = process.cwd()) {
  const rel = relative(cwd, resolve(path));
  return rel === '' || rel.startsWith('..') || isAbsolute(rel) ? path : rel;
}

// Contract strings are names the spec or tooling defines (flags, paths, file names,
// identifiers, labelled messages), not synthetic fixture data.
export function isContractLiteral(lit) {
  return (
    lit.split(/\s+/).some((token) => /^-{1,2}[A-Za-z]/.test(token)) ||
    /[/\\]/.test(lit) ||
    /^[^\s/\\]+\.[A-Za-z0-9]+$/.test(lit) ||
    /^[A-Za-z_][A-Za-z0-9_.-]*$/.test(lit) ||
    /^[A-Za-z][A-Za-z -]*: /.test(lit)
  );
}

// The text of one card: from its `## SNN ` heading to the next `## ` heading.
export function cardSection(phaseText, id) {
  const lines = phaseText.split(/\r?\n/);
  const start = lines.findIndex((l) => l.startsWith(`## ${id} `));
  if (start < 0) return '';
  let end = lines.findIndex((l, i) => i > start && l.startsWith('## '));
  if (end < 0) end = lines.length;
  return lines.slice(start, end).join('\n');
}

export function literals(path) {
  const lines = readFileSync(path, 'utf8').split(/\r?\n/);
  const found = new Set();
  if (CODE_EXT.test(extname(path))) {
    for (const line of lines) {
      if (IMPORT_LINE.test(line)) continue;
      for (const m of line.matchAll(/(['"`])((?:\\.|(?!\1)[^\\])*)\1/g)) found.add(m[2]);
    }
  } else {
    for (const line of lines) found.add(line.trim());
  }
  return [...found].filter((s) => s.trim().length >= MIN_LENGTH && !s.includes('${'));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = parseArgs(process.argv.slice(2));
  const phaseFile = args.phase[0];
  const cardId = args.card[0];
  const cardText =
    phaseFile && cardId && existsSync(phaseFile) ? cardSection(readFileSync(phaseFile, 'utf8'), cardId) : '';
  const spec = [...files(args.spec).map((f) => readFileSync(f, 'utf8')), cardText].join('\n');
  const candidates = new Set(
    files(args.tests)
      .flatMap(literals)
      .filter((s) => !spec.includes(s) && !isContractLiteral(s)),
  );

  let hits = 0;
  for (const src of files(args.src).filter((f) => !isTestFile(scanPath(f)))) {
    readFileSync(src, 'utf8').split(/\r?\n/).forEach((line, i) => {
      for (const lit of candidates) {
        if (line.includes(lit)) {
          hits += 1;
          console.log(`${src.split('\\').join('/')}:${i + 1}: test literal ${JSON.stringify(lit)}`);
        }
      }
    });
  }
  console.log(`fixture-leak: ${hits} hits`);
  process.exit(hits ? 1 : 0);
}
