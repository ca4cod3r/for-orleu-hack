import { useEffect, useState } from "react";
import type { Lang, Provider } from "../../shared/types";
import { api, useServerEvents } from "../lib/api";
import { Logo, ProviderCard } from "../components/ui";

export default function Catalog() {
  const [list, setList] = useState<Provider[]>([]);
  const [lang, setLang] = useState<Lang>("zh");
  const load = () => api.providers().then(setList).catch(() => {});
  useEffect(() => {
    load();
  }, []);
  useServerEvents(() => load(), 2000);

  return (
    <div className="min-h-full bg-sand-50 p-4 md:p-8">
      <div className="mx-auto max-w-6xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Logo />
            <div>
              <h1 className="text-xl font-extrabold">Село Саты — один отель</h1>
              <p className="text-sm text-stone-500">{list.length} местных поставщиков · так их видит турист</p>
            </div>
          </div>
          <div className="flex gap-1 rounded-full bg-white p-1 text-xs font-bold shadow-sm">
            {(["zh", "en", "ru", "kk"] as Lang[]).map((l) => (
              <button key={l} onClick={() => setLang(l)} className={`rounded-full px-3 py-1.5 ${lang === l ? "bg-steppe-700 text-white" : "text-stone-500"}`}>
                {l === "zh" ? "中文" : l.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[...list].reverse().map((p) => (
            <ProviderCard key={p.id} p={p} lang={lang} />
          ))}
        </div>
        <p className="text-center text-xs text-stone-400">Демо-данные: люди и бизнесы вымышленные.</p>
      </div>
    </div>
  );
}
