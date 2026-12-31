// The lint errors that given files already hold: connects old-lint-step-core.mjs with the repository.
import { lintPort } from './lint-port.mjs';
import { oldLint as oldLintStep } from './old-lint-step-core.mjs';

// Returns null without a Lint Config, else { stopped: <cause>, addon } or { entries }.
export const oldLint = (root, paths, options) => oldLintStep(lintPort(root), paths, options);
