---
name: wrapped
description: Make a Claude Wrapped, a funny year-in-review page and share card built from the user's own Claude Code history on this machine. Use when the user types /wrapped or asks for their Claude wrapped, year in review, monthly recap, funniest or most used prompts.
argument-hint: "[year | month | all | 2026 | 2026-11]"
allowed-tools: Bash(node "${CLAUDE_SKILL_DIR}/scripts/wrapped.mjs" *)
---

# Claude Wrapped

A script reads `~/.claude` and writes one HTML file. It needs Node 18 or newer, has no dependencies and makes no network calls. Your job is the comedy: the script finds candidates, you choose and write the jokes, the user approves them.

`<period>` is what the user typed: `$ARGUMENTS`. Nothing typed means this calendar year.

## 1. Get candidates

```bash
node "${CLAUDE_SKILL_DIR}/scripts/wrapped.mjs" <period> --out ./claude-wrapped-out --funnies
```

Every run draws a different set. Each candidate has an `id`, a `kind`, real `lines` from the user's prompts, how many `prompts` it covers, and a stock `setup` and `punch`. Run it a second time if the first draw is thin.

## 2. Choose three to five

- Take the ones that would make this person laugh at themselves. The specific and strange beats the statistical.
- Use different kinds. Do not pick two that make the same point.
- Rewrite `setup` and `punch` for this person, in the language they type in. Setup eight words or fewer, punch six or fewer. An empty punch is fine when the line is already the joke. Do not explain it.
- Tease the situation, never the person. Nothing about ability, spelling as a failing, health, money, relationships, work trouble, or how late they were up being a worry. If a line looks like a bad day, leave it.
- If a candidate has a `check`, do what it says.
- The numbers in the stock text are counted. Keep them exact, and do not add claims the data does not hold.
- Skip anything that could name a client, a colleague or an unreleased project.

## 3. Ask before anything is made

Show the user your picks in chat: setup, the exact lines, punch. Ask which to keep. Swap any they refuse for another candidate.

## 4. Build it

Write the approved picks to `./claude-wrapped-out/picks.json`:

```json
[{ "id": "spiral-812", "setup": "One request, nine minutes", "punch": "Attempt 6." }]
```

```bash
node "${CLAUDE_SKILL_DIR}/scripts/wrapped.mjs" <period> --out ./claude-wrapped-out --picks ./claude-wrapped-out/picks.json --json
```

The lines are looked up from the history by `id`, so they cannot be misquoted. Reading transcripts can take a minute or more when there are gigabytes of them: give the command a long timeout. `--fast` skips them and drops the slide about Claude's output.

## 5. Hand it over

- Say where the page is and how to open it: `open` on macOS, `xdg-open` on Linux, `explorer.exe` on WSL and Windows.
- The share card shows the five most repeated prompts. Read them. If one looks private, say which and offer `--hide "<phrase>"`.
- Project names are hidden unless they ask: `--show-projects` puts them on the page. They are often client names, so say so if they turn it on and plan to share. The card never shows them.
- Mention two numbers that stand out. Only numbers the script printed.

## What the numbers mean

- Prompts, words, phrases, hours and days off come from `history.jsonl`, which Claude Code keeps until it is deleted.
- Tokens, tools, files, subagents and models come from session transcripts, which Claude Code deletes after 30 days unless `cleanupPeriodDays` is raised. `claude.since` is the first one found. Say so when you quote them.
- Only this machine is counted. Never describe a number as a rank against other people, or as cost.
- Do not send, post or upload the page, the card or the JSON unless the user asks.
