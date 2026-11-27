import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { Booking, BookingItem, Provider } from "../../shared/types";
import { TYPE_LABEL, formatKzt } from "../../shared/types";
import { addDays, api, fmtDate, isEmbed, useEngine, useServerEvents, type ChatTurn } from "../lib/api";
import { EngineBadge, Phone, Spinner, StatusDot } from "../components/ui";
import { translitName } from "../lib/translit";

const SUGGESTIONS: { zh: string; ru: string }[] = [
  {
    zh: "你好！我们4个人，从阿拉木图出发，想住2晚，想骑马去凯因迪湖，也想吃当地美食。",
    ru: "Здравствуйте! Нас 4, едем из Алматы, 2 ночи, хотим верхом к Кайынды и попробовать местную еду.",
  },
  {
    zh: "我们是一家三口，有一个6岁的孩子，想住毡房看星星，住1晚。",
    ru: "Мы семья из трёх, ребёнку 6 лет, хотим ночь в юрте и посмотреть на звёзды.",
  },
  {
    zh: "能不能再加一个会说中文的徒步向导？",
    ru: "Можно добавить гида для похода, который говорит по-китайски?",
  },
];

interface UiMsg {
  role: "tourist" | "qonaq";
  zh: string;
  ru?: string;
  unmet?: string;
}

/** Items that are part of the live trip (a declined item that was handed over is history). */
const live = (b: Booking) => b.items.filter((i) => !i.replacedBy);

