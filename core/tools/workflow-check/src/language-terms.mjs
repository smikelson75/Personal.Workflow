const BULLET = /^- (.*)$/;
const BACKTICKED = /`([^`]+)`/g;

function backtickedSpans(text) {
  return [...text.matchAll(BACKTICKED)].map((m) => m[1]);
}

// Returns the terms a Language bullet declares, in order of appearance.
// - A bullet whose text starts with a backtick declares the backticked spans
//   before the first " - " (or the whole rest of the line when there is none).
// - A bullet whose text starts with "new:" declares every backticked span.
// - Any other bullet declares nothing.
export function declaredTerms(text) {
  const match = BULLET.exec(text);
  if (!match) return [];
  const rest = match[1];
  if (rest.startsWith('`')) {
    const sep = rest.indexOf(' - ');
    const head = sep === -1 ? rest : rest.slice(0, sep);
    return backtickedSpans(head);
  }
  if (rest.startsWith('new:')) {
    return backtickedSpans(rest);
  }
  return [];
}
