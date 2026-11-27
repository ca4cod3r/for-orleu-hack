import { Link } from "react-router-dom";
import { Logo } from "../components/ui";

const STATS = [
  { v: "15,7 млн", l: "визитов иностранцев в Казахстан в 2025 году" },
  { v: "+46,8%", l: "туристов из Китая за год" },
  { v: "нет связи", l: "на Кольсае: туристу нужен маршрут, который работает офлайн" },
];

const ROLES = [
  {
    icon: "🎙️",
    who: "Хозяину",
    title: "Подключение одним голосовым",
    text: "Говорит на казахском или русском, а Qonaq делает карточку на 4 языках и пост для Xiaohongshu. Заказы приходят в WhatsApp на родном языке, принять можно одной кнопкой.",
    to: "/host/new",
    cta: "Я хозяин",
  },
  {
    icon: "🇨🇳",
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
        <nav className="flex gap-4 text-sm text-stone-600">
          <Link to="/catalog">Каталог</Link>
          <Link to="/park">Нацпарк</Link>
          <Link to="/demo" className="font-semibold text-steppe-700">
            Демо
          </Link>
        </nav>
      </header>

      <section className="ornament">
        <div className="mx-auto grid max-w-6xl items-center gap-8 px-4 py-12 md:grid-cols-2 md:py-20">
          <div className="space-y-5">
            <div className="inline-block rounded-full bg-steppe-100 px-3 py-1 text-xs font-bold text-steppe-800">
              Órleu Hack 2026 · Путешествие по Казахстану
            </div>
            <h1 className="text-4xl font-extrabold leading-tight tracking-tight text-stone-900 md:text-5xl">
              Ауыл — <span className="text-steppe-700">один отель</span>
            </h1>
            <p className="text-lg text-stone-600">
              Qonaq — ИИ-координатор, который связывает сельские гостевые дома, табунщиков, водителей и хозяек с туристами из Китая. Им не нужны сайт, Booking и знание китайского.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link to="/demo" className="rounded-xl bg-steppe-700 px-5 py-3 font-bold text-white shadow-md">
                ▶ Открыть демо
              </Link>
              <Link to="/trip" className="rounded-xl border border-stone-300 bg-white px-5 py-3 font-semibold">
                Попробовать как турист
              </Link>
            </div>
          </div>
          <div className="grid gap-3">
            {STATS.map((s) => (
              <div key={s.l} className="flex items-baseline gap-4 rounded-2xl bg-white p-5 shadow-sm">
                <div className="w-32 shrink-0 text-3xl font-extrabold text-steppe-700">{s.v}</div>
                <div className="text-sm text-stone-600">{s.l}</div>
              </div>
            ))}
            <div className="px-1 text-[11px] text-stone-400">Источники из условия кейса: Правительство РК, Astana Times, Kazinform.</div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-12">
        <div className="grid gap-4 md:grid-cols-3">
          {ROLES.map((r) => (
            <div key={r.who} className="flex flex-col rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
              <div className="text-3xl">{r.icon}</div>
              <div className="mt-3 text-xs font-bold uppercase tracking-wider text-steppe-700">{r.who}</div>
              <div className="mt-1 text-lg font-bold">{r.title}</div>
              <p className="mt-2 flex-1 text-sm text-stone-600">{r.text}</p>
              <Link to={r.to} className="mt-4 rounded-xl bg-stone-900 py-2.5 text-center text-sm font-semibold text-white">
                {r.cta} →
              </Link>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-steppe-800 text-white">
        <div className="mx-auto grid max-w-6xl gap-6 px-4 py-12 md:grid-cols-3">
          <div>
            <div className="text-sm font-bold uppercase tracking-wider text-sun-400">Почему не Trip.com</div>
            <p className="mt-2 text-sm text-steppe-100">Агрегаторы работают с одним бизнесом, у которого есть сайт. Мы собираем пакет из многих мелких поставщиков, у которых есть только WhatsApp.</p>
          </div>
          <div>
            <div className="text-sm font-bold uppercase tracking-wider text-sun-400">Деньги остаются в ауле</div>
            <p className="mt-2 text-sm text-steppe-100">Комиссия 8–10% против 15–25% у агрегаторов. Оплата через Kaspi QR (Alipay+) и Halyk (WeChat Pay): всё это уже работает в Казахстане.</p>
          </div>
          <div>
            <div className="text-sm font-bold uppercase tracking-wider text-sun-400">ИИ под контролем</div>
            <p className="mt-2 text-sm text-steppe-100">Цены считает сервер по прайсу хозяина, а не модель. Каждую позицию подтверждает живой человек.</p>
          </div>
        </div>
      </section>
      <footer className="py-6 text-center text-xs text-stone-400">Qonaq · steppe vibe · демо-данные вымышленные</footer>
    </div>
  );
}
