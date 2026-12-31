---
name: cards
description: Makes a few Anki cards from someone's Tarteel mistakes. Asks whether they want to review the cards in the browser (Keep, Fix, Drop or Comment) before they go into Anki. Use for /cards, and whenever they want Anki cards from their mistakes, want to review or change the cards, or need the file for Anki.
---

# Anki cards from their mistakes

The cards are a small extra: 3 to 5 weak spots at a time. Before the cards go into the file for Anki, always ask whether they want to review them first. Never decide that for them. Keep messages short.

If there is no data yet, follow sections 1 to 3 of `.claude/skills/start/SKILL.md` first. The app must be open: run `node engine/server.ts` in the background if http://localhost:4330/ does not answer.

1. They pick 3 to 5 spots under "Cards" in the app. Run `node engine/wait.ts picked` in the background. `node engine/analyze.ts 5` prints the top spots with their evidence.
2. Picking makes the drafts. `node engine/cards.ts show` prints each with its evidence. Edit `data/cards.json`, only the cards without a Keep:
   - **cue** and **recite**: `[first, last]` words. The cue is about a line and ends right before the first recited word. Neither may start or stop in the middle of a phrase. Recite through the weak words and, when the ayah's end is near, a few words into the next. 5 mushaf lines at most.
   - **weak**: 2 to 4 words that carry the mistake.
   - **rules**: 1 to 3 short lines in the card's `lang`, written like the hints in section 5 of the start skill. Counting sessions is only a placeholder. If the spot is on the page, use the same hint.
   - **similar**: only ayahs their own words lead to, with a few words around the difference. If nothing explains the mistake, leave it empty.
3. Run `node engine/cards.ts check` and fix what it reports. Then ask: "Your cards are ready. Do you want to review them before they go into Anki?" Offer two answers: review them first (recommended, about a minute), or add them all as they are. Wait for the answer.
   - **Review:** `node engine/cards.ts ready` shows the cards on the review page. Tell them, run `node engine/wait.ts reviewed` in the background, and go on with step 4.
   - **Add them all:** `node engine/cards.ts keep` keeps every card they have not decided on. Go to step 5.
4. After a review, `node engine/cards.ts show` lists cards with a Fix or Comment. Change the card as asked, or answer in `reply` (one or two sentences, in their language). When you changed a card, say in `reply` what changed. A comment with no change needs a `reply`, and they then press Keep or Drop. Leave dropped cards alone. Run `ready` and wait again, until every card is kept or dropped.
5. Point them to the last step in the app: download the file and open it in Anki.

If a `wait` ends with "Nothing yet", start it again only if they are still around.
