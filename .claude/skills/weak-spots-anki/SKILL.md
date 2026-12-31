---
name: weak-spots-anki
description: Turns someone's weak spots from Tarteel into a few Anki cards and adds them to Anki through the Anki MCP server. Asks first whether they want to review the cards in the browser (Keep, Fix, Drop or Comment). Use for /weak-spots-anki, and whenever they want Anki cards from their mistakes, or want to review, change or add the cards.
---

# Weak spots into Anki cards

The cards are a small extra: 3 to 5 weak spots at a time. Before anything goes into Anki, always ask whether they want to review the cards first. Never decide that for them. Keep messages short.

If there is no data yet, follow sections 1 to 3 of `.claude/skills/weak-spots/SKILL.md` first. Everything happens in the chat; the browser is only for reviewing the cards and setting up Anki.

1. **Pick 3 to 5 spots, in the chat.** `node engine/analyze.ts 10` prints how many there are in each surah and the top ones with their evidence; add `--section 5` at the end (or any section, as in the `weak-spots-section` skill) for one part of the Quran.
   - If they did not say from where, show them what there is before they choose. Run `analyze.ts 7 --section <surah>` for the three surahs with the most weak spots, and give a short overview: for each surah how many weak spots it has, and 2 or 3 of the clearest mistakes with what they say, what is right, and how often ("Al-A'raf 57: you say لعلهم instead of لعلكم, in 8 of the 12 sessions you recited it"). Take the count of that one mistake, not of the whole spot, and leave out what already has a card. Then say which you would start with and why. Keep this layout, in their language:
     ```
     **Al-An'am: 68 weak spots**
     - 155: you say <what they say> instead of <the right words>, in 5 sessions
     - 159: …
     **Al-A'raf: 65 weak spots**
     - 57: …, in 8 of 12 sessions
     **I would start with Al-An'am.** <one sentence why>
     ```
   - Then let them choose, with a question that has buttons if you have a tool for it: one of these surahs (your suggestion first), "You decide for me", or "Help me work it out". They can always name another part. Each option says what is in it, because the question may be all they see.
   - "Help me work it out": ask one or two short questions, such as what they are revising now, and whether they want one passage in depth or the most frequent mistakes from everywhere. Then suggest 3 to 5 spots and let them change the list.
   - "You decide for me": choose spots that follow each other in a weak passage (`node engine/report.ts find 1` lists those first), as a few cards on one passage help more than cards from all over. Tell them which ones and why, in a line each, and go on; they can still drop any in the review.
   - A surah or another part: suggest 3 to 5 spots from it and say why, and list a few more, numbered, each with the surah, the ayah, the weak words and what they say instead. They say yes or answer with other numbers.
   - Then `node engine/cards.ts pick 6:121:17 7:123:2`.
