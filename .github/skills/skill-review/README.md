# Skill Review

`/skill-review [<skill>]` reviews one Conversation of one skill in the Home layout and records what to fix in the workflow. See [SKILL.md](./SKILL.md) for the workflow steps.

## What a Run Does

1. **Pick:** `pool` and `pick` list the skill's unreviewed Conversations with zero model tokens, and the Developer picks one.
2. **Deep Review:** `review-input` renders the whole Conversation, and a fresh `skill-reviewer` agent reads it blind. `lock` fixes its report.
3. **Recheck:** `recheck` and `recheck-lock` ask the same reviewer about the skill's changed and watching Causes.
4. **Observation Review:** `observation-review` drafts the Executive Summary and the record changes, checks privacy, secrets, and sentence limits, and the Developer settles each finding.
5. **Approve:** `approve` writes the Executive Summary, `review-record.json`, and `ledger.md` to the Home Repo and commits only those files.

A run that stops before `approve all` writes nothing.

## Recommended Models

| Provider  | Model               | Default effort | Raise to `high` when                              |
| --------- | ------------------- | -------------- | ------------------------------------------------- |
| Anthropic | `claude-sonnet-5.5` | `medium`       | Many Causes to match, or a long Observation Review |
| OpenAI    | `gpt-6.1-terra`     | `medium`       | Many Causes to match, or a long Observation Review |
| Google    | `gemini-4-neon`     | `medium`       | Many Causes to match, or a long Observation Review |

The `skill-reviewer` agent names its own, stronger models.
