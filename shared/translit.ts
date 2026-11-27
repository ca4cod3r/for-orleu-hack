const TRANSLIT: Record<string, string> = {
  а: "a", ә: "ä", б: "b", в: "v", г: "g", ғ: "gh", д: "d", е: "e", ё: "yo", ж: "zh", з: "z", и: "i", й: "y", і: "i",
  к: "k", қ: "q", л: "l", м: "m", н: "n", ң: "ng", о: "o", ө: "ö", п: "p", р: "r", с: "s", т: "t", у: "u", ұ: "u",
  ү: "ü", ф: "f", х: "kh", һ: "h", ц: "ts", ч: "ch", ш: "sh", щ: "sch", ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya",
};

/** Kazakh/Russian Cyrillic → Latin, so Chinese and English readers can read host names. */
export function translitName(s: string) {
  return [...s]
    .map((ch) => {
      const lo = ch.toLowerCase();
      const t = TRANSLIT[lo];
      if (t === undefined) return ch;
      return ch === lo ? t : t.charAt(0).toUpperCase() + t.slice(1);
    })
    .join("");
}
