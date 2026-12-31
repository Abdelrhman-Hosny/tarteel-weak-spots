---
name: weak-spots
description: Finds someone's weak spots all over the Quran from their Tarteel mistakes, and shows how to fix them, as one page. Use for /weak-spots, and whenever they want to get their Tarteel data, see their mistakes or mutashabihat, have the page made or changed, or come back with newer data.
---

# What to fix, from Tarteel mistakes

For one part of the Quran (a surah, some ayahs, a juz, some pages), use the `weak-spots-section` skill.

The result is one page: the mix-ups that keep coming back, how often, what they say instead, where those words belong, and a hint for telling the places apart. They fix it by reciting in Tarteel. Anki is an extra for those who want it. Keep messages short.

## 1. Welcome
First message, before any command, in your own words and in their language:
- You can show them what they keep getting wrong and how to fix it.
- For that you first need their mistakes from Tarteel. The data stays on this computer and is not shared with other people. What you read becomes part of this chat, and goes to the company behind the AI they use.
- They will sign in to Tarteel themselves. You never see the password.

If `data/state.json` exists they have been here before: skip the welcome and carry on where they left off.

## 2. Get ready
- `node --version` must be 22.18 or newer. If it is missing or older, help them install it from nodejs.org.
- `npm install` if `node_modules` is missing.
- Everything happens here in the chat. The browser is only for reading the finished page, and for reviewing cards and setting up Anki.

## 3. Get the data
Check which way fits this computer: `node engine/get-mac.ts check`. Then tell them what will happen and start it. Run it in the background, pass on each line it prints in your own words, and wait for DONE.

**MAC: from the Tarteel app.** `node engine/get-mac.ts`. Before it starts, tell them the three things they do themselves:
1. INSTALL: if Tarteel is not on this Mac, the App Store opens. They press Get.
2. OPEN: Tarteel opens. They sign in with the account they recite with and leave it open.
3. ALLOW: the Mac asks whether the app you are running in may access data from other apps. They press Allow. The script stands still until they do, so if nothing happens for a minute, ask if they see that window.

At DONE, tell them how many sessions it found and from when to when, and ask if that looks right. A newly installed app may not have loaded the whole history. If it looks short, let them leave Tarteel open and run it again, or use the website.

**WEBSITE: every other computer,** and Macs where the app does not work out. `node engine/get-export.ts`. At SIGN IN, tell them to sign in in the new window. Tarteel usually needs a few minutes to prepare the file. If it fails, say what it printed in plain words and let them do it themselves: open https://tarteel.ai/export-data on any device and sign in, press Request new export, leave only Quran engagement ticked, press Request export, wait a few minutes, open the page again and press Download. When the zip is on this computer, run `node engine/import.ts <the file>`.

If they ever want their data gone, ask once if they are sure, then run `node engine/forget.ts yes`. It deletes their mistakes, cards, pages and Tarteel sign-in from this computer; cards already in Anki stay.

## 4. Choose the mix-ups
`node engine/report.ts find` lists what still goes wrong and what is nearly fixed. It covers the last three months, month by month; older mistakes are left out because people change.

**Weak passages first.** `find` starts with WEAK PASSAGES: three or more ayahs in a row that each go wrong at least half the time. That is one problem and not several, so it comes before single mistakes. Each is cut to its weakest half page, because more is too much to fix in one go. Take 1 or 2, usually from the top of the list; prefer ones that are not improving, and leave out one they hardly recite. If there are none, go on without.

Then the mix-ups. `find` already moves up the ones inside a weak passage. Pick up to 12, the first five being the ones to start with. Fewer is fine. Prefer:
- what is still wrong most of the time, or got worse in the last month;
- one confusion that shows up in several ayahs, above all two ayahs that swap words with each other, and ayahs that follow each other. Make those one mix-up with several places;
- a mistake with a cause you can name. "Said" can be a mishearing, or belong to a neighbouring word: trust what repeats and makes sense.

Then 3 to 6 nearly fixed ones, for encouragement, none of them from a passage you chose.
If `find` lists nothing, say so plainly, and offer Anki cards (the `weak-spots-anki` skill): those also cover words they had to peek at.

## 5. Write the page
For every mix-up, before you write:
- `node engine/report.ts read 10:93-96` shows the ayahs with word numbers. Read the ayah and its neighbours.
- `node engine/report.ts look "<words>" "<other words>"` lists every place with those words, for as many phrases as you like in one call. Run it for the right words and for the words they say. **Every "only here", "always", "never" or count on the page must come from a `look`.**

- `node engine/rules.ts 7:123/20:71 7:26/7:57 7:86` prints what is known about telling them apart. Give all your pairs in one call: the ayah that goes wrong, a slash, and the ayah their words come from; or one ayah alone. RULE lines are short memory rules, and usually the best start for a hint. REASON lines are why the wording differs, from the classical books. Neither is certain: many of the rules were written with AI, and they often cover another word in the ayah, so use only what settles this confusion and check it with `look`. If there is no internet or nothing fits, go on without it.

