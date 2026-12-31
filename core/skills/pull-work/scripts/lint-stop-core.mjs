// What a stopped lint outcome says; no file, Git, or process access.
export const LINT_CONFIG_FILE = 'lint.workflow.json';

// The two lines of a stopped outcome: the cause, then what to do next.
export function stopLines(outcome, command, slug) {
  const next =
    outcome.addon === null
      ? `Correct or delete ${LINT_CONFIG_FILE}, then rerun /${command} ${slug}.`
      : `Continue: run /${outcome.addon} in a fresh Conversation.`;
  return [`Lint stopped: ${outcome.stopped}`, next];
}
