# Incubation - Home Repo Bootstrap & PowerShell `pwf` Profile Setup

Status: incubating
Started: 2026-12-04
Updated: 2026-12-04

## Spark
- Explore expanding `scripts/update-home.mjs` so it can bootstrap a `Home Repo` from scratch (and handle every partially initialized state in between) rather than failing until the Developer manually creates the folder, runs `git init`, and commits starter files.
- Explore giving the Developer an easy way to register a `pwf` command in PowerShell `$PROFILE` for both Windows PowerShell 5.1 and PowerShell 6+/7+ (`pwsh`).

## Current Mental Model
- Right now, `scripts/update-home.mjs` is strictly an **Update Script** (observed in `scripts/update-home.mjs` and `.workflow/language.md`): it refuses to run unless `<home>` already exists and is a standalone git repo, and it leaves `AGENTS.md` and `CLAUDE.md` completely to manual setup (`README.md`).
- Expanding it to cover "missing -> partially set up -> ready" turns a single-purpose copy/sync step into a **state-aware bootstrap + update** flow, while adding `pwf` profile integration crosses a second boundary: from inside the `Home Repo` into the user's machine-wide PowerShell environment.
- Current leaning: keep the two concerns conceptually separate (even if triggered from the same script) and keep destructive or machine-wide side effects opt-in so typo-protection and existing safety guarantees aren't silently eroded.

```text
<home> target state spectrum                  Shell integration boundary
----------------------------                  --------------------------
[1] Path missing          ─┐
[2] Dir exists, not git    ├─► Bootstrap?     ┌─► Windows PowerShell 5.1
[3] Git repo, no AGENTS/   │   (opt-in vs     │   (WindowsPowerShell\Profile.ps1)
    CLAUDE starter files  ─┘    automatic?)   │
[4] Valid Home Repo       ───► Update Core ───┼─► PowerShell 6+/7+ (pwsh)
                               & Add-ons      │   (PowerShell\Profile.ps1)
[X] Source / Project Repo /                   │
    Tracked workflow files ──► Hard Reject    └─► Alternative: PATH shim /
                                                  print snippet only
```

## What Fits vs. What Clashes

| Dimension | Initial Idea / External Pattern | Our Context & Take |
| --- | --- | --- |
| **Missing / uninitialized `<home>`** | Auto-create folder, run `git init`, scaffold starter files (`AGENTS.md`, `CLAUDE.md`). | **Clashes with typo safety:** `update-home.mjs` currently rejects `home-not-found` and `home-not-git` (covered by `tests/home-repo-workflow/` safety tests). Silently creating a repo on a mistyped path or running `git init` in a non-empty parent folder (like `C:\Projects`) would be a footgun without an explicit opt-in or guard. |
| **Starter `AGENTS.md` & `CLAUDE.md`** | Scaffold missing `AGENTS.md` (Project Pointers placeholder) and `CLAUDE.md` (`@AGENTS.md`), and optionally commit them. | **Fits** the manual steps documented in `README.md`, **tension** on whether `update-home.mjs` should ever create git commits in the `Home Repo` (today `README.md` promises it "changes no committed file"). |
| **Managed block in `$PROFILE`** | Use marker comments (like `# personal-workflow:begin` / `# personal-workflow:end`) to idempotently insert/update a `pwf` function without clobbering user content. | **Fits naturally:** `update-home.mjs` already uses this exact managed-block pattern for `.git/info/exclude` (observed in `scripts/update-home.mjs:204-223`). |
| **Which `$PROFILE` file?** | `$PROFILE` defaults to `CurrentUserCurrentHost` (`Microsoft.PowerShell_profile.ps1`). | **Subtle clash with VS Code / other hosts:** Microsoft Learn `about_Profiles` notes that VS Code uses `Microsoft.VSCode_profile.ps1` and explicitly recommends `$PROFILE.CurrentUserAllHosts` (`Profile.ps1`) for items meant to work across all PowerShell hosts. |
| **Locating `$PROFILE` from Node.js** | Construct `$HOME\Documents\WindowsPowerShell\...` and `$HOME\Documents\PowerShell\...`. | **Clashes with OneDrive / Folder Redirection:** Microsoft Learn `about_Profiles` warns that Windows `Documents` can be redirected by OneDrive or Group Policy. Guessing `$HOME\Documents` can write to a file PowerShell never loads; asking the installed `powershell.exe` / `pwsh` shells directly avoids guessing. |
| **Execution Policy on Windows** | Writing a `.ps1` profile assumes PowerShell will execute it on startup. | **Hidden friction:** Microsoft Learn `about_Execution_Policies` notes that when all scopes are `Undefined`, Windows clients default to `Restricted`, which blocks running `$PROFILE` scripts altogether. Also, editing a signed profile under `AllSigned` breaks its signature. |
| **Command naming (`pwf` vs `wf`)** | Register `pwf` as the short command in `$PROFILE`. | **Minor drift to reconcile:** `README.md` currently documents an optional PowerShell function named `wf` (`function wf { & "<home>\launch.cmd" @args }`) and has no `pwf` reference yet. |
| **No-profile / no-PATH promise** | Automatically modifying shell profiles during setup. | **Clashes with current positioning** unless strictly opt-in: `README.md` currently highlights that the `Launch Script` needs "no profile change, administrator rights, or `PATH` change." |

