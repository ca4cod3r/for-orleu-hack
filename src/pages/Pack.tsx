import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import type { Booking, Provider } from "../../shared/types";
import { formatKzt } from "../../shared/types";
import { addDays, api, fmtDate, isEmbed, useOnline } from "../lib/api";
import { Phone } from "../components/ui";
import { translitName } from "../lib/translit";

const PHRASES: { zh: string; kk: string; ru: string }[] = [
  { zh: "你好！", kk: "Сәлеметсіз бе!", ru: "Здравствуйте!" },
  { zh: "谢谢！", kk: "Рахмет!", ru: "Спасибо!" },
  { zh: "我预订了Qonaq的行程", kk: "Мен Qonaq арқылы брондадым", ru: "У меня бронь через Qonaq" },
  { zh: "厕所在哪里？", kk: "Дәретхана қайда?", ru: "Где туалет?" },
  { zh: "我不吃猪肉 / 我吃素", kk: "Мен шошқа етін жемеймін / ет жемеймін", ru: "Я не ем свинину / я вегетарианец" },
  { zh: "多少钱？", kk: "Қанша тұрады?", ru: "Сколько стоит?" },
  { zh: "请帮我叫车", kk: "Маған көлік шақырып беріңізші", ru: "Пожалуйста, вызовите мне машину" },
  { zh: "我需要帮助！", kk: "Маған көмек керек!", ru: "Мне нужна помощь!" },
];

interface Saved {
  booking: Booking;
  providers: Provider[];
  savedAt: string;
}

