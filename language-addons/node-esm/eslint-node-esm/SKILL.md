---
name: eslint-node-esm
description: "Run ESLint and Prettier checks and fixes for Node.js ESM (.mjs) repositories. Use when: linting or formatting .mjs files, applying automatic lint fixes, or checking formatting before a commit."
argument-hint: "Say 'check', 'fix', or 'format' to run that operation"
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

This version has no guided setup yet. The Project Repo needs:

- The six packages above in `devDependencies`: `eslint`, `@eslint/js`, `eslint-plugin-sonarjs`, `globals`, `prettier`, and `eslint-config-prettier`.
- A root `eslint.config.mjs` and `.prettierrc.json`.
- `lint.workflow.json` with `{"addon": "eslint-node-esm"}`.