export default function Trip() {
  const embed = isEmbed();
  const engine = useEngine();
  const [providers, setProviders] = useState<Provider[]>([]);
  const [msgs, setMsgs] = useState<UiMsg[]>([]);
  const [booking, setBooking] = useState<Booking | null>(null);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [bookingBusy, setBookingBusy] = useState(false);
  const [subs, setSubs] = useState(true);
  const [error, setError] = useState("");
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api.providers().then(setProviders).catch(() => {});
  }, []);

  const byId = useMemo(() => Object.fromEntries(providers.map((p) => [p.id, p])), [providers]);
  const swaps = booking ? booking.items.filter((i) => i.replaces) : [];
  const statusKey = booking ? booking.items.map((i) => i.status).join() + swaps.length : "";

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [msgs, loading, booking?.status, statusKey]);

  useServerEvents(() => {
    api.providers().then(setProviders).catch(() => {});
    if (booking?.status === "booked") {
      api.booking(booking.id).then((r) => setBooking(r.booking)).catch(() => {});
    }
  });

  async function send(text: string) {
    const t = text.trim();
    if (!t || loading) return;
    setError("");
    const next: UiMsg[] = [...msgs, { role: "tourist", zh: t }];
    setMsgs(next);
    setInput("");
    setLoading(true);
    try {
      const conversation: ChatTurn[] = next.map((m) => ({ role: m.role, text: m.zh }));
      const keepId = booking?.status === "draft" ? booking.id : undefined;
      const { booking: b } = await api.plan(conversation, keepId);
      setBooking(b);
      setMsgs([...next, { role: "qonaq", zh: b.replyZh, ru: b.replyRu, unmet: b.unmetZh }]);
    } catch (err) {
      setError("网络错误，请重试 · Ошибка сети, попробуйте ещё раз");
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  async function confirmBooking() {
    if (!booking) return;
    setBookingBusy(true);
    try {
      setBooking(await api.book(booking.id));
    } catch {
      setError("网络错误，请重试 · Ошибка сети, попробуйте ещё раз");
    } finally {
      setBookingBusy(false);
    }
  }

  const booked = booking?.status === "booked";
  const liveItems = booking ? live(booking) : [];
  const hostIds = Array.from(new Set(liveItems.map((i) => i.providerId)));
  const hostsConfirmed = hostIds.filter((pid) => liveItems.filter((i) => i.providerId === pid).every((i) => i.status === "confirmed")).length;
  const stranded = liveItems.filter((i) => i.status === "declined");
  const allConfirmed = booked && hostIds.length > 0 && hostsConfirmed === hostIds.length;

  return (
    <Phone embed={embed}>
      <div className="flex h-full flex-col bg-sand-50">
        {/* header */}
        <div className="flex items-center gap-3 bg-steppe-700 px-4 pb-3 pt-4 text-white">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/15 text-xl">🏔️</div>
          <div className="min-w-0 flex-1">
            <div className="font-display font-bold leading-tight">Qonaq · 萨特村</div>
            <div className="truncate text-xs text-steppe-100">一个村庄，一个酒店 · 科尔赛湖 / 凯因迪湖</div>
          </div>
          <button
            onClick={() => setSubs((s) => !s)}
            className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition ${subs ? "bg-white text-steppe-800" : "bg-white/15"}`}
            title="Русские субтитры для жюри"
          >
            RU
          </button>
        </div>

        {/* messages */}
        <div ref={scroller} className="flex-1 space-y-3 overflow-y-auto px-3 py-4">
          <Bubble side="left">
            <div>您好！我是Qonaq 👋 告诉我您的人数、天数和想做的事，我会帮您把萨特村当地家庭的住宿、骑马、家宴和接送一次安排好。</div>
            {subs && (
              <Sub>Здравствуйте! Я Qonaq. Напишите, сколько вас, на сколько дней и что хотите, и я соберу ночёвку, лошадей, ужин и трансфер у местных семей.</Sub>
            )}
          </Bubble>

          {msgs.map((m, i) =>
            m.role === "tourist" ? (
              <Bubble key={i} side="right">
                {m.zh}
              </Bubble>
            ) : (
              <Bubble key={i} side="left">
                <div>{m.zh}</div>
                {subs && m.ru && <Sub>{m.ru}</Sub>}
                {m.unmet && <div className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs leading-snug text-amber-900">ℹ️ {m.unmet}</div>}
              </Bubble>
            ),
          )}

          {loading && <PlanningSteps subs={subs} families={providers.length} />}

          {booking && !loading && booking.items.length > 0 && <PlanCard booking={booking} byId={byId} subs={subs} />}

          {booked &&
            swaps.map((s, k) => {
              const from = byId[s.replaces!];
              const to = byId[s.providerId];
              if (!from || !to) return null;
              return (
                <Bubble key={`swap${k}`} side="left">
                  <div>
                    🔄 {translitName(from.ownerName)}今天无法接待，Qonaq已自动为您换成<b>{to.title.zh}</b>，价格按新主人报价计算。
                  </div>
                  {subs && (
                    <Sub>
                      {from.ownerName} не может принять, Qonaq сам заменил на «{to.title.ru.replace(/[«»]/g, "")}», цена пересчитана.
                    </Sub>
                  )}
                </Bubble>
              );
            })}

          {booking && !loading && booking.items.length > 0 && (
            <div className="px-1">
              {!booked ? (
                <button
                  onClick={confirmBooking}
                  disabled={bookingBusy}
                  className="flex w-full flex-col items-center justify-center rounded-2xl bg-sun-500 py-2.5 text-stone-900 shadow-md transition hover:bg-sun-400 active:scale-[0.99] disabled:opacity-60"
                >
                  <span className="flex items-center gap-2 whitespace-nowrap text-base font-bold">
                    {bookingBusy ? <Spinner /> : "✅"} 立即预订 · <span className="tabular-nums">{formatKzt(booking.totalKzt)}</span>
                  </span>
                  {subs && <span className="text-[11px] font-semibold opacity-70">забронировать</span>}
                </button>
              ) : allConfirmed ? (
                <div className="animate-pop space-y-2 rounded-2xl bg-emerald-50 p-3 text-center ring-1 ring-emerald-200">
                  <div className="font-bold text-emerald-800">🎉 全部主人已确认！</div>
                  {subs && <Sub>Все хозяева подтвердили!</Sub>}
                  <Link to={`/pack/${booking.id}${embed ? "?embed" : ""}`} className="block rounded-xl bg-steppe-700 py-2.5 font-bold text-white">
                    📥 离线行程包 {subs && <span className="text-xs font-normal opacity-80">(офлайн-пакет)</span>}
                  </Link>
                </div>
              ) : (
                <div className="animate-pop rounded-2xl bg-white p-3 shadow-sm ring-1 ring-stone-100">
                  <div className="flex items-center justify-between text-sm font-semibold text-stone-800">
                    <span className="flex items-center gap-2">
                      <Spinner className="h-4 w-4 text-steppe-600" /> 等待主人确认
                    </span>
                    <span className="tabular-nums text-steppe-700">
                      {hostsConfirmed}/{hostIds.length}
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-stone-100">
                    <div className="h-full rounded-full bg-emerald-500 transition-all duration-500" style={{ width: `${(hostsConfirmed / Math.max(1, hostIds.length)) * 100}%` }} />
                  </div>
                  {subs && <Sub>Заказ отправлен {hostIds.length} хозяевам, ждём подтверждения</Sub>}
                  {stranded.length > 0 && (
                    <div className="mt-2 rounded-lg bg-rose-50 px-2.5 py-1.5 text-xs text-rose-800">
                      部分服务暂时无人接待，Qonaq协调员会联系您。{subs && " · Часть услуг некому принять, координатор свяжется с вами."}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {error && <div className="text-center text-xs text-rose-600">{error}</div>}
        </div>

        {/* suggestions + input */}
        <div className="border-t border-stone-200 bg-white px-3 pb-3 pt-2">
          {!booked && !loading && (
            <div className="-mx-1 mb-2 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
              {SUGGESTIONS.filter((_, i) => (msgs.length === 0 ? i < 2 : i === 2)).map((s) => (
                <button
                  key={s.zh}
                  onClick={() => send(s.zh)}
                  title={s.ru}
                  className="max-w-[260px] shrink-0 truncate rounded-full border border-steppe-200 bg-steppe-50 px-3 py-1.5 text-xs text-steppe-800 transition hover:bg-steppe-100"
                >
                  {s.zh}
                </button>
              ))}
            </div>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              send(input);
            }}
            className="flex items-center gap-2"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={booked ? "已预订 · забронировано" : "用中文写下您的需求…"}
              disabled={booked}
              className="min-w-0 flex-1 rounded-full border border-stone-300 bg-stone-50 px-4 py-2.5 text-sm outline-none transition focus:border-steppe-500 focus:bg-white disabled:opacity-60"
            />
            <button
              disabled={loading || !input.trim() || booked}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-steppe-700 text-white transition disabled:opacity-40"
              aria-label="Send"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden>
                <path d="M3.4 20.4 21 12 3.4 3.6l-.01 6.53L15 12 3.39 13.87z" />
              </svg>
            </button>
          </form>
          <div className="mt-1.5 flex justify-center">
            <EngineBadge engine={engine} />
          </div>
        </div>
      </div>
    </Phone>
  );
}

/** What the coordinator is doing while Claude plans (≈10–15 s), so the wait reads as work, not lag. */
function PlanningSteps({ subs, families }: { subs: boolean; families: number }) {
  const steps = [
    { at: 0, zh: "读懂您的需求", ru: "читаю запрос" },
    { at: 2500, zh: `查看村里${families || ""}户人家的空位`, ru: `проверяю ${families || ""} семей села` },
    { at: 6000, zh: "安排日程和路线", ru: "составляю расписание" },
    { at: 10000, zh: "核对价格，准备给主人的订单", ru: "сверяю цены и заказы хозяевам" },
  ];
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const t0 = Date.now();
    const id = setInterval(() => setElapsed(Date.now() - t0), 250);
    return () => clearInterval(id);
  }, []);
  const current = steps.filter((s) => elapsed >= s.at).length - 1;
  return (
    <Bubble side="left">
      <ul className="space-y-1.5" aria-live="polite">
        {steps.slice(0, current + 1).map((s, i) => (
          <li key={i} className="animate-pop flex items-center gap-2">
            {i < current ? (
              <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-steppe-600 text-[10px] font-bold text-white">✓</span>
            ) : (
              <span className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-steppe-100 border-t-steppe-600" aria-hidden />
            )}
            <span className={i < current ? "text-stone-400" : "text-stone-700"}>
              {s.zh}
              {subs && <span className="ml-1 text-xs italic text-stone-400">· {s.ru}</span>}
            </span>
          </li>
        ))}
      </ul>
    </Bubble>
  );
}

function TypingDots() {
  return (
    <span className="flex gap-1" aria-hidden>
      {[0, 1, 2].map((i) => (
        <span key={i} className="h-1.5 w-1.5 animate-bounce rounded-full bg-steppe-500" style={{ animationDelay: `${i * 120}ms` }} />
      ))}
    </span>
  );
}

function Bubble({ side, children }: { side: "left" | "right"; children: React.ReactNode }) {
  return (
    <div className={`flex ${side === "right" ? "justify-end" : "justify-start"}`}>
      <div
        className={`animate-pop max-w-[86%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed shadow-sm ${
          side === "right" ? "rounded-br-md bg-steppe-700 text-white" : "rounded-bl-md bg-white text-stone-800"
        }`}
      >
        {children}
      </div>
    </div>
  );
}

function Sub({ children }: { children: React.ReactNode }) {
  return <div className="mt-1.5 border-t border-stone-100 pt-1.5 text-[12px] italic leading-snug text-stone-500">{children}</div>;
}

function PlanCard({ booking, byId, subs }: { booking: Booking; byId: Record<string, Provider>; subs: boolean }) {
  const items = live(booking);
  const days = Array.from(new Set(items.map((i) => i.day))).sort((a, b) => a - b);
  const families = new Set(items.map((i) => i.providerId)).size;
  return (
    <div className="animate-pop overflow-hidden rounded-2xl border border-steppe-200 bg-white shadow-md">
      <div className="bg-gradient-to-r from-steppe-700 to-steppe-600 px-4 py-3 text-white">
        <div className="text-[11px] uppercase tracking-wider text-steppe-100">您的行程 {subs && "· ваш пакет"}</div>
        <div className="font-display font-bold">
          {fmtDate(booking.dateFrom, "zh-CN")} – {fmtDate(addDays(booking.dateFrom, booking.nights), "zh-CN")}
        </div>
        <div className="text-xs text-steppe-100">
          {booking.partySize}位 · {booking.nights}晚 · {families}个当地家庭 {subs && `· ${families} семьи`}
        </div>
      </div>
      <div className="divide-y divide-stone-100">
        {days.map((d) => (
          <div key={d} className="px-4 py-2">
            <div className="py-1 text-[11px] font-bold uppercase tracking-wider text-stone-400">
              第{d}天 {subs && `· день ${d}`}
            </div>
            {items
              .filter((i) => i.day === d)
              .map((i, k) => (
                <PlanRow key={k} item={i} p={byId[i.providerId]} booked={booking.status === "booked"} subs={subs} />
              ))}
          </div>
        ))}
      </div>
      <div className="flex items-center justify-between bg-sand-100 px-4 py-2.5">
        <span className="text-sm text-stone-600">合计 {subs && "· итого"}</span>
        <span className="font-display text-lg font-extrabold tabular-nums text-steppe-800">{formatKzt(booking.totalKzt)}</span>
      </div>
      <div className="px-4 pb-3 pt-1 text-[11px] leading-snug text-stone-500">💳 Alipay+ · 微信支付 (Kaspi QR · Halyk) · 价格按主人报价计算</div>
    </div>
  );
}

function PlanRow({ item, p, booked, subs }: { item: BookingItem; p?: Provider; booked: boolean; subs: boolean }) {
  return (
    <div className={`flex items-start gap-2.5 py-1.5 ${item.replaces ? "animate-pop" : ""}`}>
      <div className="w-10 shrink-0 pt-0.5 text-xs font-semibold tabular-nums text-stone-500">{item.time}</div>
      <div className="w-6 shrink-0 text-lg leading-none">{p?.emoji ?? "•"}</div>
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold leading-snug text-stone-900">{item.titleZh}</div>
        <div className="text-xs text-stone-500">
          {p ? `主人 ${translitName(p.ownerName)}` : ""}
          {subs && p ? ` · ${TYPE_LABEL[p.type].ru.toLowerCase()}` : ""}
          {item.replaces && <span className="ml-1 rounded bg-sky-100 px-1 text-[10px] font-bold text-sky-800">替换</span>}
        </div>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <span className="text-xs font-bold tabular-nums text-stone-700">{formatKzt(item.priceKzt)}</span>
        {booked && <StatusDot status={item.status} />}
      </div>
    </div>
  );
}
