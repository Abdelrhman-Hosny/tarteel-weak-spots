// Rebuilds quran/quran.json from the public Quran.com API. People using the repo never need this: the file is included.
// Run: node engine/build-quran.ts
// Shape: { surahs: [[arabic name, english name], ...], ayahs: { "6:121": [[mushaf spelling, page, line, modern spelling], ...] } }.
// The last word of each ayah is its number. Tarteel counts words by the modern spelling, where one mushaf word can be two
// ("يَـٰٓأَيُّهَا" is "يَا أَيُّهَا"), so the modern spelling is what turns a Tarteel word number into a mushaf word (engine/quran.ts).
import { writeFileSync } from 'node:fs';

const API = 'https://api.quran.com/api/v4';
const PARALLEL = 8;
const get = async (path: string): Promise<any> => {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(API + path).catch(() => null);
    if (res?.ok) return res.json();
    if (attempt === 5) throw new Error(`Failed: ${path} (${res?.status ?? 'no answer'})`);
    await new Promise((r) => setTimeout(r, attempt * 1000));
  }
};

const { chapters } = await get('/chapters?language=en');
const surahs = chapters.map((c: any) => [c.name_arabic, c.name_simple]);
const paths: string[] = chapters.flatMap((c: any) =>
  Array.from({ length: Math.ceil(c.verses_count / 50) }, (_, i) =>
    `/verses/by_chapter/${c.id}?words=true&mushaf=1&per_page=50&page=${i + 1}&word_fields=text_uthmani,text_imlaei,line_number,page_number`),
);
const results: any[] = new Array(paths.length);
let next = 0;
await Promise.all(Array.from({ length: PARALLEL }, async () => {
  while (next < paths.length) {
    const i = next++;
    results[i] = await get(paths[i]);
  }
}));
const ayahs: Record<string, [string, number, number, string][]> = {};
for (const r of results) for (const v of r.verses) {
  ayahs[v.verse_key] = v.words.map((w: any) => [w.text_uthmani.trim(), w.page_number, w.line_number, (w.text_imlaei ?? '').trim()]);
}
const count = Object.keys(ayahs).length;
if (count !== 6236) throw new Error(`Expected 6236 ayahs, got ${count}`);
writeFileSync(new URL('../quran/quran.json', import.meta.url), JSON.stringify({ surahs, ayahs }));
console.log(`Saved ${count} ayahs`);
