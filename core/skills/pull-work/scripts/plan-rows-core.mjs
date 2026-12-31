// Pure reading of the Phase table and the slice table of a plan text; reads no argv, env, file, or network.

// Map of Phase ID -> status from the `## Phases` table of a plan text.
export function phaseRows(text) {
  const rows = new Map();
  let inPhases = false;
  for (const line of text.split(/\r?\n/)) {
    if (/^## /.test(line)) inPhases = /^## Phases\b/.test(line);
    else if (inPhases && line.startsWith('|')) {
      const cells = line
        .split('|')
        .slice(1, -1)
        .map((cell) => cell.trim());
      if (cells.length >= 3 && /^P\d+$/.test(cells[0])) rows.set(cells[0], cells[2]);
    }
  }
  return rows;
}

const ROW = /^\|\s*(S\d+)\s*\|.*\|\s*([^|]*?)\s*\|\s*$/;

// Map of Card ID to status from the `## <PNN> slices` table of a plan text; empty without the table.
export function sliceRows(planText, phase) {
  const rows = new Map();
  let inTable = false;
  for (const line of planText.split(/\r?\n/)) {
    if (line.startsWith('## ')) inTable = line.trim() === `## ${phase} slices`;
    const row = inTable ? ROW.exec(line) : null;
    if (row !== null) rows.set(row[1], row[2]);
  }
  return rows;
}

// The IDs of the completed Cards. A completed Phase has no slice table, so each of its Cards is completed.
export function completedIds({ rows, phaseCompleted, cards }) {
  if (rows.size === 0) return phaseCompleted ? cards.map((card) => card.id) : [];
  return [...rows].filter(([, status]) => status === 'completed').map(([id]) => id);
}
