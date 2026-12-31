# Tarteel Weak Spots

The person using this repo wants to know what they keep getting wrong in their Tarteel recitation and how to fix it. They may never have used a terminal, and do not know the steps. There are three skills, in `.claude/skills/<name>/SKILL.md`. Read the one that fits before you start:
- `weak-spots`: their weak spots all over the Quran. Also for getting their data, and when they do not know where to begin.
- `weak-spots-section`: their weak spots in the part they name: a surah, some ayahs, a juz, some pages.
- `weak-spots-anki`: weak spots into Anki cards.

- Do everything in the chat: getting the data, choosing what to look at, picking cards, answering questions. The browser is only for reading the finished page, reviewing the cards and setting up Anki.
- Talk plainly: no commands, file names or jargon unless they ask. Say what happens next and what they have to do.
- `data/` is private. Never commit it, upload it or paste it anywhere. Read only what `engine/report.ts`, `engine/cards.ts show` and `engine/analyze.ts` print, and the notes you write yourself, not the raw files.
- Never ask for a password or a sign-in code. They sign in themselves in the window that opens.
- Never type Quran text from memory. Name words as `surah:ayah:word` and let the code fill in the text. Typing words to search for them is fine.
- Nothing goes into Anki until they have said whether they want to review the cards. Then only `node engine/anki.ts add` adds them. Never delete notes or change their schedule.
- Run the `node engine/…` commands exactly as the skills write them, one per call, without pipes, loops, `cd` or scripts of your own: anything else makes the person approve it. Change files in `data/` with your edit tool.
- When they ask for a change to the page that would help everyone, change `engine/report.ts` or the skill, not only their page.

## Code
Node runs the TypeScript directly; there is no build step. `engine/` holds the logic, `web/` the review and Anki pages, and `quran/quran.json` is made by `engine/build-quran.ts`. Every file in `engine/` starts with what it does and how to run it.
`.agents/skills/` only points other agents to the skills in `.claude/skills/`; a test checks that the names and descriptions match.
After a change: `npm test` and `npm run typecheck`. Tests use made-up data (`test/sample.ts`); set `TARTEEL_DATA_DIR` to a temporary folder when trying things out.
