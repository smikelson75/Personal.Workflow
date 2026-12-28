---
name: eslint-node-esm
description: "Run ESLint and Prettier checks and fixes for Node.js ESM (.mjs) repositories, and set up or repair the lint setup. Use when: linting or formatting .mjs files, applying automatic lint fixes, checking formatting before a commit, or setting up or repairing the ESLint and Prettier setup."
argument-hint: "Say 'setup' or 'repair', and any Prettier options; or 'check', 'fix', or 'format' to run that operation"
user-invocable: true
disable-model-invocation: false
---

# ESLint and Prettier Adapter for Node ESM

- **Lint stack:** node-esm

## Lint script

Run the lint script from the repository root:

```text
node <this skill folder>/scripts/lint-check.mjs check|fix|format [--at <ref>] -- [<path>...]
```

- `check` runs ESLint and Prettier in read-only mode and reports every error and unformatted file.
- `fix` runs ESLint with automatic fixes and then Prettier with write mode.
- `format` runs Prettier in write mode only.
- `check --at <ref>` reads the content that the given paths have at that Git reference, under the settings files on disk, and changes no file. `--at` is valid with `check` only. `fix --at` and `format --at` are usage errors.

Exit codes:

- `0`: clean, with no errors and no unformatted files.
- `1`: unusable run. The output names the `cause`.
- `2`: at least one error or unformatted file.

## Setup

Run the setup script from the Project Repo root:

```text
node <this skill folder>/scripts/lint-setup.mjs [--prettier <name>=<value>]...
```

The script picks setup or repair by itself from `lint.workflow.json`. The script does every file edit, npm command, and Git command, including the commit. The agent edits no file, runs no npm or Git command, and makes no commit. The texts that setup writes are in [references/BASELINE.md](references/BASELINE.md).

Pass each Prettier option that the Developer names as its own `--prettier <name>=<value>` argument.

Exit codes:

- `0`: show the whole output, including the old `lint.workflow.json` text.
- `1`: show the one output line unchanged, then stop.
- `2`: correct the arguments, then run the call again.
- `3`: show the output, then ask the Developer one question with exactly the choices that the output's last line names:
  - `replace it with the baseline`: run the same call again with `--replace <file>` added.
  - `keep it`: run the same call again with `--keep eslint.config.mjs` added.
  - `stop`

  On `stop`, or with no Developer to answer, print `<file> needs a decision - rerun /eslint-node-esm` and stop.

## Repair

Repair uses the same script, the same arguments, and the same exit codes as Setup. Run `node <this skill folder>/scripts/lint-setup.mjs` from the Project Repo root. The script picks repair by itself from `lint.workflow.json`.
