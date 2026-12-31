// The formatting commit of a Card: formats the existing files of its `Files` and commits the ones that changed.
import { formatCard as formatStep } from './lint-format-core.mjs';
import { lintPort } from './lint-port.mjs';

// Returns { code, lines } and prints nothing. `command` is what to rerun after a stop: work-planner or pull-work.
export const formatCard = (root, options) => formatStep(lintPort(root), options);
