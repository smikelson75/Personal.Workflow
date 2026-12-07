# Incubation - Workflow Core Source and Deployment

Status: incubating
Started: 2026-12-06
Updated: 2026-12-06

## Spark

Move the maintainable Workflow Core (skills, agents, hooks, and related files) out of
`.github/` in Personal.Workflow. The Developer dogfoods deployed changes from the Home
Repo and does not want the source checkout to load a second copy into Harness context.
Keep the source independent of any one Harness, including as Antigravity comes into use.

## Current Mental Model

Personal.Workflow owns the source and both deployment programs. The Developer chooses
and manages the runtime location: the Home Repo or a copy in a Project Repo. The Update
Script and copy CLI carry out that choice; they do not choose a layout, reconcile both
locations, or need to be copied into their destinations. For this Developer, the Home
Repo is the runtime for dogfooding even while working in Personal.Workflow.

```text
Personal.Workflow
  Workflow Core source
    |-- Update Script --> Home Repo -----> Harness (dogfooding)
    +-- copy CLI -------> Project Repo --> Harness (copy layout)
```

One Home Repo can serve multiple Harnesses without requiring all of them to discover
the same physical paths. The source checkout is not a Harness discovery location for
the deployable Workflow Core under this model.

## What Fits vs. What Clashes

| Dimension | Initial idea | Current framing |
| --- | --- | --- |
| Source versus runtime | Move skills, agents, hooks, and related files out of `.github/`. | Separate deployable source from Harness discovery; do not assume all `.github/` files belong in the Core. |
| Runtime choice | Use Home for dogfooding and across Harnesses. | Home is this Developer's choice, not a requirement for Developers who use the copy layout. |
| Deployment versus launch | Two programs deploy the same Core. | Both deployment programs stay in Personal.Workflow. The Home Launch Script serves a different purpose: it runs a Harness against the deployed workflow. |

## Tensions & Tradeoffs

- The Glossary (`.workflow/language.md`) currently identifies `.github/` as the
  Workflow Core. `scripts/update-home.mjs` reads source assets there and already maps
  them to multiple Home Repo destinations. This is representative evidence, not a
  complete inventory of files or references affected by the move.
- **Simplest 80/20 baseline:** Separate deployable sources from runtime discovery
  while keeping both existing deployment choices. No auto-selection, reconciliation,
  or self-updating Home Repo is needed to address the duplicate-context concern.
- **Assumptions to verify:** Confirm which copy each Harness actually loads when
  launched against Personal.Workflow. Antigravity's discovery and support for
  skills, agents, and hooks have not been verified.

## Sources

- none

## Open Threads

- Which files are deployable Workflow Core, and which belong to Personal.Workflow
  itself because they configure or run only this repository?
- What can Home supply to Antigravity using its supported discovery mechanisms?

## Pick Up Here

Walk through one representative skill, agent, and hook from source to discovery in
the Home dogfooding setup. Identify which copy each current Harness loads when the
Project Repo is Personal.Workflow before drawing the boundary for what moves.
