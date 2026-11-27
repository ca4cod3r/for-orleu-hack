import { useEffect, useState } from "react";
import QRCode from "qrcode";
import type { Provider } from "../../shared/types";
import { TYPE_LABEL } from "../../shared/types";
import { api, useEngine, useServerEvents } from "../lib/api";
import { EngineBadge, Logo } from "../components/ui";

const SEED_HOSTS: { id: string; label: string }[] = [
  { id: "p-aigul", label: "Айгүл · гостевой дом" },
  { id: "p-erlan", label: "Ерлан · лошади" },
  { id: "p-gulnar", label: "Гүлнар · ужин" },
  { id: "p-baurzhan", label: "Бауыржан · трансфер" },
  { id: "p-saule", label: "Сәуле · юрта" },
];
const SEED_IDS = new Set([...SEED_HOSTS.map((h) => h.id), "p-marat"]);

const STEPS = [
  "Подключить хозяина голосом → карточка на китайском и пост Xiaohongshu",
  "Турист пишет по-китайски → ИИ собирает пакет из нескольких семей",
  "Бронь → заказы приходят хозяевам на казахском и русском",
  "Один хозяин отказывается → Qonaq сам находит замену",
  "Все приняли → офлайн-пакет работает без интернета",
  "Нацпарк видит нагрузку и готовит туалеты и вывоз мусора",
];

