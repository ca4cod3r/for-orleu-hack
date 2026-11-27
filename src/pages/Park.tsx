import { useCallback, useEffect, useState } from "react";
import { api, isEmbed, useServerEvents, type ForecastDay } from "../lib/api";
import { Logo } from "../components/ui";

// Validated categorical slots 1–2 (dataviz reference palette, light mode).
const C_BASE = "#257de0";
const C_QONAQ = "#f47230";
const PER_TOILET = 75;

const DOW_RU = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];

export default function Park() {
  const embed = isEmbed();
  const [days, setDays] = useState<ForecastDay[]>([]);
  const [toiletsNow, setToiletsNow] = useState(4);
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);

  const load = useCallback(() => {
    api
      .forecast()
      .then((f) => {
        setDays(f.days);
        setToiletsNow(f.toiletsNow);
      })
      .catch(() => {});
  }, []);
  useEffect(load, [load]);
  useServerEvents((e) => {
    if (e.type === "booking" || e.type === "status") load();
  });

  const weekend = days.filter((d) => d.dow === 6 || d.dow === 0).slice(0, 2);
  const weekendVisitors = weekend.reduce((s, d) => s + d.visitors, 0);
  const peak = days.reduce<ForecastDay | null>((m, d) => (!m || d.visitors > m.visitors ? d : m), null);
  const overload = days.filter((d) => d.toiletsNeeded > d.toiletsNow);
  const qonaqTotal = days.reduce((s, d) => s + d.qonaq, 0);
  const capacityLine = toiletsNow * PER_TOILET;

  return (
    <div className={`min-h-full bg-stone-50 ${embed ? "p-3" : "p-4 md:p-8"}`}>
      <div className="mx-auto max-w-6xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {!embed && (
              <div className="hidden md:block">
                <Logo />
              </div>
            )}
            <div>
              <h1 className="text-xl font-extrabold text-stone-900 md:text-2xl">Нацпарк «Көлсай көлдері» · прогноз нагрузки</h1>
              <p className="text-sm text-stone-500">14 дней вперёд: модель посещаемости и подтверждённые брони Qonaq. Обновляется в реальном времени.</p>
            </div>
          </div>
          <button onClick={() => setTable((t) => !t)} className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm">
            {table ? "График" : "Таблица"}
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Tile label="Ближайшие выходные" value={weekendVisitors.toLocaleString("ru-RU")} sub="посетителей" />
          <Tile label="Пиковый день" value={peak ? peak.visitors.toLocaleString("ru-RU") : "—"} sub={peak ? `${DOW_RU[peak.dow]}, ${peak.date.slice(8)}.${peak.date.slice(5, 7)}` : ""} />
          <Tile
            label="Не хватает туалетов"
            value={peak ? `+${Math.max(0, peak.toiletsNeeded - toiletsNow)}` : "—"}
            sub={`в пик · сейчас ${toiletsNow} шт.`}
            warn={overload.length > 0}
          />
          <Tile label="Брони через Qonaq" value={qonaqTotal.toLocaleString("ru-RU")} sub="человеко-дней за 14 дней" />
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="font-bold text-stone-800">Посетители по дням</div>
            <div className="flex flex-wrap items-center gap-4 text-xs text-stone-600">
              <Legend color={C_BASE} label="Модель посещаемости" />
              <Legend color={C_QONAQ} label="Брони Qonaq" />
              <span className="flex items-center gap-1.5">
                <svg width="22" height="6" aria-hidden>
                  <line x1="0" y1="3" x2="22" y2="3" stroke="#666" strokeWidth="2" strokeDasharray="4 3" />
                </svg>
                Предел туалетов ({toiletsNow} × {PER_TOILET} чел.)
              </span>
            </div>
          </div>
          {table ? <DataTable days={days} /> : <Chart days={days} hover={hover} setHover={setHover} capacity={capacityLine} />}
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
          <div className="mb-2 font-bold text-stone-800">Что сделать заранее</div>
          {overload.length === 0 ? (
            <div className="text-sm text-stone-500">✅ Перегрузки не ожидается.</div>
          ) : (
            <div className="divide-y divide-stone-100">
              {overload.map((d) => (
                <div key={d.date} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2 text-sm">
                  <span className="w-28 font-semibold text-stone-800">
                    ⚠️ {DOW_RU[d.dow]}, {d.date.slice(8)}.{d.date.slice(5, 7)}
                  </span>
                  <span className="text-stone-700">
                    {d.visitors} чел. → поставить <b>+{d.toiletsNeeded - d.toiletsNow}</b> биотуалета
                  </span>
                  <span className="text-stone-700">
                    вывоз мусора <b>{d.wasteKg} кг</b>
                  </span>
                  <span className="text-stone-700">
                    рейнджеров <b>{d.rangers}</b>
                  </span>
                </div>
              ))}
            </div>
          )}
          <div className="mt-3 text-[11px] text-stone-400">
            Норматив: 1 туалет на {PER_TOILET} посетителей в день, 0,6 кг мусора на человека, 1 рейнджер на 150 человек. Базовая модель — оценка; в пилоте подключаем данные КПП нацпарка.
          </div>
        </div>
      </div>
    </div>
  );
}

