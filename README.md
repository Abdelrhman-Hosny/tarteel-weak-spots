# Tarteel Weak Spots

Three skills for your AI agent (Claude Code, Gemini and others) that find what you keep getting wrong when you recite the Quran in [Tarteel](https://tarteel.ai), and show you how to fix it.

**[See real examples of all three](https://abdelrhman-hosny.github.io/tarteel-weak-spots/)**

| Skill | What it does |
|---|---|
| `/weak-spots` | Your weak spots **all over the Quran**, on one page |
| `/weak-spots-section` | Your weak spots in **the part you choose**: a surah, a few ayahs, a juz, some pages. Also what you used to get wrong there and now get right |
| `/weak-spots-anki` | Your weak spots **as Anki cards**, added to Anki for you. You are asked first if you want to review them |

You can also just say it: "I'm revising Al-Jathiyah", "what do I get wrong in juz 30?", "make Anki cards from these".

The page starts with one or two weak passages: a few ayahs in a row that keep going wrong, to revise as one piece. Then, for each mix-up, it shows:

- how often it happened in each of the last three months, so you see your progress
- the right words, and what you say instead
- the similar ayahs behind the mix-up, and the meaning of each one from a published source
- a short hint for telling them apart, and the ayahs to recite

You then fix it by reciting in Tarteel.

## Examples

These are one person's real results, shared with permission.

**All over the Quran** ([open the whole page](https://abdelrhman-hosny.github.io/tarteel-weak-spots/whole-quran.html))

<a href="https://abdelrhman-hosny.github.io/tarteel-weak-spots/whole-quran.html"><img src="docs/whole-quran.png" width="640" alt="The top of the page: mistakes over three months, by surah"></a>

**The part you are revising** ([open the page for Al-Jathiyah](https://abdelrhman-hosny.github.io/tarteel-weak-spots/al-jathiyah.html))

<a href="https://abdelrhman-hosny.github.io/tarteel-weak-spots/al-jathiyah.html"><img src="docs/mix-up.png" width="640" alt="One mix-up in Al-Jathiyah 22: three months of dots, the ayah with the weak word marked, what was said instead, and a hint"></a>

**Anki cards**: review them first if you like, then they are added to Anki. Your mistake, the similar places and the meaning stay closed until you open them. Cards come in English or Arabic

<img src="docs/anki-review.png" width="640" alt="Reviewing a card for Al-An'am 131: the end of the ayah before, the answer, hints, what was said wrong, the closest similar places, and buttons to keep, fix, drop or comment">

<img src="docs/anki-card.png" width="360" alt="The same card in Anki, with the answer showing and the other parts closed">

## Start

You need [Node.js](https://nodejs.org) 22.18 or newer, and an AI agent that can work in a folder on your computer. It was tested with [Claude Code](https://claude.com/claude-code) and with Gemini in [Antigravity CLI](https://antigravity.google). Others that read `AGENTS.md` or `.agents/skills` should work too. A chat website such as chatgpt.com or gemini.google.com will not: it cannot run anything on your computer. If you are not on a Mac with an Apple chip, you also need Chrome or Edge.

1. Download this repository: press **Code**, then **Download ZIP**, and unzip it. Or use `git clone`.
2. Open the folder in your agent.
3. Type `/weak-spots`, or just say "show me my weak spots from Tarteel".

Everything happens in the chat with your agent. A browser page opens only to read your results, to review Anki cards and to set up Anki.

1. **Your data.** Your agent checks which computer you have:
   - **A Mac with an Apple chip (M1 or newer):** it helps you install the free [Tarteel app](https://apps.apple.com/app/id1391009396) if you don't have it. You sign in there, press Allow when your Mac asks, and your mistakes are read from the app.
   - **Any other computer:** a window opens on Tarteel's website and you sign in there. Your sessions and mistakes are then downloaded for you. You can also do this part yourself; the page explains how. Any phone and any Tarteel plan will do.
2. **What to fix.** Your agent goes through your mistakes, looks up the similar ayahs and makes your page.

Come back in a few weeks with new data to see what changed.

## Anki cards

`/weak-spots-anki` asks which surah you want cards from, or picks for you. It drafts a few and asks if you want to review them. If you do, you press Keep, Fix, Drop or Comment on each one in the browser. Then the cards you keep are added to the deck "Quran::Weak spots".

For that, Anki must be open on your computer, with the [AnkiConnect](https://ankiweb.net/shared/info/2055492159) add-on: in Anki, **Tools**, **Add-ons**, **Get Add-ons**, code `2055492159`, then restart Anki. The cards go in through the open-source [Anki MCP server](https://github.com/ankimcp/anki-mcp-server), which is downloaded the first time. Cards that are already there are updated and keep their progress; nothing is ever deleted.

Only use Anki on your phone? Download the cards as one file from the Anki page and open it there.

## Your data

- Everything is saved in the `data` folder on your computer. Nobody else can see it, and there is no server behind this app.
- For rules on telling similar ayahs apart, the agent downloads two free collections: [Raed Alshehri's mutashabihat cards](https://raed-alshehri.github.io/mutashabihat/) and [ahmadjz/quran-mutashabihat](https://github.com/ahmadjz/quran-mutashabihat), which cites four classical books. They are searched on your computer; at most a surah number is sent.
- The meaning of an ayah, on a page or a card, is copied word for word from التفسير الميسر (or an English translation) on [QuranEnc.com](https://quranenc.com). Only the numbers of the ayahs shown are sent there.
- The app keeps only your sessions and mistakes from the export, and deletes the rest.
- On a Mac, the Tarteel app's data is only read, never changed.
- You type your password in Tarteel's own app or page, and it is never read here. The website sign-in is remembered in `data/browser`, so do not share the `data` folder.
- The mistakes your agent reads are sent to the company behind it (Anthropic for Claude, Google for Gemini) as part of your chat, like anything else you show it.
- Say "delete my Tarteel data" and your agent removes all of it from this computer. Cards already in Anki stay.

## Good to know

- Slips you corrected yourself while reciting count too: they still show a weak spot. The export from Tarteel's website also contains mistakes you deleted afterwards, without marking them; the Mac app's data leaves those out. To keep out chance slips, something must go wrong in at least 3 sessions within 90 days to count.
- The ayah text and the counts come from the code, not from the AI. The meanings come from a published source. The hints are written by the AI, so check them if something reads wrong.
- Add the cards either directly or with the downloaded file, not both, or you get them twice. Doing the same again updates your cards and keeps your progress.

## Credits

- Quran text and page layout: [quran.com](https://quran.com)
- Rules for similar ayahs: [Raed Alshehri](https://raed-alshehri.github.io/mutashabihat/) and [ahmadjz](https://github.com/ahmadjz/quran-mutashabihat), read from their sites and not copied into this repository
- Meanings on the pages and cards: التفسير الميسر and the English translation of Noor International Center, unchanged, from [QuranEnc.com](https://quranenc.com)
- Adding cards to Anki: [Anki MCP server](https://github.com/ankimcp/anki-mcp-server) and [AnkiConnect](https://git.sr.ht/~foosoft/anki-connect)
- Font: [Amiri Quran](https://github.com/aliftype/amiri), [SIL Open Font License](web/OFL.txt)

The code is under the [MIT licence](LICENSE); the Quran text and the font keep their own terms. This project is not affiliated with Tarteel.
