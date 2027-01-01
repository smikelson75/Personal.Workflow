// Branch Landing library: reports whether the Working Branch is ready to land and merges a moved main.
// Writes only through `git merge` (sync).
// Exit 0: lines on stdout. Exit 2: usage on stderr. Exit 3: stop lines on stdout. Exit 4: nothing to land.
// Usage: node land.mjs <status|sync <slug>|land <slug> [--subject <text>]>   (run from the repository root)
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { changedProducts, isLandingReady, landCommand, productFacts } from './land-command-core.mjs';
import { landingPort } from './landing-port.mjs';

const port = landingPort('pull-work');

// Sorted unique slugs of the Products the branch changes against main.
export function modifiedProducts() {
  return changedProducts(port);
}

// The Product's landing facts at HEAD.
export function productState(slug) {
  return productFacts(slug, port);
}

export function landingReady() {
  return isLandingReady(port);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const out = landCommand(process.argv.slice(2), port);
    process.stdout.write(out.stdout);
    process.stderr.write(out.stderr);
    process.exitCode = out.code;
  } catch (err) {
    process.stderr.write(`${err.message}\n`);
    process.exitCode = 1;
  }
}
