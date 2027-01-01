// Pure runtime path rule of a Workflow source; reads no argv, env, file, or network.

// In a Workflow source, core/ is installed as .github/ at runtime; otherwise the path is unchanged.
export function asRuntimePath(path, workflowSource) {
  if (workflowSource && path.startsWith('core/')) return `.github/${path.slice('core/'.length)}`;
  return path;
}
