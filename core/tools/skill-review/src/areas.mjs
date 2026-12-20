const ROOT_BRANCHES = /Root branches/;
const LIST_ITEM = /^(\d+)\. (.+)$/;
const ITEM_SPLIT = /,\s*|\s+and\s+/;

// The brain-storm Area values in a skill text: `<n>: <item>` per item of the Root branches list, or [].
export function areasOf(skillText) {
  const lines = String(skillText ?? '').split(/\r?\n/);
  const at = lines.findIndex((line) => ROOT_BRANCHES.test(line));
  if (at < 0) return [];
  const out = [];
  let started = false;
  for (let i = at + 1; i < lines.length; i++) {
    const line = lines[i];
    const m = LIST_ITEM.exec(line);
    if (!m) {
      if (!started && line.trim() === '') continue;
      break;
    }
    started = true;
    const items = m[2].replace(/\.\s*$/, '').split(ITEM_SPLIT).map((s) => s.trim().toLowerCase()).filter(Boolean);
    for (const item of items) out.push(`${m[1]}: ${item}`);
  }
  return out;
}
