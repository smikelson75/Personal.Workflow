# Node.js ES module lint baseline

`scripts/lint-setup.mjs` reads the block below each file heading and writes it to that file at the repository root. An existing `.prettierrc.json` or `.editorconfig` is kept. An existing `.prettierignore` or `.gitattributes` gets only the baseline lines that it lacks. An existing `eslint.config.mjs` that differs in more than format needs the Developer's decision. In repair, an `eslint.config.mjs` or `.prettierrc.json` that cannot be loaded is replaced only with `--replace`.

## `eslint.config.mjs`

```js
import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import prettier from "eslint-config-prettier/flat";
import sonarjs from "eslint-plugin-sonarjs";
import globals from "globals";

export default defineConfig([
  globalIgnores([
    "dist/",
    "coverage/",
    "reports/",
    ".stryker-tmp/",
    ".github/skills/",
    ".agents/",
    ".worktrees/",
    ".claude/",
  ]),
  {
    files: ["**/*.{js,mjs,cjs}"],
    extends: [js.configs.recommended],
    plugins: { sonarjs },
    languageOptions: { globals: globals.node },
    linterOptions: { reportUnusedDisableDirectives: "error" },
    rules: {
      eqeqeq: ["error", "smart"],
      "no-var": "error",
      "prefer-const": "error",
      "object-shorthand": "error",
      "no-shadow": "error",
      "no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" },
      ],
      "max-depth": ["error", 4],
      "max-params": ["error", 4],
      "sonarjs/cognitive-complexity": ["error", 15],
      "sonarjs/no-identical-functions": "error",
      "sonarjs/no-duplicated-branches": "error",
      "sonarjs/no-all-duplicated-branches": "error",
      "sonarjs/no-collapsible-if": "error",
      "sonarjs/no-nested-conditional": "error",
      "sonarjs/no-redundant-boolean": "error",
    },
  },
  {
    files: ["**/tests/**/*.{js,mjs,cjs}", "**/*.test.{js,mjs,cjs}"],
    rules: {
      "max-depth": "off",
      "max-params": "off",
      "sonarjs/cognitive-complexity": "off",
      "sonarjs/no-identical-functions": "off",
    },
  },
  prettier,
]);
```

## `.prettierrc.json`

```json
{}
```

## `.prettierignore`

```text
dist/
coverage/
reports/
.stryker-tmp/
.github/skills/
.agents/
.worktrees/
.claude/
package-lock.json
```

## `.editorconfig`

```ini
root = true

[*]
charset = utf-8
end_of_line = lf
insert_final_newline = true
trim_trailing_whitespace = true
indent_style = space
indent_size = 2

[*.md]
trim_trailing_whitespace = false
```

## `.gitattributes`

```text
* text=auto eol=lf
```
