import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { Lang, Provider } from "../../shared/types";
import { api, isEmbed, useEngine, type ListingDraft } from "../lib/api";
import { EngineBadge, Phone, ProviderCard, Spinner } from "../components/ui";

type HL = "kk" | "ru";

const SAMPLES: Record<HL, string> = {
  kk: "Сәлеметсіз бе! Менің атым Айжан. Саты ауылында үйім бар, екі бөлме, төрт адам сыяды. Монша бар, таңертең бауырсақ пен шай беремін. Бір түні жиырма бес мың теңге, яғни 25 мың.",
  ru: "Здравствуйте, меня зовут Нурлан. У меня в Саты пять лошадей, вожу туристов к озеру Кайынды, это часа три. Шлемы есть, новичков тоже беру. 12 тысяч тенге с человека.",
};

const UI = {
  kk: {
    title: "Qonaq-қа қосылу",
    lead: "Өзіңіз туралы дауыспен айтыңыз: не ұсынасыз, қанша адам сыяды, бағасы қанша. Qonaq қалғанын өзі жасайды.",
    talk: "Басып, сөйлеңіз",
    stop: "Тоқтату",
    sample: "Мысал",
    placeholder: "Немесе осында жазыңыз…",
    make: "Карточка жасау",
    publish: "Жариялау",
    done: "Дайын! Карточка 4 тілде жарияланды.",
    inbox: "Тапсырыстарды ашу",
    price: "Бағасы, ₸",
    cap: "Адам саны",
    noSpeech: "Бұл браузерде дауыс тану жоқ — мәтінмен жазыңыз (Chrome ұсынамыз).",
    steps: ["Сөзді түсінемін", "4 тілге аударамын: 中文 · EN · RU · KK", "Xiaohongshu постын жазамын"],
  },
  ru: {
    title: "Подключиться к Qonaq",
    lead: "Расскажите голосом: что предлагаете, на сколько человек, сколько стоит. Остальное Qonaq сделает сам.",
    talk: "Нажмите и говорите",
    stop: "Стоп",
    sample: "Пример",
    placeholder: "Или напишите здесь…",
    make: "Создать карточку",
    publish: "Опубликовать",
    done: "Готово! Карточка опубликована на 4 языках.",
    inbox: "Открыть заказы",
    price: "Цена, ₸",
    cap: "Человек",
    noSpeech: "В этом браузере нет распознавания речи — напишите текстом (лучше Chrome).",
    steps: ["Разбираю сообщение", "Перевожу на 4 языка: 中文 · EN · RU · KK", "Пишу пост для Xiaohongshu"],
  },
};

