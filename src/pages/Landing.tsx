import { Link } from "react-router-dom";
import { Logo } from "../components/ui";

const STATS = [
  { v: "15,7 млн", l: "визитов иностранцев в Казахстан в 2025 году" },
  { v: "+46,8%", l: "туристов из Китая за год" },
  { v: "0 сайтов", l: "нужно хозяину, чтобы его нашли через Qonaq" },
];

const ROLES = [
  {
    icon: "🎙️",
    who: "Хозяину",
    title: "Подключение одним голосовым",
    text: "Говорит на казахском или русском, а Qonaq делает карточку на 4 языках и пост для Xiaohongshu. Заказы приходят в мессенджер на родном языке, принять можно одной кнопкой.",
    to: "/host/new",
    cta: "Я хозяин",
  },
  {
    icon: "🧳",
    who: "Туристу",
    title: "Один запрос, и всё село к вашим услугам",
    text: "Турист пишет по-китайски, ИИ собирает пакет: ночёвка, лошади, ужин в семье, трансфер. После брони у него есть офлайн-пакет: связи на Кольсае нет, а маршрут и разговорник работают.",
    to: "/trip",
    cta: "Я турист",
  },
  {
    icon: "🌲",
    who: "Нацпарку",
    title: "Видно, кто приедет в выходные",
    text: "Брони превращаются в прогноз нагрузки: сколько биотуалетов поставить, сколько мусора вывезти, сколько нужно рейнджеров. Готовимся заранее, а не после жалоб.",
    to: "/park",
    cta: "Панель парка",
  },
];

