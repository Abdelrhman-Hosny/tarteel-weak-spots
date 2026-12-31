// A part of the Quran, as someone would name it: "7", "78-114" (surahs), "2:142-252", "2:142-3:92", "juz 30" or "pages 50-60".
// Used by report.ts and analyze.ts, after --section.
import { AYAHS, INDEX, WORDS, arabicDigits, surahName } from './quran.ts';

/** Where each juz starts, from https://api.quran.com/api/v4/juzs */
const JUZ = ['1:1', '2:142', '2:253', '3:93', '4:24', '4:148', '5:82', '6:111', '7:88', '8:41', '9:93', '11:6', '12:53', '15:1', '17:1', '18:75', '21:1', '23:1', '25:21', '27:56', '29:46', '33:31', '36:28', '39:32', '41:47', '46:1', '51:31', '58:1', '67:1', '78:1'];
const POSITION = new Map(AYAHS.map((a, i) => [a, i]));
const pageOf = (ayah: string) => Number(WORDS[INDEX.get(`${ayah}:1`)!].line.split('/')[0]);

export interface Section { /** also the name of its files */ slug: string; has: (ayah: string) => boolean; title: (lang: 'ar' | 'en') => string }

export function sectionOf(text: string): Section {
  const input = text.trim().toLowerCase().replace(/[–—]/g, '-').replace(/\s*-\s*/g, '-').replace(/\s+/g, ' ').replace(/^surahs? (?=\d)/, '');
  const fail = () => new Error(`no such section: ${text}; write 7, 78-114, 2:142-252, 2:142-3:92, juz 30 or pages 50-60`);
  const make = (first: string | undefined, last: string | undefined, title: Section['title']): Section => {
    const a = POSITION.get(first ?? ''), b = POSITION.get(last ?? '');
    if (a === undefined || b === undefined || b < a) throw fail();
    return { slug: input.replace(/ /g, '-').replace(/:/g, '.'), has: (ayah) => { const i = POSITION.get(ayah); return i !== undefined && i >= a && i <= b; }, title };
  };
  const number = (n: string | number, lang: 'ar' | 'en') => (lang === 'ar' ? arabicDigits(n) : String(n)), last = (surah: number) => AYAHS.findLast((a) => a.startsWith(`${surah}:`));
  const span = (a: string, b: string, lang: 'ar' | 'en') => (a === b ? number(a, lang) : `${number(a, lang)}–${number(b, lang)}`);

  let m = /^(juz|pages?) (\d+)(?:-(\d+))?$/.exec(input);
  if (m) {
    const [, unit, from, to = from] = m;
    if (unit === 'juz') {
      if (+from < 1 || +to > 30) throw fail();
      return make(JUZ[+from - 1], +to === 30 ? AYAHS.at(-1) : AYAHS[POSITION.get(JUZ[+to])! - 1], (lang) => `${lang === 'ar' ? 'الجزء' : 'Juz'} ${span(from, to, lang)}`);
    }
    return make(AYAHS.find((a) => pageOf(a) >= +from), +to > 604 ? undefined : AYAHS.findLast((a) => pageOf(a) <= +to), (lang) => `${lang === 'ar' ? (from === to ? 'صفحة' : 'الصفحات') : from === to ? 'page' : 'pages'} ${span(from, to, lang)}`);
  }
  m = /^(\d+)(?:-(\d+))?$/.exec(input);
  if (m) {
    const [from, to] = [+m[1], +(m[2] ?? m[1])];
    return make(`${from}:1`, last(to), (lang) => (from === to ? surahName(from, lang) : `${surahName(from, lang)} ${lang === 'ar' ? 'إلى' : 'to'} ${surahName(to, lang)}`));
  }
  m = /^(\d+):(\d+)(?:-(?:(\d+):)?(\d+))?$/.exec(input);
  if (!m) throw fail();
  const [, s1, a1, s2 = s1, a2 = a1] = m;
  return make(`${s1}:${a1}`, `${s2}:${a2}`, (lang) => (s1 === s2 ? `${surahName(+s1, lang)} ${span(a1, a2, lang)}` : `${surahName(+s1, lang)} ${number(a1, lang)} ${lang === 'ar' ? 'إلى' : 'to'} ${surahName(+s2, lang)} ${number(a2, lang)}`));
}

/** Takes "--section <text>" out of the arguments; the text may be given without quotes. */
export function takeSection(argv: string[]): { section?: string; args: string[] } {
  const at = argv.indexOf('--section');
  return at < 0 ? { args: argv } : { section: argv.slice(at + 1).join(' '), args: argv.slice(0, at) };
}
