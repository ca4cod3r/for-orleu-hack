import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import type { Booking, BookingItem, Provider } from "../../shared/types";
import { formatKzt } from "../../shared/types";
import { addDays, api, chime, fmtDate, isEmbed, useServerEvents } from "../lib/api";
import { useTelegram } from "../lib/useTelegram";
import { Phone, ProviderCard } from "../components/ui";

type HL = "kk" | "ru";

const T = {
  kk: {
    online: "Qonaq арқылы",
    welcome: (n: string) => `Сәлем, ${n}! Сіздің карточкаңыз қытай туристеріне 4 тілде көрсетіліп тұр. Жаңа тапсырыстар осында келеді.`,
    newOrder: "Жаңа тапсырыс",
    guests: (n: number, who: string) => `Қытайдан ${n} қонақ (${who})`,
    nights: (n: number) => `${n} түн`,
    accept: "✅ Қабылдау",
    decline: "Бас тарту",
    accepted: "Сіз қабылдадыңыз ✅ Турист хабарландыру алды.",
    declined: "Сіз бас тарттыңыз. Qonaq басқа хозяин іздейді.",
    handedOver: "Сіз бас тарттыңыз. Qonaq тапсырысты басқа хозяинге берді.",
    urgent: "Шұғыл ауыстыру",
    urgentNote: "Басқа хозяин бас тартты, тапсырыс сізге келді.",
    guestsWord: "қонақ",
    empty: "Әзірге тапсырыс жоқ",
    card: "Туристер көретін карточка",
    pay: "Төлем",
    day: (d: number) => `${d}-күн`,
    tg: "📲 Telegram-ға қосу",
    tgOn: "✓ Telegram қосылған",
    tgRelink: "қайта қосу",
  },
  ru: {
    online: "через Qonaq",
    welcome: (n: string) => `Здравствуйте, ${n}! Ваша карточка показывается китайским туристам на 4 языках. Новые заказы будут приходить сюда.`,
    newOrder: "Новый заказ",
    guests: (n: number, who: string) => `${n} гостя(ей) из Китая (${who})`,
    nights: (n: number) => `${n} ноч.`,
    accept: "✅ Принять",
    decline: "Отказаться",
    accepted: "Вы приняли заказ ✅ Турист получил уведомление.",
    declined: "Вы отказались. Qonaq подберёт другого хозяина.",
    handedOver: "Вы отказались. Qonaq передал заказ другому хозяину.",
    urgent: "Срочная замена",
    urgentNote: "Другой хозяин отказался, заказ передан вам.",
    guestsWord: "гостей",
    empty: "Пока заказов нет",
    card: "Карточка, которую видят туристы",
    pay: "Оплата",
    day: (d: number) => `день ${d}`,
    tg: "📲 Получать в Telegram",
    tgOn: "✓ Telegram подключён",
    tgRelink: "перепривязать",
  },
};

