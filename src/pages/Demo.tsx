import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, useEngine } from "../lib/api";
import { EngineBadge, Logo } from "../components/ui";

const HOSTS: { id: string; label: string }[] = [
  { id: "p-aigul", label: "Айгүл · гостевой дом" },
  { id: "p-erlan", label: "Ерлан · лошади" },
  { id: "p-gulnar", label: "Гүлнар · ужин" },
  { id: "p-baurzhan", label: "Бауыржан · трансфер" },
];

const STEPS = [
  "Хозяйка надиктовывает голосовое → карточка на китайском + пост Xiaohongshu",
  "Турист пишет по-китайски → ИИ собирает пакет из 4 семей",
  "Бронь → заказы приходят хозяевам на казахском/русском",
  "Хозяева принимают → у туриста всё зелёное",
  "Выключаем интернет → офлайн-пакет работает",
  "Нацпарк видит нагрузку и готовит туалеты и вывоз мусора",
];

export default function Demo() {
  const engine = useEngine();
  const [k, setK] = useState(0);
  const [onboard, setOnboard] = useState(false);
  const [vh, setVh] = useState(window.innerHeight);
  useEffect(() => {
    const on = () => setVh(window.innerHeight);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  // Fit the whole stage into one screen (laptop or projector).
  const th = Math.max(560, Math.min(800, vh - 110));
  const tw = Math.max(340, Math.round(th * 0.56));
  const hh = Math.round((th - 44) / 2);
  const hw = Math.round(Math.min(320, Math.max(270, hh * 0.86)));

  async function reset() {
    await api.reset();
    setK((x) => x + 1);
  }

  return (
    <div className="flex min-h-full flex-col bg-stone-900 text-white">
      <div className="flex flex-wrap items-center gap-3 border-b border-white/10 px-5 py-3">
        <Logo light />
        <span className="text-sm text-white/60">ауыл — один отель · демо-сцена</span>
        <EngineBadge engine={engine} />
        <div className="ml-auto flex flex-wrap gap-2 text-sm">
          <button onClick={() => setOnboard(true)} className="rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold">
            🎙️ Подключить хозяина
          </button>
          <a href="/park" target="_blank" rel="noreferrer" className="rounded-lg bg-white/10 px-3 py-1.5">
            📊 Нацпарк
          </a>
          <Link to="/catalog" target="_blank" className="rounded-lg bg-white/10 px-3 py-1.5">
            🗂 Каталог
          </Link>
          <button onClick={reset} className="rounded-lg bg-white/10 px-3 py-1.5" title="Очистить брони и новые карточки">
            ↺ Сброс
          </button>
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-5 overflow-auto px-5 py-3 lg:flex-row lg:items-start lg:justify-center">
        <div className="flex flex-col items-center gap-2">
          <Label>🇨🇳 Турист · Ли Вэй, Пекин</Label>
          <Frame src="/trip?embed" w={tw} h={th} key={`t${k}`} />
        </div>
        <div className="flex flex-col gap-2">
          <Label>🇰🇿 Хозяева в селе Саты · заказы приходят в реальном времени</Label>
          <div className="grid grid-cols-1 gap-x-4 gap-y-2 sm:grid-cols-2">
            {HOSTS.map((h) => (
              <div key={h.id} className="flex flex-col items-center gap-1.5">
                <div className="text-xs text-white/60">{h.label}</div>
                <Frame src={`/host/${h.id}?embed`} w={hw} h={hh} key={`${h.id}${k}`} />
              </div>
            ))}
          </div>
        </div>
        <div className="hidden max-w-xs space-y-2 rounded-2xl bg-white/5 p-4 text-sm 2xl:block 2xl:w-64">
          <div className="font-bold text-white/90">Сценарий</div>
          <ol className="list-decimal space-y-1.5 pl-4 text-white/70">
            {STEPS.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
        </div>
      </div>

      {onboard && (
        <div className="fixed inset-0 z-20 flex items-center justify-center bg-black/70 p-4" onClick={() => setOnboard(false)}>
          <div onClick={(e) => e.stopPropagation()} className="flex flex-col items-center gap-2">
            <Label>🎙️ Подключение хозяина голосом</Label>
            <Frame src="/host/new?embed" w={tw + 10} h={th} />
            <button onClick={() => setOnboard(false)} className="text-sm text-white/70">
              Закрыть ✕
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return <div className="text-sm font-semibold text-white/80">{children}</div>;
}

function Frame({ src, w, h }: { src: string; w: number; h: number }) {
  return (
    <div className="overflow-hidden rounded-[30px] border-[7px] border-stone-700 bg-white shadow-2xl" style={{ width: w, height: h }}>
      <iframe src={src} title={src} className="h-full w-full" allow="microphone; autoplay" />
    </div>
  );
}
