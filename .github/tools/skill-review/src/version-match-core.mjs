const BASE_DIR = 'Base directory for this skill:';

// The skill body: LF line endings, no base-directory line, no frontmatter, trimmed.
export function bodyOf(text) {
  let s = String(text ?? '').replace(/\r\n/g, '\n');
  const lead = s.trimStart();
  if (lead.startsWith(BASE_DIR)) {
    const nl = lead.indexOf('\n');
    s = nl < 0 ? '' : lead.slice(nl + 1);
  }
  const front = s.trimStart();
  if (/^---[ \t]*(\n|$)/.test(front)) {
    const rest = front.replace(/^---[ \t]*\n?/, '');
    const close = /^---[ \t]*$/m.exec(rest);
    if (close) s = rest.slice(close.index + close[0].length);
  }
  return s.trim();
}

// True when the logged text is the committed text, alone or followed by the slash command's ARGUMENTS line.
export function sameSkillText(logged, committed) {
  const lb = bodyOf(logged);
  const cb = bodyOf(committed);
  if (lb === cb) return true;
  if (cb === '') return false;
  return lb.startsWith(cb) && /^\n+ARGUMENTS: /.test(lb.slice(cb.length));
}

// The commits made at or before atMs, newest first; equal times keep the given order.
export function newestFirst(commits, atMs) {
  if (typeof atMs !== 'number' || Number.isNaN(atMs)) return [];
  return commits
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => c.timeMs <= atMs)
    .sort((a, b) => b.c.timeMs - a.c.timeMs || a.i - b.i)
    .map(({ c }) => c);
}