## Tensions & Tradeoffs
- **Convenience vs. typo/blast-radius safety:** Making `update-home.mjs` automatically create missing directories or `git init` non-git directories removes first-time friction, but removes the safety net that catches a mistyped `<home>` path or an accidental run against a non-empty folder.
- **Touching committed files vs. "changes no committed file":** Creating starter `AGENTS.md` / `CLAUDE.md` is genuinely helpful on day one, yet leaves untracked files in the `Home Repo` unless committed—and auto-committing inside a user's repo has git-config (`user.name`/`user.email`), signing, and surprise-history tradeoffs.
- **`$PROFILE` injection vs. a `PATH` shim vs. print-only:**
  - Editing `$PROFILE.CurrentUserAllHosts` (for both PS 5.1 and `pwsh`) keeps the command as a PowerShell function (`pwf`), works in console + VS Code + Windows Terminal, and needs no `PATH` edits—but is still subject to PowerShell `ExecutionPolicy` and only works in PowerShell (not `cmd.exe` or Git Bash).
  - A small shim on user `PATH` (or copying/linking a `pwf.cmd`) works in every Windows shell and bypasses `ExecutionPolicy`, at the cost of touching user `PATH`.
  - Printing a copy-pasteable PowerShell one-liner avoids touching user profile files entirely, at the cost of one manual step.
- **Scope creep on `Update Script`:** `.workflow/language.md` defines `Update Script` narrowly ("copies Workflow Core and Language Add-ons into a Home Repo and prints the version"). Expanding it to bootstrap repos and edit shell profiles may warrant either an explicit opt-in mode or revisiting whether setup and update are one tool or two.
- **Simplest 80/20 baseline:** Keep default `update-home.mjs <home>` strict for routine updates (preserving all existing safety tests), add an explicit opt-in bootstrap behavior for missing/uninitialized `<home>` (only when `<home>` is missing or an empty directory, creating starter `AGENTS.md`/`CLAUDE.md` only when absent without auto-committing), and offer an opt-in PowerShell profile helper that queries installed `powershell.exe` / `pwsh` for `$PROFILE.CurrentUserAllHosts` and writes a marker-commented `pwf` block (with a clear warning if `ExecutionPolicy` is `Restricted` or `AllSigned`). The heavier zero-flag "do everything automatically" version saves one flag on day one, at the cost of weakening typo/folder guards and surprising users who want no machine-wide edits.
- **Assumptions to verify:**
  - Whether invoking `powershell.exe -NoProfile -Command "$PROFILE.CurrentUserAllHosts"` and `pwsh -NoProfile -Command "$PROFILE.CurrentUserAllHosts"` from Node.js on Windows reliably resolves OneDrive-redirected `Documents` paths and cleanly detects which PowerShell editions are installed.
  - Whether PowerShell 5.1 has any encoding edge cases (UTF-8 without BOM vs. ASCII) for the `pwf` block if `<home>` contains non-ASCII characters.
  - Whether existing acceptance tests in `tests/home-repo-workflow/` assert exact failure categories (`home-not-found`, `home-not-git`) for unflagged `update-home.mjs <home>` runs.

## Sources
- [about_Profiles (PowerShell 7.4) - Microsoft Learn](https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.core/about/about_profiles?view=powershell-7.4) — Documents all 4 profile scopes (`CurrentUserAllHosts` = `Documents\PowerShell\Profile.ps1` on Windows, `~/.config/powershell/profile.ps1` on Linux/macOS), VS Code host profile (`Microsoft.VSCode_profile.ps1`), recommendation to use `CurrentUserAllHosts` across hosts, and warning that OneDrive/Folder Redirection can move `Documents`.
- [about_Profiles (Windows PowerShell 5.1) - Microsoft Learn](https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.core/about/about_profiles?view=powershell-5.1) — Confirms Windows PowerShell 5.1 uses `Documents\WindowsPowerShell\Profile.ps1` (`CurrentUserAllHosts`) and `Documents\WindowsPowerShell\Microsoft.PowerShell_profile.ps1` (`CurrentUserCurrentHost`), and does not create profile files automatically.
- [about_Execution_Policies (PowerShell 7.4) - Microsoft Learn](https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.core/about/about_execution_policies?view=powershell-7.4) — Confirms that when all scopes are `Undefined`, Windows clients default to `Restricted` (which blocks profile scripts), `RemoteSigned` allows local unsigned profiles, and `AllSigned` requires signed scripts/profiles.

## Open Threads
- **Opt-in vs. interactive vs. automatic bootstrap:** Should creating a missing `Home Repo` (and running `git init`) require an explicit opt-in, prompt the user interactively, or happen automatically only when the target is missing/empty?
- **"Everything in between" states:** Which intermediate states should be handled automatically vs. rejected—e.g. non-empty non-git folder, git repo missing `AGENTS.md`/`CLAUDE.md`, git repo with `AGENTS.md` but no `CLAUDE.md`, or a repo with no commits yet? Should starter files be left unstaged for the Developer to review and commit, or committed?
- **`pwf` delivery mechanism & naming:** Is PowerShell `$PROFILE` (`CurrentUserAllHosts` for PS 5.1 + `pwsh`) the right mechanism, or is a `PATH` shim (or printing the snippet) better? Should `README.md`'s existing `wf` example be renamed to `pwf`?
- **Cross-platform scope:** Is shell profile setup strictly Windows PowerShell 5.1 + PowerShell 6+/7+ (`pwsh`), or should `pwsh` on macOS/Linux (`~/.config/powershell/profile.ps1`) also be in scope?
- **Removal / relocation:** If the Developer moves their `Home Repo` or wants to uninstall `pwf`, should the tool update the managed block in place on rerun and/or offer a way to remove it?

## Pick Up Here
- Decide the boundary for the two core tradeoffs: (1) how explicit the opt-in should be for bootstrapping a missing/partial `Home Repo` (and whether starter `AGENTS.md`/`CLAUDE.md` are ever auto-committed), and (2) whether `pwf` belongs in `$PROFILE.CurrentUserAllHosts` (for both PS 5.1 and `pwsh`) vs. a `PATH` shim—and whether `pwf` replaces `wf` in `README.md`.
