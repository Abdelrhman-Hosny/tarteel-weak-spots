---
name: surah
description: Shows someone their most common Tarteel mistakes in one surah, or part of one, which of them come from mutashabihat, hints for not confusing them, and what they used to get wrong and now get right. Use for /surah, and whenever they say they are revising or reviewing a surah, juz or range of ayahs, or ask about their mistakes in it.
---

# One surah: common mistakes and how to stop them

The result is one page for the surah they name. It is guidance on what to fix, not a place to practise or be tested: they recite in Tarteel.

1. **Find the surah.** Turn what they said into a number, or a part such as `2:142-252`. A juz that spans surahs gets one page per surah; start with the first. Ask only if you can't tell which surah they mean.
2. **Check the data.** If `data/state.json` is missing or nothing is imported, follow sections 1 to 3 of `.claude/skills/start/SKILL.md` first, then come back here. If the newest recitation is more than a month old, say so and offer to get newer data.
3. **Find the mistakes.** `node engine/report.ts find 25 --surah 7`. The window is always three months. If they recited little of it, say so plainly and call what you find a sign, not a habit. If there is nothing, say that and stop: do not fill the page.
4. **Choose 5 to 10.** The most frequent and the ones getting worse. Put the ones that are still wrong first, and what is already getting better last. Join those with one cause: two ayahs that swap words, or two slips in one ayah.
5. **Decide for each: mutashabihat or not?** Go by what they said, not by whether the ayah has a famous twin.
   - `"isMutashabih": true`: the words they say belong to another ayah. Show that ayah in `similar`.
   - `"isMutashabih": false`: they peek at or skip the word, or say nothing that points elsewhere. Use `"said": []`, no `from` and no `similar`. The hint is a link inside the surah: what the ayah before leads to, a pair of commands, a word that comes twice. `read` the neighbours to find it.
6. **Write `data/surah-7.json`** (a part goes in the file of its surah, with `"surah": "2:142-252"`) as in section 5 of the start skill, all its rules included, with `"surah": "7"` (or the part) added next to `"lang"`. 
   `fixed` is what they **used to get wrong and now get right**: up to 5 from the list USED TO GO WRONG, RIGHT NOW. It is the one part that looks at every recitation, not only three months, because the mistake may have stopped long ago. The engine only lists what is clearly over, so never add your own.
   - Said other words: `{ "ayah", "about", "right", "wrong", "said" }`, where `wrong` is where those words really are. Check it with `look`.
   - Skipped, peeked, or many different slips: leave out `wrong` and use `"said": []`.
   - If another part of the same ayah is still in the mix-ups, say in `about` which part this is.
   - If the list is empty, leave `fixed` empty and say nothing about it.
7. **Build.** `node engine/report.ts build --surah 7`, fix what it reports, and read the page yourself before showing it.
8. **Show it.** Open `data/surah-7.html` for them. In two or three sentences: how many mistakes keep coming back, how many of them are mutashabihat, whether the three months are improving, what they used to get wrong and now get right, and which one to start with. Say that you wrote the hints, so they should tell you if one reads wrong.