Write `data/what-to-fix.json`:
```json
{ "lang": "en",
  "passages": [{ "ayahs": "6:130-132", "hints": ["131 ends with {6:131:10}, and 132 picks the word up again: {6:132:7}."] }],
  "mixups": [{
    "title": "How Al-Ma'idah 103 ends",
    "places": [{ "ayah": "5:103", "weak": ["5:103:20-21"], "said": ["<copied from find>"], "from": "9:8:16" }],
    "hints": ["{5:103:19-21} comes only here. The {9:8:16} you say belongs to At-Tawbah 8."],
    "similar": [{ "phrase": "9:8:15-16", "places": [{ "words": "9:8:13-16", "weak": ["9:8:16"] }] }],
    "recite": ["5:101-104"] }],
  "fixed": [{ "ayah": "6:155", "right": "6:155:7-8", "wrong": "5:35:12-13", "said": ["<copied from find>"] }] }
```
- **lang**: `en` or `ar`, the language they write to you in. All your text is in it. Mushaf words are always `{surah:ayah:word}` or `{surah:ayah:first-last}`, never typed.
- **passages** (optional): `ayahs` exactly as `find` prints it. `hints`, 1 to 3 short ones, are what holds it together: a word one ayah ends with and the next picks up, or two ayahs in it that open or close alike and how they differ. `read` the whole passage first, and see with `find 12 --section 6:130-132` what goes wrong inside it. Its counts, weakest ayahs and text are added by the page.
- **places**: the ayahs that go wrong. `weak` is the right wording, a few words. `said` is copied from `find`; list more than one only when they are the same mistake. `from` is where the words they say really are, because the page shows them from there. Optional: `note` replaces "You say …" when they skip or swap words ("You skip {7:123:2}"), and `words` is the part to show of an ayah longer than 32 words.
- **No meanings of your own.** Never write what an ayah says or means, not in a title, a hint, a heading or a reply. `build` adds the meaning of every ayah on the page, copied from a published work (التفسير الميسر, or an English translation) with its source, in closed parts. It needs the internet; without it the page is made without meanings, and building again adds them.
- **hints**: 1 to 3 short lines that would have prevented the mistake. Best is a rule that settles it: the only place, the only exception, or a word in the same ayah that leads to the right one. Not advice such as "pay attention". Anything extra goes in `more`.
- **quote** (optional, also on `fixed`): `{"text": "…", "source": "متشابهات القرآن، رائد الشهري", "url": "https://raed-alshehri.github.io/mutashabihat/#7"}`, the one Arabic sentence that settles this same confusion, with its Quran words as `{surah:ayah:word}`. A RULE is credited to that site as above, never to the book it says "see". A book is quoted only from the line "the author's words", with author, title and page. Check any count in it with `look`. Say the same thing in a hint in their language, so the page works without the quote. If they own a book they trust and send you its text, quote that instead. Never quote from memory, and never save whole pages of a book.
- **similar**: always include real examples of the wording they say by mistake, closest first. Each shows as one line that opens to the full ayah and its meaning, so keep `words` to the shared words and the few that differ. Every group is one wording: its `phrase` (`"phrase": "42:52:2-3"`) is the words the places share, and the page says how many places have them. Make a group for the wording they say, and one for each wording a hint counts or calls the only one or an exception, unless it comes in one place only. A rule about one surah still gets the places in other surahs listed. In 5 places or fewer, show every one in mushaf order, including the ayah they get wrong, so the whole set is in one list ("… comes in only 2 places": Yunus 95 and Al-Jumu'ah 5). In more than 5, give only the 2 or 3 closest: the page lists the rest by surah and ayah, or gives only the count when there are too many to list. A heading such as "The other place" is never enough. Use `heading` for what helps ("The closest to 94 is Yusuf 3."), not for the count. Matching ignores vowel marks, so read the `look` list first; if it mixes different words, choose a longer phrase. Leave out ayahs that merely resemble it.
- **recite**: the ayah with one or two around it, starting an ayah earlier. When two places are confused, both.

`node engine/report.ts build` checks the notes and writes the page. Fix what it reports and run it again. It adds the counts, dots, percentages and full ayahs by itself: do not write numbers about their recitation into the notes.

Before you show it, open `data/what-to-fix.html` yourself if you have a browser, and read it as they would.

## 6. Show it
`node engine/report.ts open` opens the page in their browser. Tell them in the chat, in two or three sentences, what stands out: what got better, and which one to start with. Say that you wrote the hints, so they should tell you if one reads wrong; the meanings are copied from the source named at the end of the page. When a trend rests on a handful of recitations, call it a sign and not a fact.

Keep the balance when they ask for changes: enough numbers to make them want to fix it, and always a way to fix it. The page is not a dashboard, and not a place to practise.

Suggest coming back in three or four weeks with newer data. Then do sections 3 to 5 again: write the notes afresh from the new `find`, reusing hints that still apply, and tell them which mix-ups are gone.

## 7. Anki, if they want it
Use the `weak-spots-anki` skill.
