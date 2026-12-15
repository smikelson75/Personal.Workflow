// Pure merge of mutation.workflow.json for mutation-config.mjs. Only `addon` and `args`
// are set; every other key is kept as JSON.parse reads it.

const ADDON = 'stryker-node-esm';

function sameArgs(value, args) {
  return Array.isArray(value) && value.length === args.length && value.every((item, i) => item === args[i]);
}

// `text` is the file's text or null when the file is absent. `args` is the new args array.
// Returns { problem } (one line) when `text` is not a JSON object, else { data, changed }.
export function mergeConfig(text, args) {
  let parsed = {};
  if (text !== null) {
    try {
      parsed = JSON.parse(text);
    } catch (error) {
      return { problem: String(error.message).replace(/\s*\r?\n\s*/g, ' ') };
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return { problem: 'not a JSON object' };
    }
  }

  const entries = Object.entries(parsed);
  const hasAddon = entries.some(([key]) => key === 'addon');
  const hasArgs = entries.some(([key]) => key === 'args');
  const merged = entries.map(([key, value]) => {
    if (key === 'addon') return [key, ADDON];
    if (key === 'args') return [key, args];
    return [key, value];
  });
  if (!hasAddon) merged.unshift(['addon', ADDON]);
  if (!hasArgs) {
    const at = merged.findIndex(([key]) => key === 'addon');
    merged.splice(at + 1, 0, ['args', args]);
  }

  const addonValue = parsed.addon;
  const changed = !(hasAddon && addonValue === ADDON && hasArgs && sameArgs(parsed.args, args));
  return { data: Object.fromEntries(merged), changed };
}
