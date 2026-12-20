export const TERM = /^- `[^`]+` - \S.*$/;
export const RETIRED = /^- `[^`]+` -> `[^`]+` - \S.*$/;
export const RETIRED_FULL =
  /^- `[^`]+` -> `[^`]+` - (\S.*\.) Retired by `(context-\d{4}-\d{2}-\d{2}-\d{4}\.md)`\.$/;
const FIRST_TICK = /`([^`]+)`/;

export function retiredBy(text) {
  const match = RETIRED_FULL.exec(text);
  if (!match || match[1].includes('Retired by')) return null;
  return match[2];
}

// The lines under the first `## <name>` heading, each with its one-based line number.
function* sectionLines(doc, name) {
  let line = doc.lines.indexOf(`## ${name}`) + 1;
  if (line === 0) return;
  for (const text of doc.lines.slice(line)) {
    if (/^## /.test(text)) return;
    line += 1;
    yield { text, line };
  }
}

function avoidEntries(text) {
  const at = text.indexOf('Avoid: ');
  if (at === -1) return [];
  let rest = text.slice(at + 'Avoid: '.length);
  const stop = rest.search(/\. (States|Code):/);
  if (stop !== -1) rest = rest.slice(0, stop);
  rest = rest.replace(/\.$/, '');
  return rest
    .split(/,(?![^(]*\))/)
    .map((entry) => entry.trim())
    .filter((entry) => entry !== '' && !entry.includes('('));
}

function definition(text, name) {
  const marker = `\`${name}\` - `;
  return text
    .slice(text.indexOf(marker) + marker.length)
    .split(/\. (?=(?:Avoid|States|Code): )/)
    .filter((part) => part !== '' && !part.startsWith('Avoid: ') && !part.startsWith('Code: '))
    .join('. ');
}

export function parseGlossary(doc) {
  if (!doc || doc.unreadable) return { termsLine: 1, terms: [], retired: [] };
  return {
    termsLine: Math.max(doc.lines.indexOf('## Terms') + 1, 1),
    terms: [...sectionLines(doc, 'Terms')]
      .filter(({ text }) => TERM.test(text))
      .map(({ text, line }) => {
        const name = FIRST_TICK.exec(text)[1];
        return { name, line, avoid: avoidEntries(text), definition: definition(text, name) };
      }),
    retired: [...sectionLines(doc, 'Retired')]
      .filter(({ text }) => RETIRED.test(text))
      .map(({ text, line }) => ({ old: FIRST_TICK.exec(text)[1], line, retiredBy: retiredBy(text) })),
  };
}
