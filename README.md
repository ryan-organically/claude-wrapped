# Claude Wrapped

Your year in Claude Code, and the funny parts of it.

![A sample share card made from invented data](assets/sample.png)

Type `/wrapped`. It goes through the prompts you typed, finds the moments that are funny in hindsight, and makes a page you can click through and a card you can post. The jokes come from your own history, and every run draws a different set:

- the same request, sent again and again as it gets more desperate
- "last one", and the forty that followed
- a 600 word prompt, and the one word you sent next
- something you typed once, at 3am, with no explanation
- the word you have been misspelling since March

Around them are your numbers: your days, your hours, your five most repeated prompts, your manners, your days off and your typing style.

The picture above is made from invented data.

## Install

```bash
git clone https://github.com/ryan-organically/claude-wrapped ~/.claude/skills/wrapped
```

Then, in Claude Code:

```
/wrapped
/wrapped month
/wrapped 2026-11
/wrapped all
```

Claude picks the funniest candidates, writes the captions, and shows you every line before it makes anything.

It also runs without Claude, with stock captions:

```bash
node ~/.claude/skills/wrapped/scripts/wrapped.mjs
```

Needs Node 18 or newer. There is nothing else to install.

## What it reads, and where that goes

- **It reads** `~/.claude/history.jsonl` (the prompts you typed) and the session transcripts in `~/.claude/projects` (for counts of tokens, files, tool calls, subagents and models). Nothing else.
- **It writes** a page, a JSON file and a list of jokes already used, into `./claude-wrapped-out`.
- **The script makes no network calls**, and the page it writes blocks them too. Nothing is uploaded, and there is no analytics.
- **When you use `/wrapped`, Claude reads the candidate lines** in order to choose between them, the same way it reads anything else in your Claude Code session. Run the script yourself and nobody reads them but you.
- **What the page contains:** for each prompt, numbers only (day, hour, word count, project). The exceptions, shown as text, are your five most repeated short prompts, the funny lines you approved, and, only if you ask with `--show-projects`, your top five project names. The JSON file holds the same.
- **The share card** shows the five phrases and totals. It never shows project names or the funny lines.

Your top five phrases and the jokes go through the same filter. A line is left out when it contains an address, a link, a path, a long number, something shaped like a key, one of your project names, a slur, or words about illness, death, divorce and the like. Names are only guessed at: a line is left out when a word in the middle of a sentence has a capital letter, or when somebody seems to follow "call", "ask", "email" and the like. Swearing is blacked out. No filter is perfect, so read your picks before you post them.

## Options

| Option | What it does |
|---|---|
| `--out <dir>` | Where to write. Default `./claude-wrapped-out` |
| `--funnies` | Print a fresh set of candidates as JSON and stop |
| `--picks <file>` | Use these candidates, with your own setup and punch lines |
| `--no-funnies` | Numbers only |
| `--hide "<phrase>"` | Leave a phrase out of the top five. Repeatable |
| `--show-projects` | Show project names. Without it they are Project 1, Project 2 and so on |
| `--fast` | Skip transcripts |
| `--json` | Print the numbers too |

## Why it covers the whole year

Claude Code deletes session transcripts after 30 days by default. It keeps `history.jsonl` until you delete it ([docs](https://code.claude.com/docs/en/claude-directory)), and most of this is built on that file. The slide about Claude's side does need transcripts, and says which date it starts from. To keep more of them, raise `cleanupPeriodDays` in `~/.claude/settings.json`.

## How things are counted

- **Prompts**: what you typed. Slash commands and `!` shell lines are left out.
- **Words**: pasted blocks and images are left out when Claude Code recorded them as attachments.
- **Most played**: the whole prompt has to match, ignoring case and punctuation.
- **Days off**: days with no prompt, counted from the first day you typed in the period.
- **Manners**: English, and the common words in about a dozen other languages.
- **Typing style**: three rules. Polite if you said please and thanks at least as often as you swore, blunt if not, plain if you rarely did either. Then your busiest time of day. Then under 12 words in your middle prompt is a Switchboard (many projects) or a Telegraph (one project takes 40% or more); 12 and up is a Correspondent or a Novelist. It is for fun.

## Adding a joke

Each pattern is one function in `scripts/funnies.mjs`. It gets the prompts and returns candidates. `node test/run.mjs -v` tries them all on nine invented people.

## Credits

Made by [Organically](https://organicallyseo.com). Set in [Schibsted Grotesk](https://github.com/schibsted/schibsted-grotesk), under the SIL Open Font License (`assets/OFL.txt`).

The code is MIT licensed. The building drawing (`assets/mark.png`) is Organically's logo: it is included so the page works, and is not covered by the MIT licence. Not affiliated with Anthropic or Spotify.
