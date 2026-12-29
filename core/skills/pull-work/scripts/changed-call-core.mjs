// Pure rules of a `Scope: call` test-fix Card: its `Changed calls` entries, and whether a changed file may hold one.
const FIELD = /^- \*\*Changed calls:\*\*\s*$/;
const ENTRY = '  - ';
const SHAPE_NAME = /^([A-Za-z_$][\w$]*)\(/;

// The `  - ` lines directly below the field line, without the `  - ` and without backticks around the whole entry.
function entries(sectionText) {
  const lines = sectionText.split(/\r?\n/);
  const start = lines.findIndex((line) => FIELD.test(line));
  if (start === -1) return [];
  const below = lines.slice(start + 1);
  const end = below.findIndex((line) => !line.startsWith(ENTRY));
  return below.slice(0, end === -1 ? below.length : end).map((line) =>
    line
      .slice(ENTRY.length)
      .trim()
      .replace(/^`(.*)`$/, '$1'),
  );
}

// { path, from, to, fromName, toName } of one `<path>: <shape> -> <shape>` entry, or null when it does not fit.
function readCall(entry) {
  const colon = entry.indexOf(': ');
  const shapes = entry.slice(colon + 2).split(' -> ');
  if (colon < 1 || shapes.length !== 2) return null;
  const [fromName, toName] = shapes.map((shape) => SHAPE_NAME.exec(shape)?.[1]);
  if (fromName === undefined || toName === undefined) return null;
  const [from, to] = shapes;
  return { path: entry.slice(0, colon), from, to, fromName, toName };
}

// The usable entries of the Card section in file order, and the text of each line that does not fit.
export function readChangedCalls(sectionText) {
  const calls = [];
  const bad = [];
  for (const entry of entries(sectionText)) {
    const call = readCall(entry);
    if (call === null) bad.push(entry);
    else calls.push(call);
  }
  return { calls, bad };
}

// True when one of the texts holds an old or new name of `calls` as a whole word.
export function holdsChangedName(texts, calls) {
  const names = calls.flatMap(({ fromName, toName }) => [fromName, toName]);
  const words = names.map((name) => new RegExp(`(?<![\\w$])${name.replaceAll('$', '\\$')}(?![\\w$])`));
  return words.some((word) => texts.some((text) => word.test(text)));
}
