// The test reporter of the Node runner steps of `gate-suites.mjs`: Node's TAP, with the `location:` line that it gives
// a failing test also in the YAML block of each passing test, and with a `started:` line that names the file the runner
// started, so that the trace and the search for a failing test know which file ran a result.
import { resolve } from 'node:path';
import { tap } from 'node:test/reporters';
import { inspect } from 'node:util';

const RESULT_EVENTS = new Set(['test:pass', 'test:fail']);
const FILE_EVENTS = new Set(['test:start', ...RESULT_EVENTS]);

// The YAML block `chunk` with the line `<key>: '<value>'` as its last line, escaped as Node does it. Any other chunk
// stays as it is.
function withLine(chunk, key, value) {
  if (!/^ *---\n/.test(chunk)) return chunk;
  const quoted = inspect(value, { colors: false, breakLength: Infinity });
  return chunk.replace(/( *)\.\.\.\n$/, (end, indent) => `${indent}${key}: ${quoted}\n${end}`);
}

// The chunk of `event` with the lines its test lacks: `location:` of a passing test with a file, and `started:` of a
// passing or failing test of a file the runner named.
function withFiles(chunk, { event, started }) {
  if (!RESULT_EVENTS.has(event?.type)) return chunk;
  const { file, line, column } = event.data;
  const located = event.type === 'test:pass' && file ? withLine(chunk, 'location', `${file}:${line}:${column}`) : chunk;
  return started ? withLine(located, 'started', started) : located;
}

// True for an event of the test that stands for a whole file, which Node names after the file.
function isFileTest({ type, data }) {
  if (!FILE_EVENTS.has(type) || data.nesting !== 0 || data.line !== 1 || data.column !== 1) return false;
  return Boolean(data.file) && resolve(data.name) === data.file;
}

// The events of `source` in their order, each as `{ event, started }`. An event is held until the summary of the file
// the runner started names that file. A file that sends no summary ends at its own test, so that its results are not
// taken for those of the next file.
async function* byStartedFile(source) {
  let held = [];
  function* release(started) {
    const events = held;
    held = [];
    for (const event of events) yield { event, started };
  }
  try {
    for await (const event of source) {
      if (event.type === 'test:summary') {
        held.push(event);
        yield* release(event.data.file);
      } else if (isFileTest(event)) {
        yield* release();
        yield { event };
      } else {
        held.push(event);
      }
    }
  } catch (error) {
    yield* release();
    throw error;
  }
  yield* release();
}

export default async function* gateReporter(source) {
  // The event that the chunk in hand comes from: `tap` yields its chunks before it takes the next event.
  let current = {};
  async function* watched() {
    for await (const next of byStartedFile(source)) {
      current = next;
      yield next.event;
    }
  }
  for await (const chunk of tap(watched())) {
    yield withFiles(chunk, current);
  }
}
