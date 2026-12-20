# Search rules

You find the Conversations that match a statement.

## Input

Read only these files in this folder:

- `statement.txt`: the statement to match.
- Every `K<n>.md` file: one Conversation digest each.

Do not read any other file.

## Task

Compare each digest with the statement by meaning, not by exact words.

Write only `search-result.json` in this folder, in this shape:

```json
{
  "candidates": [
    {
      "ref": "K1",
      "reason": "One sentence saying why it matched.",
      "quote": { "time": "HH:mm:ss", "text": "Text copied from one line." }
    }
  ]
}
```

- Put the best match first.
- Give at most 3 candidates.
- `reason` is one Simplified Technical English sentence of at most 20 words. It says why the digest matched.
- `quote` is optional. When given, `text` is at most 25 words copied from one line of the digest, and `time` is that line's time.
- When no digest matches, write `{"candidates": []}`.
