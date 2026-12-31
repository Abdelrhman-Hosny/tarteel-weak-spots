# Tarteel to Anki

Shows you what you keep getting wrong when you recite the Quran in [Tarteel](https://tarteel.ai), and how to fix it.

You get one page. For each mix-up it shows:

- how often it happened in each of the last three months, so you see your progress
- the right words, and what you say instead
- the similar ayahs behind the mix-up, and what each one is about
- a short hint for telling them apart, and the ayahs to recite

You then fix it by reciting in Tarteel. If you use Anki, you can also turn your weak spots into a few cards.

## Start

You need [Claude Code](https://claude.com/claude-code), [Node.js](https://nodejs.org) 22.18 or newer, and Chrome or Edge.

1. Download this repository: press **Code**, then **Download ZIP**, and unzip it. Or use `git clone`.
2. Open the folder in Claude Code.
3. Type `/start`.

Claude opens the app in your browser and goes through it with you:

1. **Your data.** A window opens on Tarteel's website and you sign in there. Your sessions and mistakes are then downloaded for you. You can also do this part yourself; the page explains how. Any phone and any Tarteel plan will do.
2. **What to fix.** Claude goes through your mistakes, looks up the similar ayahs and makes your page.
3. **Anki, if you like.** Pick a few weak spots, review the cards if you want to, then download one file and open it in Anki, on a computer or a phone.

Come back in a few weeks with new data to see what changed.

## What you can ask for

| Say | You get |
|---|---|
| `/start` | Your data from Tarteel, then one page with the mix-ups that keep coming back |
| `/surah Al-A'raf`, or "I'm revising Al-A'raf" | Your most common mistakes in that surah, which come from similar ayahs (mutashabihat) and which don't, a hint for each, and what you used to get wrong and now get right |
| `/cards` | A few Anki cards. Claude asks if you want to review them first. If you do, you press Keep, Fix, Drop or Comment on each one in the browser, and only the cards you keep go into the file |

Without Claude, run `npm install` and `npm start`. You get the Anki cards with simpler notes, but not the page: its hints need Claude.

## Your data

- Everything is saved in the `data` folder on your computer. Nobody else can see it, and there is no server behind this app.
- For rules on telling similar ayahs apart, Claude downloads two free collections: [Raed Alshehri's mutashabihat cards](https://raed-alshehri.github.io/mutashabihat/) and [ahmadjz/quran-mutashabihat](https://github.com/ahmadjz/quran-mutashabihat), which cites four classical books. They are searched on your computer; at most a surah number is sent.
- The app keeps only your sessions and mistakes from the export, and deletes the rest.
- You type your password on Tarteel's own page. The app does not read it. The sign-in is remembered in `data/browser`, so do not share the `data` folder.
- When Claude helps you, the mistakes it reads are sent to Anthropic as part of your chat, like anything else you show Claude.
- "Delete my data from this app", at the bottom of every page, removes all of it.

## Good to know

- Tarteel's export also contains mistakes you removed or corrected, without marking them. That is why something must go wrong in at least 3 sessions within 90 days to count, and why the counts can include slips you fixed yourself.
- The ayah text and the counts come from the app. The hints and the short lines about each ayah are written by Claude, so check them if something reads wrong.
- Importing a newer Anki file updates your cards and keeps your progress.

## Credits

- Quran text and page layout: [quran.com](https://quran.com)
- Rules for similar ayahs: [Raed Alshehri](https://raed-alshehri.github.io/mutashabihat/) and [ahmadjz](https://github.com/ahmadjz/quran-mutashabihat), read from their sites and not copied into this repository
- Font: [Amiri Quran](https://github.com/aliftype/amiri), [SIL Open Font License](web/OFL.txt)

The code is under the [MIT licence](LICENSE); the Quran text and the font keep their own terms. This project is not affiliated with Tarteel.
