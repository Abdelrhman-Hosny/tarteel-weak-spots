---
name: weak-spots-section
description: Finds someone's weak spots in the part of the Quran they choose (a surah, a few ayahs, a juz, some pages, or several surahs) from their Tarteel mistakes: which of them come from mutashabihat, hints for not confusing them, and what they used to get wrong and now get right. Use for /weak-spots-section, and whenever they say they are revising or reviewing a surah, juz, page or range of ayahs, or ask about their mistakes in it.
---

# One section: weak spots and how to fix them

The result is one page for the section they name. It is guidance on what to fix, not a place to practise or be tested: they recite in Tarteel.

1. **Find the section.** Write what they said in one of these ways: `7` (a surah), `78-114` (surahs), `2:142-252`, `2:142-3:92`, `juz 30`, `pages 50-60`. For a passage they describe ("the story of Musa in Taha"), find its ayahs with `node engine/report.ts read 20:9-24` and tell them which ayahs you took. If they named nothing, ask which part; any size will do.
2. **Check the data.** If `data/state.json` is missing or nothing is imported, follow sections 1 to 3 of `.claude/skills/weak-spots/SKILL.md` first, then come back here. If the newest recitation is more than a month old, say so and offer to get newer data.
3. **Find the mistakes.** `node engine/report.ts find 25 --section 2:142-252`; `--section` always comes last. It also prints which file the notes go in. The window is always three months. If they recited little of it, say so plainly and call what you find a sign, not a habit. If there is nothing, say that and stop: do not fill the page.
4. **Choose 5 to 10.** If `find` lists WEAK PASSAGES (ayahs in a row that all go wrong), take 1 or 2 as `passages`: the page puts them first. The most frequent and the ones getting worse. Put the ones that are still wrong first, and what is already getting better last. Join those with one cause: two ayahs that swap words, or two slips in one ayah.
5. **Decide for each: mutashabihat or not?** Go by what they said, not by whether the ayah has a famous twin.
   - `"isMutashabih": true`: the words they say belong to another ayah. Show that ayah in `similar`.
   - `"isMutashabih": false`: they peek at or skip the word, or say nothing that points elsewhere. Use `"said": []`, no `from` and no `similar`. The hint is a link inside the passage: what the ayah before leads to, a pair of commands, a word that comes twice. `read` the neighbours to find it.
6. **Write the notes file** that `find` named, as in section 5 of `.claude/skills/weak-spots/SKILL.md`, all its rules included, with `"section": "2:142-252"` added next to `"lang"`. 
   `fixed` is what they **used to get wrong and now get right**: up to 5 from the list USED TO GO WRONG, RIGHT NOW. It is the one part that looks at every recitation, not only three months, because the mistake may have stopped long ago. The engine only lists what is clearly over, so never add your own.
   - Said other words: `{ "ayah", "right", "wrong", "said" }`, where `wrong` is where those words really are. Check it with `look`.
   - Skipped, peeked, or many different slips: leave out `wrong` and use `"said": []`.
   - If another part of the same ayah is still in the mix-ups, say in `note` which part this is.
   - If the list is empty, leave `fixed` empty and say nothing about it.
7. **Build.** `node engine/report.ts build --section 2:142-252`, fix what it reports, and read the page yourself before showing it.
8. **Show it.** `node engine/report.ts open --section 2:142-252` opens it in their browser. Say in the chat, in two or three sentences: how many mistakes keep coming back, how many of them are mutashabihat, whether the three months are improving, what they used to get wrong and now get right, and which one to start with. Say that you wrote the hints, so they should tell you if one reads wrong. If they use Anki, offer to turn a few of these into cards with the `weak-spots-anki` skill.
