// Preload for the Q-speed test: `node --import <this file> <cli>`.
// At exit, writes the process's own CPU time (user plus system, in ms) to WFCHECK_CPU_FILE.
import { writeFileSync } from 'node:fs';

process.on('exit', () => {
  const u = process.cpuUsage();
  writeFileSync(process.env.WFCHECK_CPU_FILE, String((u.user + u.system) / 1000));
});