export default function HostInbox() {
  const { id = "" } = useParams();
  const embed = isEmbed();
  const [p, setP] = useState<Provider | null>(null);
  const [orders, setOrders] = useState<{ booking: Booking; items: BookingItem[] }[]>([]);
  const [lang, setLang] = useState<HL>("kk");
  const [showCard, setShowCard] = useState(false);
  const [flash, setFlash] = useState(false);
  const [missing, setMissing] = useState(false);
  const count = useRef<number | null>(null);
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api
      .provider(id)
      .then((x) => {
        setP(x);
        setLang(x.hostLang);
      })
      .catch(() => setMissing(true));
  }, [id]);

  const load = useCallback(() => {
    api
      .hostOrders(id)
      .then((o) => {
        if (count.current !== null && o.length > count.current) {
          chime();
          setFlash(true);
          setTimeout(() => setFlash(false), 1600);
        }
        count.current = o.length;
        setOrders(o);
      })
      .catch(() => {});
  }, [id]);

  useEffect(load, [load]);
  useServerEvents(() => {
    load();
    api.provider(id).then(setP).catch(() => {});
  });
  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [orders.length]);

  const tg = useTelegram();
  const t = T[lang];
  const locale = lang === "kk" ? "kk-KZ" : "ru-RU";

  async function respond(bookingId: string, status: "confirmed" | "declined") {
    await api.setStatus(bookingId, id, status);
    load();
  }

  return (
    <Phone embed={embed}>
      <div className={`flex h-full flex-col bg-wa-bg transition ${flash ? "ring-4 ring-inset ring-emerald-400" : ""}`}>
        <div className="flex items-center gap-3 bg-wa-head px-3 pb-2.5 pt-3.5 text-white">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-white/20 text-lg">{p?.emoji ?? "🏡"}</div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[15px] font-semibold leading-tight">{p ? p.ownerName : "…"}</div>
            <div className="truncate text-[11px] text-white/70">
              {t.online} · {p?.title[lang]}
            </div>
          </div>
          <div className="flex overflow-hidden rounded-full bg-white/15 text-[11px] font-bold">
            {(["kk", "ru"] as HL[]).map((l) => (
              <button key={l} onClick={() => setLang(l)} className={`px-2 py-1 ${lang === l ? "bg-white text-wa-head" : ""}`}>
                {l.toUpperCase()}
              </button>
            ))}
          </div>
        </div>

        <div ref={scroller} className="flex-1 space-y-2 overflow-y-auto px-2.5 py-3 ornament">
          {p && (
            <Msg>
              <div className="text-[13px]">🤖 {t.welcome(p.ownerName)}</div>
              <button onClick={() => setShowCard((s) => !s)} className="mt-1 text-[12px] font-semibold text-wa-head underline">
                {t.card} {showCard ? "▲" : "▼"}
              </button>
              {tg?.enabled && (
                <div className="mt-1.5">
                  {p.telegramLinked ? (
                    <span className="text-[12px] font-semibold text-sky-700">
                      {t.tgOn} ·{" "}
                      <a href={`https://t.me/${tg.username}?start=${p.id}`} target="_blank" rel="noreferrer" className="font-normal underline">
                        {t.tgRelink}
                      </a>
                    </span>
                  ) : (
                    <a
                      href={`https://t.me/${tg.username}?start=${p.id}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-block rounded-full bg-sky-500 px-3 py-1 text-[12px] font-bold text-white"
                    >
                      {t.tg}
                    </a>
                  )}
                </div>
              )}
              {showCard && (
                <div className="mt-2 space-y-2">
                  <ProviderCard p={p} lang="zh" compact />
                </div>
              )}
            </Msg>
          )}

          {missing && <div className="py-6 text-center text-xs text-stone-500">Хозяин не найден / Хозяин табылмады</div>}
          {!missing && orders.length === 0 && <div className="py-6 text-center text-xs text-stone-500">{t.empty}</div>}

          {orders.map(({ booking: b, items }) => {
            const status = items[0]?.status ?? "pending";
            const handedOver = items.some((i) => i.replacedBy);
            const isSwap = items.some((i) => i.replaces);
            const total = items.reduce((s, i) => s + i.priceKzt, 0);
            return (
              <Msg key={b.id} highlight={status === "pending"}>
                <div className="mb-1 flex flex-wrap items-center gap-1.5 text-[12px] font-bold uppercase tracking-wide text-emerald-700">
                  🔔 {t.newOrder} · Qonaq
                  {isSwap && <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] text-amber-800">⚡ {t.urgent}</span>}
                </div>
                {isSwap && status === "pending" && <div className="mb-1 text-[12px] text-amber-800">{t.urgentNote}</div>}
                <div className="space-y-1 text-[13.5px] leading-snug text-stone-800">
                  <div>👥 {t.guests(b.partySize, b.touristName)}</div>
                  {items.map((i, k) => (
                    <div key={k}>
                      <div>
                        📅 {fmtDate(addDays(b.dateFrom, i.day - 1), locale)}, {i.time} · {t.day(i.day)}
                        {p?.unit === "night" ? ` · ${t.nights(i.qty)}` : ""}
                      </div>
                      <div className="rounded-md bg-stone-50 px-2 py-1 text-[13px]">📝 {lang === "kk" ? i.noteKk : i.noteRu}</div>
                    </div>
                  ))}
                  <div className="font-bold">💰 {formatKzt(total)}</div>
                </div>
                {status === "pending" ? (
                  <div className="mt-2 grid grid-cols-2 gap-1.5">
                    <button
                      onClick={() => respond(b.id, "confirmed")}
                      className="rounded-lg bg-emerald-600 py-2 text-[13px] font-bold text-white active:scale-95"
                    >
                      {t.accept}
                    </button>
                    <button
                      onClick={() => respond(b.id, "declined")}
                      className="rounded-lg bg-stone-100 py-2 text-[13px] font-semibold text-stone-700 active:scale-95"
                    >
                      {t.decline}
                    </button>
                  </div>
                ) : (
                  <div className={`mt-2 text-[12.5px] font-semibold ${status === "confirmed" ? "text-emerald-700" : "text-rose-700"}`}>
                    {status === "confirmed" ? t.accepted : handedOver ? t.handedOver : t.declined}
                  </div>
                )}
              </Msg>
            );
          })}
        </div>
      </div>
    </Phone>
  );
}

function Msg({ children, highlight }: { children: React.ReactNode; highlight?: boolean }) {
  return (
    <div className="flex justify-start">
      <div className={`animate-pop max-w-[92%] rounded-lg rounded-tl-none bg-white px-3 py-2 shadow-sm ${highlight ? "ring-2 ring-emerald-300" : ""}`}>
        {children}
      </div>
    </div>
  );
}
