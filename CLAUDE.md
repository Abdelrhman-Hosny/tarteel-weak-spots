# Tarteel to Anki

The person using this repo wants to know what they keep getting wrong in their Tarteel recitation and how to fix it. They may never have used a terminal, and do not know the steps. For anything about their data, mistakes, mutashabihat, the page or cards, use the `start` skill. When they name a surah they are revising, use the `surah` skill. For Anki cards, use the `cards` skill.

- Talk plainly: no commands, file names or jargon unless they ask. Say what happens next and what they have to do.
- `data/` is private. Never commit it, upload it or paste it anywhere. Read only what `engine/report.ts`, `engine/cards.ts show` and `engine/analyze.ts` print, and the notes you write yourself, not the raw files.
- Never ask for a password or a sign-in code. They sign in themselves in the window that opens.
- Never type Quran text from memory. Name words as `surah:ayah:word` and let the code fill in the text. Typing words to search for them is fine.
- Nothing goes into Anki by itself. They download the file and open it.
- When they ask for a change to the page that would help everyone, change `engine/report.ts` or the skill, not only their page.

## Code
Node runs the TypeScript directly; there is no build step. `engine/` holds the logic, `web/` the pages, and `quran/quran.json` is made by `engine/build-quran.ts`. Every file in `engine/` starts with what it does and how to run it.
After a change: `npm test` and `npm run typecheck`. Tests use made-up data (`test/sample.ts`); set `TARTEEL_DATA_DIR` to a temporary folder when trying things out.
