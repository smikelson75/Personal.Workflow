// The test suites of Personal.Workflow that `/fix-cause` runs and requires: `tests/` and the `tests/` of each tool
// under `core/tools/` (R182). Nothing here writes a file.
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const REQUIRED = ['tests', 'core/tools/workflow-check/tests', 'core/tools/workflow-core/tests'];

// The `.test.mjs` files under `dir`, as repo-relative paths with / separators.
function testFilesIn(dir, rel) {
  if (!existsSync(dir) || !statSync(dir).isDirectory()) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const child = `${rel}/${entry.name}`;
    if (entry.isDirectory()) return testFilesIn(join(dir, entry.name), child);
    return entry.name.endsWith('.test.mjs') ? [child] : [];
  });
}

const inRoot = (root, folder) => testFilesIn(join(root, ...folder.split('/')), folder);

// The required test folders that do not exist, are not folders, or hold no `.test.mjs` file at any depth.
export function missingTestFolders(root) {
  return REQUIRED.filter((folder) => inRoot(root, folder).length === 0).map((folder) => `${folder}/`);
}

// Every `.test.mjs` file under `tests/` and under each `core/tools/<tool>/tests/`, tools in name order.
export function suiteFiles(root) {
  const toolsDir = join(root, 'core', 'tools');
  const tools = existsSync(toolsDir) && statSync(toolsDir).isDirectory()
    ? readdirSync(toolsDir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort()
    : [];
  return [
    ...inRoot(root, 'tests'),
    ...tools.flatMap((tool) => inRoot(root, `core/tools/${tool}/tests`)),
  ];
}