export default function Landing() {
  return (
    <div className="min-h-full bg-sand-50">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
        <Logo />
        <nav className="flex items-center gap-5 text-sm text-stone-600">
          <Link to="/catalog" className="hover:text-stone-900">
            Каталог
          </Link>
          <Link to="/park" className="hover:text-stone-900">
            Нацпарк
          </Link>
          <Link to="/demo" className="rounded-full bg-steppe-700 px-4 py-1.5 font-semibold text-white hover:bg-steppe-800">
            Демо
          </Link>
        </nav>
      </header>

      <section className="ornament">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-10 md:grid-cols-[1.1fr_1fr] md:py-16">
          <div className="space-y-6">
            <div className="inline-block rounded-full bg-steppe-100 px-3 py-1 text-xs font-bold text-steppe-800">
              Órleu Hack 2026 · Путешествие по Казахстану
            </div>
            <h1 className="font-display text-5xl font-extrabold leading-[1.05] tracking-tight text-stone-900 md:text-6xl">
              Ауыл —<br />
              <span className="text-steppe-700">один отель</span>
            </h1>
            <p className="max-w-xl text-lg leading-relaxed text-stone-600">
              Qonaq — ИИ-координатор, который связывает сельские гостевые дома, табунщиков, водителей и хозяек с туристами из Китая. Им не нужны сайт, Booking и знание китайского.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link to="/demo" className="rounded-xl bg-steppe-700 px-5 py-3 font-bold text-white shadow-md transition hover:bg-steppe-800">
                ▶ Открыть демо
              </Link>
              <Link to="/trip" className="rounded-xl border border-stone-300 bg-white px-5 py-3 font-semibold transition hover:border-stone-400">
                Попробовать как турист
              </Link>
            </div>
          </div>
          <HeroPhone />
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 pt-10">
        <div className="grid gap-4 md:grid-cols-3">
          {STATS.map((s) => (
            <div key={s.l} className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-stone-100">
              <div className="whitespace-nowrap font-display text-4xl font-extrabold text-steppe-700">{s.v}</div>
              <div className="mt-1 text-sm text-stone-600">{s.l}</div>
            </div>
          ))}
        </div>
        <div className="mt-2 px-1 text-[11px] text-stone-400">Первые две цифры из условия кейса: Правительство РК, Astana Times.</div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-12">
        <div className="grid gap-4 md:grid-cols-3">
          {ROLES.map((r) => (
            <div key={r.who} className="flex flex-col rounded-2xl bg-white p-6 shadow-sm ring-1 ring-stone-100">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-steppe-50 text-2xl">{r.icon}</div>
              <div className="mt-4 text-xs font-bold uppercase tracking-wider text-steppe-700">{r.who}</div>
              <div className="mt-1 font-display text-lg font-bold">{r.title}</div>
              <p className="mt-2 flex-1 text-sm leading-relaxed text-stone-600">{r.text}</p>
              <Link to={r.to} className="mt-5 rounded-xl bg-stone-900 py-2.5 text-center text-sm font-semibold text-white transition hover:bg-stone-800">
                {r.cta} →
              </Link>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-steppe-800 text-white">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 md:grid-cols-3">
          <div>
            <div className="text-sm font-bold uppercase tracking-wider text-sun-400">Почему не Trip.com</div>
            <p className="mt-2 text-sm leading-relaxed text-steppe-100">
              Агрегаторы продают один бизнес с кабинетом и календарём. Мы собираем пакет из многих мелких поставщиков, у которых есть только телефон.
            </p>
          </div>
          <div>
            <div className="text-sm font-bold uppercase tracking-wider text-sun-400">Деньги остаются в ауле</div>
            <p className="mt-2 text-sm leading-relaxed text-steppe-100">
              Комиссия 8–10% (гипотеза пилота). Оплата через Kaspi QR (Alipay+) и Halyk (WeChat Pay): всё это уже работает в Казахстане.
            </p>
          </div>
          <div>
            <div className="text-sm font-bold uppercase tracking-wider text-sun-400">ИИ под контролем</div>
            <p className="mt-2 text-sm leading-relaxed text-steppe-100">
              Цены считает сервер по прайсу хозяина, а не модель. Каждую позицию подтверждает живой человек, а если кто-то отказался, Qonaq сам находит замену.
            </p>
          </div>
        </div>
      </section>
      <footer className="py-6 text-center text-xs text-stone-400">Qonaq · steppe vibe · демо-данные вымышленные</footer>
    </div>
  );
}

/** Static illustration of the tourist chat — no data, just the idea in one glance. */
function HeroPhone() {
  return (
    <div className="relative mx-auto w-full max-w-[340px]" aria-hidden>
      <div className="absolute -inset-6 -z-10 rounded-[48px] bg-gradient-to-br from-steppe-200/60 to-sun-400/30 blur-2xl" />
      <div className="overflow-hidden rounded-[38px] border-[9px] border-stone-900 bg-sand-50 shadow-2xl">
        <div className="flex items-center gap-2.5 bg-steppe-700 px-4 py-3 text-white">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-white/15">🏔️</div>
          <div>
            <div className="font-display text-sm font-bold">Qonaq · 萨特村</div>
            <div className="text-[10px] text-steppe-100">一个村庄，一个酒店</div>
          </div>
        </div>
        <div className="space-y-2.5 p-3 text-[12px] leading-snug">
          <div className="ml-auto max-w-[80%] rounded-2xl rounded-br-md bg-steppe-700 px-3 py-2 text-white">我们4个人，住2晚，想骑马去凯因迪湖 🐎</div>
          <div className="max-w-[85%] rounded-2xl rounded-bl-md bg-white px-3 py-2 text-stone-800 shadow-sm">
            为您安排好了！4个当地家庭接待您 🏔️
            <div className="mt-1 border-t border-stone-100 pt-1 text-[10.5px] italic text-stone-500">Готово! Вас примут 4 местные семьи</div>
          </div>
          <div className="overflow-hidden rounded-2xl bg-white shadow-md ring-1 ring-steppe-100">
            <div className="bg-gradient-to-r from-steppe-700 to-steppe-600 px-3 py-2 text-white">
              <div className="text-[10px] text-steppe-100">您的行程 · ваш пакет</div>
              <div className="font-display text-sm font-bold">4位 · 2晚 · 4个家庭</div>
            </div>
            {[
              ["🚐", "阿拉木图 → 萨特村", "Bauyrzhan"],
              ["🏡", "艾古丽家庭民宿", "Aigül"],
              ["🍲", "哈萨克家宴 · 手抓肉", "Gülnar"],
              ["🐎", "骑马去凯因迪湖", "Erlan"],
            ].map(([e, t, o]) => (
              <div key={t} className="flex items-center gap-2 border-t border-stone-100 px-3 py-1.5">
                <span>{e}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-stone-800">{t}</span>
                  <span className="block text-[10px] text-stone-500">主人 {o}</span>
                </span>
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
              </div>
            ))}
            <div className="flex justify-between bg-sand-100 px-3 py-1.5 font-bold">
              <span className="text-stone-600">合计</span>
              <span className="text-steppe-800">254 000 ₸</span>
            </div>
          </div>
          <div className="rounded-xl bg-emerald-50 py-1.5 text-center font-bold text-emerald-800 ring-1 ring-emerald-200">🎉 全部主人已确认！</div>
        </div>
      </div>
      <div className="absolute -left-10 bottom-16 hidden -rotate-3 rounded-2xl bg-white px-3 py-2 text-[11px] shadow-xl ring-1 ring-stone-100 md:block">
        <div className="font-bold text-emerald-700">🔔 Жаңа тапсырыс</div>
        <div className="text-stone-600">Қытайдан 4 қонақ · 2 түн</div>
      </div>
    </div>
  );
}
