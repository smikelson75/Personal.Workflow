# Workflow Agents

The `core/agents/` folder defines the custom subagents used by `work-planner` and `pull-work`. Subagents are introduced only where isolation or a cheaper model saves more tokens than doing the work inline in the main session.

## Agent Roster

| Agent | File | Role | Model Tier | Effort | User-Invocable |
| --- | --- | --- | --- | --- | --- |
| `repo-scout` | [repo-scout.agent.md](./repo-scout.agent.md) | Read-only repository survey returning a cited fact sheet (< 60 lines) so raw file reading stays out of the main context. | Cheap | `low` | No |
| `junior-engineer` | [junior-engineer.agent.md](./junior-engineer.agent.md) | Implements one `junior`-tier Card until its locked acceptance tests pass. Reads only the Card, makes no design decisions, and never asks the user. | Cheap (or local) | `medium` | Yes (typically dispatched by `pull-work`) |
| `senior-engineer` | [senior-engineer.agent.md](./senior-engineer.agent.md) | Implements one `senior`-tier, setup, or escalated Card inside its `Files`, choosing only what the Card's `Decisions` leave unpinned. Never asks the user. | Mid | `medium` | Yes (typically dispatched by `pull-work` or `work-planner`) |
| `test-author` | [test-author.agent.md](./test-author.agent.md) | Writes failing black-box acceptance tests for a Card and locked unit tests for its `(unit)` scenarios, or edits tests for `test-fix` Cards, including fixture or harness-environment repairs, added regression cases, changed calls of a public function, and slow-test cases moved to locked unit suites. | Mid | `medium` | No |
| `test-reviewer` | [test-reviewer.agent.md](./test-reviewer.agent.md) | Read-only reviewer that approves or rejects fixture repairs, added regression cases, changed calls, and moved cases in locked tests so the author never approves its own edit. | Mid | `medium` | No |
| `planner` | [planner.agent.md](./planner.agent.md) | Optional stand-in for `work-planner`'s Plan mode on the strongest model for large or architecture-heavy first plans. | Strongest | `high` | Yes |
| `code-review` | [code-review.agent.md](./code-review.agent.md) | Read-only review of one Phase's code through three Review Lenses; returns only findings with a failing input or proof. | Mid | `medium` | No |
| `skill-reviewer` | [skill-reviewer.agent.md](./skill-reviewer.agent.md) | Deep Review for `/skill-review`: reads one Conversation's input folder in full and writes the blind `report.json`; writes nothing else. | Strongest | `high` | No |
| `mutation-reviewer` | [mutation-reviewer.agent.md](./mutation-reviewer.agent.md) | Read-only judge of one mutation fix round's unit-suite diff and equivalence claims, before the rerun of the gate script. | Mid | `medium` | No |
| `card-reviewer` | [card-reviewer.agent.md](./card-reviewer.agent.md) | Read-only check that every Card agrees with the Behavior Spec and the files it edits, run before acceptance cases are written. | Mid | `medium` | No |
| `phase-lead` | [phase-lead.agent.md](./phase-lead.agent.md) | Read-only merge of one Review round's lens outputs: verifies each finding with the proof ladder, sweeps sibling copies, and returns fix Cards or one stop trigger. It reports a sibling copy that the active `Product` does not own as a follow-up. On a `senior-engineer` stop, returns one outcome: retry, fixture repair, or stop. On rejected mutation claims, returns one result per claim: fixed, needs-test, dropped, or open. | Strongest | `high` | No |

`pull-work` invokes `code-review` three times in one parallel batch, one per `Review Lens`, on every code Phase. The order is `Review`, one mutation round, one full suite, traceability, and the locked-test check. The `small` lane runs `Review` and the full suite. A suite break is a `Late Fix`. A Card's `Review` line changes nothing. Copilot CLI uses its built-in `code-review` in preference to this file, and Claude Code runs this file.

## Pinned Model Lists

Each agent file lists models in priority order in its YAML frontmatter; the host selects the first available model.

| Agent | Anthropic | OpenAI | Google | Reasoning Effort |
| --- | --- | --- | --- | --- |
| `repo-scout` | `Claude Haiku 5.5` | `GPT-6 Luna` | `Gemini 3.8 Flash` | `low` |
| `junior-engineer` | `Claude Haiku 5.5` | `GPT-6 Luna` | `Gemini 3.8 Flash` | `medium` |
| `senior-engineer` | `Claude Sonnet 5.5` | `GPT-6.1 Terra` | `Gemini 4 Neon` | `medium` |
| `test-author` | `Claude Sonnet 5.5` | `GPT-6.1 Terra` | `Gemini 4 Neon` | `medium` |
| `test-reviewer` | `Claude Sonnet 5.5` | `GPT-6.1 Terra` | `Gemini 4 Neon` | `medium` |
| `planner` | `Claude Opus 5.5` | `GPT-6.1 Sol` | `Gemini 4 Neon` | `high` |
| `skill-reviewer` | `Claude Opus 5.5` | `GPT-6.1 Sol` | `Gemini 4 Neon` | `high` |
| `mutation-reviewer` | `Claude Sonnet 5.5` | `GPT-6.1 Terra` | `Gemini 4 Neon` | `medium` |
| `card-reviewer` | `Claude Sonnet 5.5` | `GPT-6.1 Terra` | `Gemini 4 Neon` | `medium` |
| `phase-lead` | `Claude Opus 5.5` | `GPT-6.1 Sol` | `Gemini 4 Neon` | `high` |

## Customizing Models

- To change an agent's model preference, edit the `model:` list in its `.agent.md` frontmatter.
- Model names are host-specific. Use your editor's hover or completions in the agent file to verify availability.
- To run `junior` Cards on a local model, place your local model ID first in [junior-engineer.agent.md](./junior-engineer.agent.md).
- If `junior-engineer` repeatedly stops on the same type of Card, tighten the Card's `Decisions` and `Patterns` rather than upgrading `junior-engineer`'s model.

<!-- tracked-doc: workflow-core, skill-review -->