function Tile({ label, value, sub, warn }: { label: string; value: string; sub: string; warn?: boolean }) {
  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
      <div className="text-xs font-semibold text-stone-500">
        {warn && <span aria-label="предупреждение">⚠️ </span>}
        {label}
      </div>
      <div className="mt-1 text-3xl font-extrabold tracking-tight text-stone-900">{value}</div>
      <div className="text-xs text-stone-500">{sub}</div>
    </div>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className="h-2.5 w-2.5 rounded-sm" style={{ background: color }} />
      {label}
    </span>
  );
}

function Chart({
  days,
  hover,
  setHover,
  capacity,
}: {
  days: ForecastDay[];
  hover: number | null;
  setHover: (i: number | null) => void;
  capacity: number;
}) {
  const W = 900;
  const H = 280;
  const pad = { l: 40, r: 8, t: 12, b: 34 };
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const max = Math.max(capacity * 1.2, ...days.map((d) => d.visitors)) || 1;
  const step = Math.ceil(max / 4 / 50) * 50;
  const top = step * 4;
  const y = (v: number) => pad.t + ih - (v / top) * ih;
  const slot = iw / Math.max(1, days.length);
  const bw = Math.min(36, slot * 0.6);
  const GAP = 2;

  const h = hover !== null ? days[hover] : null;

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Посетители по дням">
        {[0, 1, 2, 3, 4].map((k) => (
          <g key={k}>
            <line x1={pad.l} x2={W - pad.r} y1={y(k * step)} y2={y(k * step)} stroke="#e7e5e4" strokeWidth="1" />
            <text x={pad.l - 6} y={y(k * step) + 4} textAnchor="end" fontSize="11" fill="#666">
              {k * step}
            </text>
          </g>
        ))}
        {days.map((d, i) => {
          const cx = pad.l + slot * i + slot / 2;
          const x = cx - bw / 2;
          const yBase = y(d.baseline);
          const yTop = y(d.visitors);
          const weekend = d.dow === 0 || d.dow === 6;
          return (
            <g key={d.date} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <rect x={pad.l + slot * i} y={pad.t} width={slot} height={ih} fill={hover === i ? "#f5f5f4" : "transparent"} />
              <path d={roundedTop(x, yBase, bw, y(0) - yBase, d.qonaq > 0 ? 0 : 4)} fill={C_BASE} />
              {d.qonaq > 0 && <path d={roundedTop(x, yTop, bw, Math.max(1, yBase - yTop - GAP), 4)} fill={C_QONAQ} />}
              <text x={cx} y={H - pad.b + 15} textAnchor="middle" fontSize="11" fill={weekend ? "#191919" : "#666"} fontWeight={weekend ? 700 : 400}>
                {DOW_RU[d.dow]}
              </text>
              <text x={cx} y={H - pad.b + 28} textAnchor="middle" fontSize="10" fill="#666">
                {d.date.slice(8)}.{d.date.slice(5, 7)}
              </text>
              {d.toiletsNeeded > d.toiletsNow && (
                <text x={cx} y={yTop - 6} textAnchor="middle" fontSize="12">
                  ⚠️
                </text>
              )}
              {d.qonaq > 0 && (
                <text
                  x={cx}
                  y={yTop - (d.toiletsNeeded > d.toiletsNow ? 24 : 6)}
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight={700}
                  fill="#44403c"
                >
                  +{d.qonaq} Qonaq
                </text>
              )}
            </g>
          );
        })}
        <line x1={pad.l} x2={W - pad.r} y1={y(capacity)} y2={y(capacity)} stroke="#666" strokeWidth="2" strokeDasharray="6 4" />
        <text x={W - pad.r} y={y(capacity) - 5} textAnchor="end" fontSize="11" fill="#444">
          предел {capacity}
        </text>
      </svg>
      {h && hover !== null && (
        <div
          className="pointer-events-none absolute top-2 z-10 w-52 rounded-xl border border-stone-200 bg-white p-3 text-xs shadow-lg"
          style={{ left: `clamp(0px, calc(${((pad.l + slot * hover + slot / 2) / W) * 100}% - 104px), calc(100% - 208px))` }}
        >
          <div className="mb-1 font-bold text-stone-900">
            {DOW_RU[h.dow]}, {h.date.slice(8)}.{h.date.slice(5, 7)}
          </div>
          <Row color={C_BASE} label="Модель" value={h.baseline} />
          <Row color={C_QONAQ} label="Брони Qonaq" value={h.qonaq} />
          <div className="mt-1 flex justify-between border-t border-stone-100 pt-1 font-semibold text-stone-900">
            <span>Всего</span>
            <span>{h.visitors}</span>
          </div>
          <div className="mt-1 text-stone-600">
            Туалетов нужно {h.toiletsNeeded} (есть {h.toiletsNow}) · мусор {h.wasteKg} кг
          </div>
        </div>
      )}
    </div>
  );
}