/* Minimal Web Speech API typing */
interface SpeechRec {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
}
function getRecognizer(): (new () => SpeechRec) | null {
  const w = window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export default function HostNew() {
  const embed = isEmbed();
  const engine = useEngine();
  const [lang, setLang] = useState<HL>("kk");
  const [text, setText] = useState("");
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [draft, setDraft] = useState<ListingDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [published, setPublished] = useState<Provider | null>(null);
  const [view, setView] = useState<Lang>("zh");
  const [err, setErr] = useState("");
  const rec = useRef<SpeechRec | null>(null);
  const typer = useRef<ReturnType<typeof setInterval> | null>(null);
  const [step, setStep] = useState(-1);
  const ui = UI[lang];

  useEffect(
    () => () => {
      rec.current?.stop();
      if (typer.current) clearInterval(typer.current);
    },
    [],
  );

  /** Type the sample out like live dictation — reads better on stage than an instant paste. */
  function playSample() {
    if (typer.current) clearInterval(typer.current);
    const full = SAMPLES[lang];
    let i = 0;
    setText("");
    typer.current = setInterval(() => {
      i += 3;
      setText(full.slice(0, i));
      if (i >= full.length && typer.current) {
        clearInterval(typer.current);
        typer.current = null;
      }
    }, 18);
  }

  function toggleMic() {
    if (listening) {
      rec.current?.stop();
      return;
    }
    const R = getRecognizer();
    if (!R) {
      setErr(ui.noSpeech);
      return;
    }
    setErr("");
    const r = new R();
    r.lang = lang === "kk" ? "kk-KZ" : "ru-RU";
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (e) => {
      let fin = "";
      let mid = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) fin += res[0].transcript + " ";
        else mid += res[0].transcript;
      }
      if (fin) setText((t) => (t + " " + fin).trim());
      setInterim(mid);
    };
    r.onerror = (e) => {
      if (e.error !== "no-speech" && e.error !== "aborted") setErr(`${ui.noSpeech} (${e.error})`);
    };
    r.onend = () => {
      setListening(false);
      setInterim("");
    };
    rec.current = r;
    r.start();
    setListening(true);
  }

  async function make() {
    if (text.trim().length < 5) return;
    rec.current?.stop();
    if (typer.current) {
      clearInterval(typer.current);
      typer.current = null;
    }
    setBusy(true);
    setErr("");
    setStep(0);
    // Walk the visible steps while the request runs; never finish faster than the animation.
    // Claude takes ~10 s here, the demo engine is instant, so pace the steps to match.
    const ticker = setInterval(() => setStep((s) => Math.min(s + 1, 2)), engine === "claude" ? 3500 : 550);
    const minWait = new Promise((r) => setTimeout(r, 1700));
    try {
      const [{ draft }] = await Promise.all([api.draftListing(text, lang), minWait]);
      setDraft(draft);
      setView("zh");
    } catch (e) {
      setErr(String((e as Error).message));
    } finally {
      clearInterval(ticker);
      setStep(-1);
      setBusy(false);
    }
  }

  async function publish() {
    if (!draft) return;
    setBusy(true);
    try {
      setPublished(await api.publish(draft));
    } finally {
      setBusy(false);
    }
  }

  const preview: Provider | null = draft ? { ...draft, id: "draft", phone: "", createdAt: "" } : null;

  return (
    <Phone embed={embed}>
      <div className="flex h-full flex-col bg-white">
        <div className="flex items-center justify-between bg-wa-head px-4 pb-3 pt-4 text-white">
          <div>
            <div className="font-bold">{ui.title}</div>
            <div className="text-[11px] text-white/70">Qonaq · Саты</div>
          </div>
          <div className="flex overflow-hidden rounded-full bg-white/15 text-[11px] font-bold">
            {(["kk", "ru"] as HL[]).map((l) => (
              <button
                key={l}
                onClick={() => {
                  setLang(l);
                  setDraft(null);
                  setPublished(null);
                }}
                className={`px-2.5 py-1 ${lang === l ? "bg-white text-wa-head" : ""}`}
              >
                {l.toUpperCase()}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {!draft && (
            <>
              {!busy && <p className="text-sm text-stone-600">{ui.lead}</p>}
              <div className={`flex flex-col items-center gap-2 py-2 ${busy ? "hidden" : ""}`}>
                <button
                  onClick={toggleMic}
                  className={`flex h-24 w-24 items-center justify-center rounded-full text-4xl text-white shadow-lg transition ${
                    listening ? "animate-ring bg-rose-500" : "bg-emerald-600 hover:bg-emerald-700"
                  }`}
                  aria-label={ui.talk}
                >
                  {listening ? "■" : "🎙️"}
                </button>
                <div className="text-sm font-semibold text-stone-700">{listening ? ui.stop : ui.talk}</div>
              </div>
              <textarea
                value={text + (interim ? " " + interim : "")}
                onChange={(e) => setText(e.target.value)}
                rows={5}
                placeholder={ui.placeholder}
                className="w-full rounded-xl border border-stone-300 bg-stone-50 p-3 text-sm outline-none focus:border-emerald-500"
              />
              <div className="flex gap-2">
                <button onClick={playSample} disabled={busy} className="rounded-xl border border-stone-300 px-3 py-2.5 text-sm text-stone-700 transition hover:bg-stone-50">
                  {ui.sample}
                </button>
                <button
                  onClick={make}
                  disabled={busy || text.trim().length < 5}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 py-2.5 font-bold text-white disabled:opacity-40"
                >
                  {busy && <Spinner />} ✨ {ui.make}
                </button>
              </div>
            </>
          )}

          {busy && step >= 0 && (
            <div className="animate-pop space-y-2 rounded-xl bg-emerald-50 p-3">
              {ui.steps.map((label, i) => (
                <div key={label} className={`flex items-center gap-2 text-sm transition ${i <= step ? "text-emerald-900" : "text-emerald-900/35"}`}>
                  {i < step ? <span>✅</span> : i === step ? <Spinner className="h-4 w-4 text-emerald-600" /> : <span className="opacity-40">○</span>}
                  {label}
                </div>
              ))}
            </div>
          )}

          {preview && (
            <div className="animate-pop space-y-3">
              <div className="flex gap-1 rounded-full bg-stone-100 p-1 text-xs font-bold">
                {(["zh", "en", "ru", "kk"] as Lang[]).map((l) => (
                  <button key={l} onClick={() => setView(l)} className={`flex-1 rounded-full py-1.5 ${view === l ? "bg-white shadow" : "text-stone-500"}`}>
                    {l === "zh" ? "中文" : l.toUpperCase()}
                  </button>
                ))}
              </div>
              <ProviderCard p={preview} lang={view} />

              {!published && (
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-xs text-stone-500">
                    {ui.price}
                    <input
                      type="number"
                      value={draft!.priceKzt}
                      onChange={(e) => setDraft({ ...draft!, priceKzt: Number(e.target.value) })}
                      className="mt-1 w-full rounded-lg border border-stone-300 px-2 py-1.5 text-sm text-stone-900"
                    />
                  </label>
                  <label className="text-xs text-stone-500">
                    {ui.cap}
                    <input
                      type="number"
                      value={draft!.capacity}
                      onChange={(e) => setDraft({ ...draft!, capacity: Number(e.target.value) })}
                      className="mt-1 w-full rounded-lg border border-stone-300 px-2 py-1.5 text-sm text-stone-900"
                    />
                  </label>
                </div>
              )}

              <XhsPost text={preview.xhsPost} emoji={preview.emoji} />

              {!published ? (
                <div className="flex gap-2">
                  <button onClick={() => setDraft(null)} className="rounded-xl border border-stone-300 px-3 py-2.5 text-sm">
                    ←
                  </button>
                  <button
                    onClick={publish}
                    disabled={busy}
                    className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 py-2.5 font-bold text-white disabled:opacity-50"
                  >
                    {busy && <Spinner />} 🚀 {ui.publish}
                  </button>
                </div>
              ) : (
                <div className="animate-pop space-y-2 rounded-xl bg-emerald-50 p-3 text-center">
                  <div className="font-bold text-emerald-800">{ui.done}</div>
                  <Link to={`/host/${published.id}${embed ? "?embed" : ""}`} className="block rounded-lg bg-emerald-600 py-2 font-bold text-white">
                    {ui.inbox} →
                  </Link>
                </div>
              )}
            </div>
          )}

          {err && <div className="rounded-lg bg-rose-50 p-2 text-xs text-rose-700">{err}</div>}
        </div>
        <div className="flex justify-center pb-2">
          <EngineBadge engine={engine} />
        </div>
      </div>
    </Phone>
  );
}

function XhsPost({ text, emoji }: { text: string; emoji: string }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-rose-100 bg-white shadow-sm">
      <div className="flex items-center gap-2 bg-[#ff2442] px-3 py-1.5 text-xs font-bold text-white">
        <span>小红书</span>
        <span className="font-normal opacity-80">Xiaohongshu · пост готов</span>
      </div>
      <div className="flex gap-3 p-3">
        <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-sky-200 to-emerald-200 text-3xl">{emoji}</div>
        <pre className="whitespace-pre-wrap font-sans text-[12.5px] leading-relaxed text-stone-800">{text}</pre>
      </div>
    </div>
  );
}
