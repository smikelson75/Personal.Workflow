import { existsSync, readFileSync } from 'node:fs';
import { recordPath } from './record.mjs';

function unreadable(file) {
  const err = new Error(`records-unreadable: ${file}`);
  err.category = 'records-unreadable';
  err.detail = file;
  return err;
}

function emptyRecord() {
  return { format: 2, deep: {}, handoffs: [], observations: [], causes: [], installs: [], nextObservation: 1, nextCause: 1 };
}

// Reads the Review Record as format 2. A format 1 file is upgraded in memory only; this never writes.
// Throws {category: 'records-unreadable', detail: <absolute path>} for anything it cannot read.
export function readReviewRecord(homePath) {
  const file = recordPath(homePath);
  if (!existsSync(file)) return emptyRecord();
  let data;
  try {
    data = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    throw unreadable(file);
  }
  if (data === null || typeof data !== 'object' || Array.isArray(data)) throw unreadable(file);
  if (data.format === 2) return data;
  if (data.format === 1) {
    return {
      format: 2,
      deep: {},
      handoffs: data.handoffs ?? [],
      observations: [],
      causes: [],
      installs: data.installs ?? [],
      nextObservation: data.nextObservation ?? 1,
      nextCause: 1,
      legacy: { observations: data.observations ?? [], conversations: data.conversations ?? {} },
    };
  }
  throw unreadable(file);
}
