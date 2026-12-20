// Reads the `## Retired` skeleton line from LANGUAGE-FORMAT.md text and checks its `Retired by` part.
export function retiredSkeletonLine(formatText) {
  const lines = formatText.split(/\r?\n/);
  const start = lines.findIndex((l) => l.trim() === '## Retired');
  if (start === -1) return null;
  for (let i = start + 1; i < lines.length; i++) {
    if (/^```/.test(lines[i])) return null;
    if (lines[i].startsWith('- ')) return lines[i];
  }
  return null;
}

export function skeletonHasRetiredBy(line) {
  return typeof line === 'string' && /Retired by `context-YYYY-MM-DD-HHmm\.md`\.$/.test(line);
}
