// Pure reading of the local record of a Phase's end steps; reads no argv, env, file, or network.

const VERSION = 2;

export const emptyRecord = () => ({ version: VERSION, mutation: null, suite: null, late: null });

// The record with these suite results. A full run keeps the `late` entry and drops only its rerun.
export const withSuite = (record, suite) => ({
  ...record,
  suite,
  late: record.late ? { ...record.late, rerun: null } : record.late,
});

// True when suite results hold an open break: a named one, or a failed run that named no failing test.
export const openBreak = (suite) => suite.breaks.length > 0 || suite.unnamed === true;

// The record of the text. Text that does not parse, or has another version, is the empty record.
export function parseRecord(text) {
  try {
    const record = JSON.parse(text);
    return record?.version === VERSION ? record : emptyRecord();
  } catch {
    return emptyRecord();
  }
}