2. **Improve the drafts.** Picking makes the drafts. `node engine/cards.ts show` prints each with its evidence. If you are unsure what they would want on a card (what to merge, how much to show, which places matter), ask one short question before you draft or change it. Edit `data/cards.json`, only the cards without a Keep:
   - **cue** (the front): `[first, last]` words, the end of the ayah before. Its length matters most: too short and they can't tell where they are. Aim for about a line and a half; one line is too little.
     - Show the whole ayah before when it is 2 lines or shorter.
     - When it is longer, start at the last pause or new clause that leaves about a line and a half. Never start inside a phrase, and take its joining word along (`فما اختلفوا`, not `اختلفوا`).
     - It ends right before the first recited word. It is only shorter when the surah has just begun.
   - **recite**: `[first, last]` words. They recite the whole ayah that goes wrong and go on into the first words of the ayah after it. 5 mushaf lines at most; start inside an ayah only when it is too long for one card. `"isLong": true` allows 7, only when they ask for a longer card.
   - **Ayahs on a card**: one when it is mixed up with places elsewhere in the Quran, two at most otherwise. Two ayahs in a row that are mixed up with each other can go together, with rules that put them side by side: how each starts, how each ends. For another card, copy one in the file with the next `id` and its own `spot`.
   - **weak**: 2 to 4 words that carry the mistake.
   - **mistakes**: what they say wrong, shown as "You say X. It is Y" in a part of the back that stays closed until they open it. Seeing the wrong words at every repetition would teach them. 1 to 3 of `{"right": "6:121:17", "said": "…"}`: `right` is the right words (a range like `6:138:24-26` works), `said` is copied from the evidence or, when those words are in the Quran, named like `{11:117:8}`. Leave `said` out only when they get stuck or skip the word.
   - **No meanings of your own.** Never write what an ayah says or means, not in a rule, a note or a reply. `ready` and `keep` add the meaning in a closed part, word for word from التفسير الميسر (an English translation on English cards) with its source.
   - **rules**: 1 to 3 short lines in the card's `lang`, written like the hints in section 5 of the `weak-spots` skill. Counting sessions is only a placeholder. If the spot is on their page, bring over its hints and memory tricks: they already know and like them. Stay with what can be checked in the text: which words, how often they come, in which ayah. A reason that rests on the meaning only comes from a book, in `quote`. Use only the right words here, never what they say instead: that goes in `mistakes`, and where it belongs goes in `similar`.
   - **quote**: the book quote from their page for this spot, if it has one: `{"text": …, "source": …}`.
   - **similar**: the wordings they mix this ayah up with. Each wording gets its own closed part, so two mix-ups in one ayah are two entries: `{"phrase": "8:53:1-2", "places": [{"from": "8:53:1", "to": "8:53:9", "weak": ["8:53:2"]}], "note": "…"}`. As on their page, the card counts the places of `phrase` in the whole Quran and names the ones not shown in one line, so never write a count. `places` are the ones shown with a few words around them, closest first: all of them up to 5, or only the 1 to 3 that matter for the part being memorized when there are more. Closest means the words around it match this ayah the most, then the same surah. Read every place before choosing (`node engine/report.ts look "<phrase>"` lists them). `note` (optional) says in one line what makes the closest one close, or how to tell it apart. Only wordings their own mistakes lead to, 3 at most. If nothing explains the mistake, leave it empty.
3. **Ask about the review.** Run `node engine/cards.ts check` and fix what it reports. Then ask: "Your cards are ready. Do you want to review them before they go into Anki?" Offer two answers: review them first (recommended, about a minute), or add them all as they are. Wait for the answer.
   - **Review:** `node engine/cards.ts ready` puts the cards on the review page. Run `node engine/server.ts` in the background: it opens the page in their browser. If the port is busy it is already running, so give them the link http://localhost:4330/#review. Then run `node engine/wait.ts reviewed` in the background, and go on with step 4.
   - **Add them all:** `node engine/cards.ts keep` keeps every card they have not decided on. Go to step 5.
4. **After a review,** `node engine/cards.ts show` lists cards with a Fix or Comment. Change the card as asked, or answer in `reply` (one or two sentences, in their language). When you changed a card, say in `reply` what changed. A comment with no change needs a `reply`, and they then press Keep or Drop. Leave dropped cards alone. When two or more cards get the same Fix, such as "more context", it is their taste: do the same on every card not decided yet, and on later ones. If a change would remove a card they kept, ask first. Run `ready` and wait again, until every card is kept or dropped. Then go on to step 5 yourself: they should not have to download anything.
5. **Add them to Anki.** `node engine/anki.ts add` puts the kept cards in the deck "Quran::Weak spots" through the Anki MCP server, and reads them back. Cards already there are updated and keep their progress. Never add the notes yourself with another Anki tool: this one copies the ayahs letter for letter.
   - If Anki does not answer, open it (`open -a Anki` on a Mac) or ask them to. The first time it also needs the AnkiConnect add-on. http://localhost:4330/#anki shows them the steps (start the server as above if needed), or say them in the chat: in Anki, Tools, Add-ons, Get Add-ons, code `2055492159`, OK, then restart Anki. Wait until they say it is done and run it again.
   - No Anki on this computer, or they only use a phone: point them to http://localhost:4330/#anki, where they download one file and open it in Anki. Use one way or the other, not both, or the cards come twice.
6. **Finish.** Say how many cards were added and the deck's name. For their phone: press Sync in Anki here, then on the phone. If Anki asks whether to upload or download, they should stop and tell you before choosing: the wrong one can overwrite their reviews.

If a `wait` ends with "Nothing yet", start it again only if they are still around.
