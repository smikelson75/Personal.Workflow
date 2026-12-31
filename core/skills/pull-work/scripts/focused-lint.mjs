#!/usr/bin/env node
// Command line of the focused lint check. Exit 0: pass; 1: misses; 2: usage error on stderr; 3: stop on stdout.
// Usage: node focused-lint.mjs ready work-planner|pull-work <slug>   (run from the repository root)
//        node focused-lint.mjs check|fix <slug> <PNN> <SNN> [--engineer senior]
//        node focused-lint.mjs format <slug> <PNN> <SNN>
//        node focused-lint.mjs settings work-planner|pull-work <slug> <path>...
//        node focused-lint.mjs old work-planner|pull-work <slug> <path>...
//        node focused-lint.mjs tests check|fix <slug> <PNN> <SNN>
//        node focused-lint.mjs remind
//        node focused-lint.mjs record <slug> <PNN> <SNN> [--stop]
import { lintCommand } from './lint-command-core.mjs';
import { lintPort } from './lint-port.mjs';

const { code, stdout, stderr } = lintCommand(process.argv.slice(2), lintPort(process.cwd()));
process.stdout.write(stdout);
process.stderr.write(stderr);
process.exitCode = code;
