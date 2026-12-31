// What an ayah means, word for word from a published work on QuranEnc.com. The agent never writes a meaning itself.
// Their terms: the text stays unchanged, with the source and its version. Only the ayah's number is sent.
import { arabicDigits } from './quran.ts';
import type { CardSpec, Meaning, State } from './store.ts';

const SITE = 'https://quranenc.com', AT_ONCE = 8;
const WORKS: Record<State['lang'], { key: string; name: string }> = {
  ar: { key: 'arabic_moyassar', name: 'التفسير الميسر' },
  en: { key: 'english_saheeh', name: 'English Translation, Noor International Center' },
};
export type GetText = (url: string) => Promise<string>;
const get: GetText = async (url) => {
  const reply = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!reply.ok) throw new Error(`${new URL(url).hostname} answered ${reply.status}`);
  return reply.text();
};

export async function meanings(ayahs: string[], lang: State['lang'], from: GetText = get): Promise<Meaning[]> {
  const { key, name } = WORKS[lang];
  const page = await from(`${SITE}/${lang}/browse/${key}`), replies: string[] = [];
  // A page can need sixty ayahs, so not all at once.
  for (let i = 0; i < ayahs.length; i += AT_ONCE) replies.push(...await Promise.all(ayahs.slice(i, i + AT_ONCE).map((a) => from(`${SITE}/api/v1/translation/aya/${key}/${a.replace(':', '/')}`))));
  const version = page.match(/>\s*V(\d+\.\d+\.\d+)\s*</)?.[1];
  if (!version) throw new Error(`QuranEnc.com shows no version for ${name}`);
  return replies.map((reply, n) => {
    const { sura, aya, translation, footnotes } = (JSON.parse(reply) as { result: { sura: string; aya: string; translation: string; footnotes: string | null } }).result;
    if (`${sura}:${aya}` !== ayahs[n] || !translation?.trim()) throw new Error(`QuranEnc.com has no text for ${ayahs[n]}`);
    return { ayah: ayahs[n], text: translation, ...(footnotes?.trim() ? { footnotes } : {}), source: lang === 'ar' ? `${name}، QuranEnc.com، الإصدار ${version}` : `${name}, QuranEnc.com, version ${version}` };
  });
}

/** The cards with the meaning of each weak ayah. A card keeps what it has when the site can't be reached. */
export async function withMeanings(cards: CardSpec[], from: GetText = get): Promise<{ cards: CardSpec[]; failed?: string }> {
  const ayahsOf = (c: CardSpec) => [...new Set(c.weak.map((w) => w.split(':').slice(0, 2).join(':')))];
  try {
    const found = new Map<string, Meaning>();
    for (const lang of ['ar', 'en'] as const) {
      const ayahs = [...new Set(cards.filter((c) => c.lang === lang).flatMap(ayahsOf))];
      if (ayahs.length) for (const m of await meanings(ayahs, lang, from)) found.set(`${lang} ${m.ayah}`, m);
    }
    return { cards: cards.map((c) => ({ ...c, meaning: ayahsOf(c).map((a) => found.get(`${c.lang} ${a}`)!) })) };
  } catch (e) { return { cards, failed: (e as Error).message }; }
}

/** The closed part of a card. The ayah number only shows when there are two. */
export const meaningText = (all: Meaning[], lang: State['lang']) => [
  ...all.flatMap((m) => [`${all.length < 2 ? '' : lang === 'ar' ? `${arabicDigits(m.ayah.split(':')[1])}: ` : `Ayah ${m.ayah.split(':')[1]}: `}${m.text}`, ...(m.footnotes ? [`~ ${m.footnotes}`] : [])]),
  ...new Set(all.map((m) => `~ ${m.source}`)),
].join('\n');
