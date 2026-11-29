import { readFileSync } from 'node:fs';
import { parseLine, splitLines } from './logs.mjs';
import { maskSecrets, SECRET_MARK } from './secrets.mjs';
import { transcriptLines } from './transcript.mjs';

const WINDOW_SECONDS = 60;
const DAY_SECONDS = 86400;
const TIME = /^(\d{2}):(\d{2}):(\d{2})$/;

// Parsed log records per meta object, so each log file is read once per lock.
const cache = new WeakMap();

function collapse(text) {
  return String(text).replace(/\s+/g, ' ').trim();
}

function secondsOfDay(h, m, s) {
  return h * 3600 + m * 60 + s;
}

// Seconds of day of an HH:mm:ss string, or null when malformed.
function parseTime(time) {
  const match = TIME.exec(String(time));
  if (!match) return null;
  return secondsOfDay(Number(match[1]), Number(match[2]), Number(match[3]));
}

// Local seconds of day of a record's timestamp, or null when it has none.
function recordSeconds(rec) {
  const t = typeof rec?.timestamp === 'string' ? Date.parse(rec.timestamp) : NaN;
  if (Number.isNaN(t)) return null;
  const d = new Date(t);
  return secondsOfDay(d.getHours(), d.getMinutes(), d.getSeconds());
}

// Distance between two seconds of day, across midnight.
function gap(a, b) {
  const d = Math.abs(a - b);
  return Math.min(d, DAY_SECONDS - d);
}

function recordsOf(meta) {
  if (cache.has(meta)) return cache.get(meta);
  const records = [];
  for (const file of Array.isArray(meta.logFiles) ? meta.logFiles : []) {
    let text;
    try {
      text = readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    const seen = new Set();
    for (const [index, line] of splitLines(text).entries()) {
      const rec = parseLine(line);
      const at = recordSeconds(rec);
      if (at === null) continue;
      const haystack = collapse(maskSecrets(transcriptLines(rec, meta.harness, seen).join(' ')).text);
      records.push({ at, haystack, file, line: index + 1 });
    }
  }
  cache.set(meta, records);
  return records;
}

// The first log record holding the quoted text in order within 60 seconds of `time`, as
// {file, line} with a 1-based line number, or null.
export function locateQuote(meta, time, text) {
  const at = parseTime(time);
  if (at === null) return null;
  const needle = collapse(String(text).replace(/\s*\.\.\.$/, ''));
  const parts = needle.split(SECRET_MARK).map(collapse).filter(Boolean);
  if (!parts.length) return null;
  const found = recordsOf(meta).find((r) => {
    if (gap(r.at, at) > WINDOW_SECONDS) return false;
    let from = 0;
    for (const part of parts) {
      const j = r.haystack.indexOf(part, from);
      if (j < 0) return false;
      from = j + part.length;
    }
    return true;
  });
  return found ? { file: found.file, line: found.line } : null;
}

// True when `locateQuote` finds the quote.
export function findQuote(meta, time, text) {
  return locateQuote(meta, time, text) !== null;
}