export default function Pack() {
  const { id = "" } = useParams();
  const embed = isEmbed();
  const online = useOnline();
  const [data, setData] = useState<Saved | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const [show, setShow] = useState<(typeof PHRASES)[number] | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    const key = `qonaq-pack:${id}`;
    api
      .booking(id)
      .then((r) => {
        const saved: Saved = { ...r, savedAt: new Date().toISOString() };
        try {
          localStorage.setItem(key, JSON.stringify(saved));
        } catch {
          /* storage unavailable */
        }
        setData(saved);
        setFromCache(false);
      })
      .catch(() => {
        try {
          const raw = localStorage.getItem(key);
          if (raw) {
            setData(JSON.parse(raw));
            setFromCache(true);
          } else setMissing(true);
        } catch {
          /* storage unavailable */
        }
      });
  }, [id]);

  function speak(text: string) {
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = "ru-RU";
      u.rate = 0.9;
      speechSynthesis.cancel();
      speechSynthesis.speak(u);
    } catch {
      /* no TTS */
    }
  }

  const byId = Object.fromEntries((data?.providers ?? []).map((p) => [p.id, p]));
  const b = data?.booking;

  return (
    <Phone embed={embed}>
      <div className="flex h-full flex-col bg-sand-50">
        <div className="bg-gradient-to-br from-steppe-800 to-steppe-600 px-4 pb-4 pt-4 text-white">
          <div className="flex items-center justify-between">
            {embed ? (
              <Link to="/trip?embed" className="text-sm text-white/80">
                ← 返回
              </Link>
            ) : (
              <span className="text-sm font-bold">Qonaq</span>
            )}
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${online && !fromCache ? "bg-emerald-400/30" : "bg-amber-400 text-stone-900"}`}
            >
              {online && !fromCache ? "● 在线 · онлайн" : "✈ 离线可用 · офлайн"}
            </span>
          </div>
          <div className="mt-3 text-xs uppercase tracking-wider text-steppe-100">离线行程包 · офлайн-пакет</div>
          {b && (
            <>
              <div className="text-xl font-extrabold">
                萨特村 · {b.partySize}位 · {b.nights}晚
              </div>
              <div className="text-sm text-steppe-100">
                {fmtDate(b.dateFrom, "zh-CN")} – {fmtDate(addDays(b.dateFrom, b.nights), "zh-CN")}
              </div>
            </>
          )}
          <div className="mt-2 text-[11px] text-steppe-100">科尔赛湖没有稳定信号——这页已保存在手机里，没有网络也能打开。</div>
        </div>

        {!b ? (
          <div className="p-6 text-center text-sm text-stone-500">
            {missing ? "未找到行程包，请联网后重新打开 · Пакет не найден, откройте его один раз с интернетом" : "加载中… / Загрузка…"}
          </div>
        ) : (
          <div className="flex-1 space-y-4 overflow-y-auto p-3">
            <Section title="📋 行程 · маршрут">
              {b.items.filter((i) => !i.replacedBy).map((i, k) => {
                const p = byId[i.providerId];
                return (
                  <div key={k} className="flex gap-3 border-b border-stone-100 py-2 last:border-0">
                    <div className="w-14 shrink-0 text-xs text-stone-500">
                      第{i.day}天
                      <br />
                      <b className="text-stone-800">{i.time}</b>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold">
                        {p?.emoji} {i.titleZh}
                      </div>
                      <div className="text-xs text-stone-500">{i.noteZh}</div>
                    </div>
                    <div className="text-xs font-bold text-stone-600">{formatKzt(i.priceKzt)}</div>
                  </div>
                );
              })}
            </Section>

            <Section title="📞 主人联系方式 · контакты">
              {Array.from(new Set(b.items.filter((i) => !i.replacedBy).map((i) => i.providerId))).map((pid) => {
                const p = byId[pid];
                if (!p) return null;
                return (
                  <a key={pid} href={`tel:${p.phone.replace(/\s/g, "")}`} className="flex items-center gap-3 py-1.5">
                    <span className="text-xl">{p.emoji}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold">
                        {translitName(p.ownerName)} <span className="font-normal text-stone-400">· {p.ownerName}</span>
                      </span>
                      <span className="block truncate text-xs text-stone-500">{p.title.zh}</span>
                    </span>
                    <span className="rounded-full bg-emerald-600 px-3 py-1 text-xs font-bold text-white">{p.phone}</span>
                  </a>
                );
              })}
            </Section>

            <Section title="🗣️ 常用语 · разговорник">
              <div className="mb-2 text-[11px] text-stone-500">点一下，把大字给主人看，或者播放俄语发音。</div>
              <div className="grid gap-1.5">
                {PHRASES.map((ph) => (
                  <div key={ph.zh} className="flex items-center gap-2 rounded-xl bg-stone-50 px-3 py-2">
                    <button onClick={() => setShow(ph)} className="min-w-0 flex-1 text-left">
                      <div className="text-sm font-semibold">{ph.zh}</div>
                      <div className="truncate text-xs text-stone-500">{ph.kk}</div>
                    </button>
                    <button onClick={() => speak(ph.ru)} className="rounded-full bg-white px-2.5 py-1 text-sm shadow-sm" aria-label="play">
                      🔊
                    </button>
                  </div>
                ))}
              </div>
            </Section>

            <Section title="🆘 紧急 · экстренно">
              <div className="space-y-1 text-sm">
                <div>
                  🚑 急救 / Скорая: <b>103</b> · 统一紧急电话 <b>112</b>
                </div>
                <div>🌲 科尔赛湖国家公园护林员 / Рейнджеры нацпарка: у въезда в Саты</div>
                <div>
                  📍 萨特村坐标 · Саты:{" "}
                  <a className="font-semibold text-steppe-700 underline" href="geo:43.0546,78.4167">
                    43.0546, 78.4167
                  </a>
                </div>
              </div>
            </Section>
            {data && <div className="pb-2 text-center text-[10px] text-stone-400">saved {new Date(data.savedAt).toLocaleString("ru-RU")}</div>}
          </div>
        )}

        {show && (
          <button onClick={() => setShow(null)} className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-4 bg-white p-6 text-center">
            <div className="text-4xl font-extrabold leading-tight text-stone-900">{show.kk}</div>
            <div className="text-2xl text-stone-600">{show.ru}</div>
            <div className="text-lg text-stone-400">{show.zh}</div>
            <div className="mt-6 text-xs text-stone-400">点击关闭</div>
          </button>
        )}
      </div>
    </Phone>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-white p-3 shadow-sm">
      <div className="mb-1 text-xs font-bold uppercase tracking-wide text-stone-500">{title}</div>
      {children}
    </div>
  );
}