function Row({ color, label, value }: { color: string; label: string; value: number }) {
  return (
    <div className="flex items-center justify-between text-stone-700">
      <span className="flex items-center gap-1.5">
        <span className="h-2 w-2 rounded-sm" style={{ background: color }} />
        {label}
      </span>
      <span>{value}</span>
    </div>
  );
}

function roundedTop(x: number, yTop: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h);
  return `M${x},${yTop + h} V${yTop + rr} Q${x},${yTop} ${x + rr},${yTop} H${x + w - rr} Q${x + w},${yTop} ${x + w},${yTop + rr} V${yTop + h} Z`;
}

function DataTable({ days }: { days: ForecastDay[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-stone-500">
          <tr>
            <th className="py-1.5">Дата</th>
            <th>Модель</th>
            <th>Qonaq</th>
            <th>Всего</th>
            <th>Туалеты</th>
            <th>Мусор, кг</th>
            <th>Рейнджеры</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-stone-100">
          {days.map((d) => (
            <tr key={d.date}>
              <td className="py-1.5">
                {DOW_RU[d.dow]}, {d.date.slice(8)}.{d.date.slice(5, 7)}
              </td>
              <td>{d.baseline}</td>
              <td>{d.qonaq}</td>
              <td className="font-semibold">{d.visitors}</td>
              <td>
                {d.toiletsNeeded > d.toiletsNow ? "⚠️ " : ""}
                {d.toiletsNeeded}/{d.toiletsNow}
              </td>
              <td>{d.wasteKg}</td>
              <td>{d.rangers}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