export default function Demo() {
  const engine = useEngine();
  const [k, setK] = useState(0);
  const [onboard, setOnboard] = useState(false);
  const [qr, setQr] = useState<{ url: string; img: string } | null>(null);
  const [showQr, setShowQr] = useState(false);
  const [newHost, setNewHost] = useState<Provider | null>(null);
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight });

  useEffect(() => {
    const on = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);

  const loadNewHost = () =>
    api
      .providers()
      .then((list) => {
        const custom = list.filter((p) => !SEED_IDS.has(p.id)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setNewHost((cur) => (cur?.id === custom[0]?.id ? cur : custom[0] ?? null));
      })
      .catch(() => {});
  useEffect(() => {
    loadNewHost();
  }, []);
  useServerEvents(() => loadNewHost(), 1500);

  // QR for phones on the same Wi-Fi: on localhost, swap in the laptop's LAN address.
  useEffect(() => {
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
    const build = (origin: string) => {
      const url = `${origin}/trip`;
      QRCode.toDataURL(url, { margin: 1, width: 360, color: { dark: "#134e4a", light: "#ffffff" } })
        .then((img) => setQr({ url, img }))
        .catch(() => {});
    };
    if (!local) return build(location.origin);
    fetch("/api/lan")
      .then((r) => r.json())
      .then(({ ips }: { ips: { address: string }[] }) => {
        if (ips[0]) build(`${location.protocol}//${ips[0].address}${location.port ? ":" + location.port : ""}`);
      })
      .catch(() => {});
  }, []);

  // Fit the whole stage into one screen (laptop or projector).
  const th = Math.max(540, Math.min(820, size.h - 100));
  const tw = Math.max(330, Math.round(th * 0.54));
  const hh = Math.round((th - 52) / 2);
  const availW = size.w - tw - 80 - (size.w >= 1700 ? 270 : 0);
  const hw = Math.round(Math.max(240, Math.min(320, (availW - 32) / 3)));

  async function reset() {
    await api.reset();
    setNewHost(null);
    setK((x) => x + 1);
  }

  const slots: { id: string; label: string }[] = [
    ...SEED_HOSTS,
    ...(newHost ? [{ id: newHost.id, label: `✨ ${newHost.ownerName} · ${TYPE_LABEL[newHost.type].ru.toLowerCase()} · новый` }] : []),
  ];

  return (
    <div className="flex h-full flex-col overflow-hidden bg-stone-950 text-white">
      <div className="flex flex-wrap items-center gap-3 border-b border-white/10 px-5 py-2.5">
        <Logo light />
        <span className="hidden text-sm text-white/60 md:inline">ауыл — один отель · демо-сцена</span>
        <EngineBadge engine={engine} />
        <div className="ml-auto flex flex-wrap gap-2 text-sm">
          <button onClick={() => setOnboard(true)} className="rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold transition hover:bg-emerald-500">
            🎙️ Подключить хозяина
          </button>
          {qr && (
            <button onClick={() => setShowQr(true)} className="rounded-lg bg-white/10 px-3 py-1.5 transition hover:bg-white/20">
              📱 QR для жюри
            </button>
          )}
          <a href="/park" target="_blank" rel="noreferrer" className="rounded-lg bg-white/10 px-3 py-1.5 transition hover:bg-white/20">
            📊 Нацпарк
          </a>
          <a href="/catalog" target="_blank" rel="noreferrer" className="rounded-lg bg-white/10 px-3 py-1.5 transition hover:bg-white/20">
            🗂 Каталог
          </a>
          <button onClick={reset} className="rounded-lg bg-white/10 px-3 py-1.5 transition hover:bg-white/20" title="Очистить брони и новые карточки">
            ↺ Сброс
          </button>
        </div>
      </div>

      <div className="flex flex-1 items-start justify-center gap-6 overflow-auto px-5 py-3">
        <div className="flex shrink-0 flex-col items-center gap-2">
          <Label>🧳 Турист · Ли Вэй, Пекин</Label>
          <Frame src="/trip?embed" w={tw} h={th} key={`t${k}`} />
        </div>
        <div className="flex shrink-0 flex-col gap-2">
          <Label>🏡 Хозяева в селе Саты · заказы приходят в реальном времени</Label>
          <div className="grid gap-x-4 gap-y-2" style={{ gridTemplateColumns: `repeat(3, ${hw}px)` }}>
            {slots.map((h) => (
              <div key={h.id} className="flex flex-col items-center gap-1">
                <div className="max-w-full truncate text-xs text-white/60">{h.label}</div>
                <Frame src={`/host/${h.id}?embed`} w={hw} h={hh} key={`${h.id}${k}`} />
              </div>
            ))}
            {!newHost && (
              <div className="flex flex-col items-center gap-1">
                <div className="text-xs text-white/40">новый хозяин</div>
                <button
                  onClick={() => setOnboard(true)}
                  className="flex flex-col items-center justify-center gap-2 rounded-[26px] border-2 border-dashed border-white/20 text-white/50 transition hover:border-emerald-500 hover:text-emerald-300"
                  style={{ width: hw, height: hh }}
                >
                  <span className="text-4xl">🎙️</span>
                  <span className="px-6 text-center text-sm">Подключите хозяина голосом, и он появится здесь</span>
                </button>
              </div>
            )}
          </div>
        </div>
        {size.w >= 1700 && (
          <div className="w-64 shrink-0 space-y-2 rounded-2xl bg-white/5 p-4 text-sm">
            <div className="font-bold text-white/90">Сценарий</div>
            <ol className="list-decimal space-y-1.5 pl-4 text-white/70">
              {STEPS.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
          </div>
        )}
      </div>

      {onboard && (
        <Overlay onClose={() => setOnboard(false)}>
          <Label>🎙️ Подключение хозяина голосом</Label>
          <Frame src="/host/new?embed" w={tw + 20} h={th} />
        </Overlay>
      )}

      {showQr && qr && (
        <Overlay onClose={() => setShowQr(false)}>
          <div className="flex flex-col items-center gap-4 rounded-3xl bg-white p-8 text-stone-900 shadow-2xl">
            <div className="font-display text-2xl font-bold">Закажите поездку сами</div>
            <img src={qr.img} alt="QR-код на экран туриста" className="h-72 w-72" />
            <div className="max-w-xs text-center text-sm text-stone-500">
              Наведите камеру телефона. Нужно быть в той же Wi-Fi сети, что и ноутбук.
              <div className="mt-1 break-all font-mono text-xs text-stone-400">{qr.url}</div>
            </div>
          </div>
        </Overlay>
      )}
    </div>
  );
}

function Overlay({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="flex flex-col items-center gap-3">
        {children}
        <button onClick={onClose} className="text-sm text-white/70 hover:text-white">
          Закрыть ✕
        </button>
      </div>
    </div>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return <div className="text-sm font-semibold text-white/80">{children}</div>;
}

function Frame({ src, w, h }: { src: string; w: number; h: number }) {
  return (
    <div className="overflow-hidden rounded-[28px] border-[6px] border-stone-700 bg-white shadow-2xl ring-1 ring-white/5" style={{ width: w, height: h }}>
      <iframe src={src} title={src} className="h-full w-full" allow="microphone; autoplay" />
    </div>
  );
}
