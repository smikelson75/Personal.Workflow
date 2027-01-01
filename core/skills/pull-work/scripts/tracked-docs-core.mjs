// Pure Tracked Doc rules: the tag line pattern and the `Tracked Docs:` line; reads no argv, env, file, or network.

export const TAG_RE = /^<!-- tracked-doc: ([a-z0-9]+(?:-[a-z0-9]+)*(?:, [a-z0-9]+(?:-[a-z0-9]+)*)*) -->$/;

export function formatTrackedDocsLine(slugs, matched, refreshed) {
  if (matched.length === 0) {
    return `Tracked Docs: none tagged for ${slugs.length > 0 ? slugs.join(', ') : 'none'}`;
  }
  const refreshedSet = new Set(refreshed);
  const unchanged = matched.filter((path) => !refreshedSet.has(path));
  const parts = [];
  if (refreshed.length > 0) parts.push(`refreshed ${refreshed.join(', ')}`);
  if (unchanged.length > 0) parts.push(`unchanged ${unchanged.join(', ')}`);
  return `Tracked Docs: ${parts.join('; ')}`;
}
