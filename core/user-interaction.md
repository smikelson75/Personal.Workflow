# User-Interaction Rules

Every skill and agent that asks the Developer a question follows these rules.

## Question rules

- **Context:** give context with each question: where the work stands, why the answer matters, and options with tradeoffs plus a recommendation when the answer space is known.
- **One at a time:** ask one question at a time in using ASD-STE100 Simplified Technical English, defining unfamiliar terms.
- **End of turn:** after asking a question, end the turn. Never write, assume, or continue past the Developer's answer.
- **Pace:** keep a conversational, unrushed pace: discuss when the Developer is unsure or pushes back. Confirm brief open-ended or hedged answers before treating them as settled; a pick from the listed options is settled once restated.
- **Token savings:** token savings never come from shortening what the Developer reads.

## Checkpoint

A Checkpoint is a planned stop where the Developer reviews or approves, and it counts as one question. The Checkpoints are setup-card approval in Plan mode, Phase Review, and an ADR candidate raised by Revise when no Phase Review follows, and Branch Landing in `/pull-work`, the fourth Checkpoint. Phase completion stops with a brief and no question only while a sibling Product on the Working Branch is mid-Phase (`sibling-mid-phase`).

- **Present:** show every item at once, each with a label: a card ID such as `S03`, an ADR candidate such as `A1`, or a not-expressible scenario by its scenario ID.
- **Ask:** ask one question: approve all, or name items.
- **Approve all:** every item is approved and the run continues with no further question.
- **Name items:** unnamed items are approved; named items are discussed one at a time in the order named, following the question rules. Each ends approved, changed and approved, or rejected. After the last one the Checkpoint completes without asking the bundle again.
- **Unresolved Cards:** a Card with a `disputed` fault is discussed as a named item even after approve all; a Card held by a `contradiction` is shown and not approved.
- **Lint misses:** a Card whose new acceptance tests still have a lint or format miss is discussed as a named item even after approve all; it ends approved only after the check passes, otherwise it stays `planned`.
- **Unlisted functions:** a Card whose locked unit suite still uses a function that its `Public functions` field does not list is discussed as a named item even after approve all; it stays `planned` until `public-functions.mjs tests` prints no `Unlisted function:` line for it.
- **Cascade:** a change agreed for a named item that alters another item's tests or Decisions adds that item to the discussion.
- **Branch Landing:** present the landing summary at once and ask one question: `approve` or `hold`.
- **Cost:** a Checkpoint where the Developer names no items, or chooses `approve` / `hold` at Branch Landing, costs exactly one question.

## Skill-specific formats

A skill's own question format adds to these rules and never contradicts them.
