// Tells whether the current folder is a Personal.Workflow source, and maps Workflow Core paths to their runtime copies.
import { statSync } from 'node:fs';

const CORE_MARKER = 'core/skills/pull-work/SKILL.md';
const ADDON_MARKER = 'language-addons/README.md';

const isFile = (path) => {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
};

// True when both marker files exist as files relative to the current folder.
export function isWorkflowSource() {
  return isFile(CORE_MARKER) && isFile(ADDON_MARKER);
}
