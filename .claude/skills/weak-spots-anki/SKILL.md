---
name: weak-spots-anki
description: Turns someone's weak spots from Tarteel into a few Anki cards and adds them to Anki through the Anki MCP server. Asks first whether they want to review the cards in the browser (Keep, Fix, Drop or Comment). Use for /weak-spots-anki, and whenever they want Anki cards from their mistakes, or want to review, change or add the cards.
---

# Weak spots into Anki cards

The cards are a small extra: 3 to 5 weak spots at a time. Before anything goes into Anki, always ask whether they want to review the cards first. Never decide that for them. Keep messages short.

If there is no data yet, follow sections 1 to 3 of `.claude/skills/weak-spots/SKILL.md` first. The app must be open for picking and reviewing: run `node engine/server.ts` in the background if http://localhost:4330/ does not answer.

1. **Pick 3 to 5 spots.** `node engine/analyze.ts 10` prints the top ones with their evidence; add `--section juz 30` at the end (or any section, as in the `weak-spots-section` skill) for one part of the Quran. Prefer spots that follow each other in a weak passage (`node engine/report.ts find 1` lists those first): a few cards on one passage help more than cards from all over. Suggest the ones to start with, in a line each, and let them choose. Then `node engine/cards.ts pick 6:121:17 7:123:2`. They can also pick under "Cards" in the app: then run `node engine/wait.ts picked` in the background instead.
2. **Improve the drafts.** Picking makes the drafts. `node engine/cards.ts show` prints each with its evidence. Edit `data/cards.json`, only the cards without a Keep:
   - **cue** and **recite**: `[first, last]` words. The cue is the end of the ayah before, about a line. They recite the whole ayah that goes wrong and go on into the ayah after it. Start inside an ayah only when it is too long for one card. At most two weak ayahs on a card, and only one when each is mixed up with another place (mutashabihat) or they do not fit together: give each its own card (copy the card in the file, with the next `id` and its own `spot`). The cue ends right before the first recited word. Neither may start or stop in the middle of a phrase. 5 mushaf lines at most.
   - **weak**: 2 to 4 words that carry the mistake.
   - **mistakes**: what they say wrong, shown as "You say X. It is Y" in a part of the back that stays closed until they open it. Seeing the wrong words at every repetition would teach them. 1 to 3 of `{"right": "6:121:17", "said": "…"}`: `right` is the right words (a range like `6:138:24-26` works), `said` is copied from the evidence or, when those words are in the Quran, named like `{11:117:8}`. Leave `said` out only when they get stuck or skip the word.
   - **No meanings of your own.** Never write what an ayah says or means, not in a rule, a note or a reply, and don't bring the `about` lines over from their page. `ready` and `keep` add the meaning in a closed part, word for word from التفسير الميسر (an English translation on English cards) with its source.
   - **rules**: 1 to 3 short lines in the card's `lang`, written like the hints in section 5 of the `weak-spots` skill. Counting sessions is only a placeholder. If the spot is on their page, bring over its hints and memory tricks: they already know and like them. Stay with what can be checked in the text: which words, how often they come, in which ayah. A reason that rests on the meaning only comes from a book, in `quote`. Use only the right words here, never what they say instead: that goes in `mistakes`, and where it belongs goes in `similar`.
   - **quote**: the book quote from their page for this spot, if it has one: `{"text": …, "source": …}`.
   - **similar**: the similar places, in their own closed part. Bring them over from the page: a few words around the difference, `weak` for the words to color, and `note` as a heading that says how often the phrase comes in the Quran. Only ayahs their own words lead to, 6 at most. If nothing explains the mistake, leave it empty.
3. **Ask about the review.** Run `node engine/cards.ts check` and fix what it reports. Then ask: "Your cards are ready. Do you want to review them before they go into Anki?" Offer two answers: review them first (recommended, about a minute), or add them all as they are. Wait for the answer.
   - **Review:** `node engine/cards.ts ready` shows the cards on the review page, http://localhost:4330/#review. Tell them, run `node engine/wait.ts reviewed` in the background, and go on with step 4.
   - **Add them all:** `node engine/cards.ts keep` keeps every card they have not decided on. Go to step 5.
4. **After a review,** `node engine/cards.ts show` lists cards with a Fix or Comment. Change the card as asked, or answer in `reply` (one or two sentences, in their language). When you changed a card, say in `reply` what changed. A comment with no change needs a `reply`, and they then press Keep or Drop. Leave dropped cards alone. Run `ready` and wait again, until every card is kept or dropped.
5. **Add them to Anki.** `node engine/anki.ts add` puts the kept cards in the deck "Quran::Weak spots" through the Anki MCP server, and reads them back. Cards already there are updated and keep their progress. Never add the notes yourself with another Anki tool: this one copies the ayahs letter for letter.
   - If Anki does not answer, ask them to open Anki. The first time it also needs the AnkiConnect add-on: in Anki, Tools, Add-ons, Get Add-ons, code `2055492159`, OK, then restart Anki. Wait until they say it is done and run it again.
   - No Anki on this computer, or they only use a phone: point them to the last step in the app, where they download one file and open it in Anki. Use one way or the other, not both, or the cards come twice.
6. **Finish.** Say how many cards were added and the deck's name. For their phone: press Sync in Anki here, then on the phone.

If a `wait` ends with "Nothing yet", start it again only if they are still around.
