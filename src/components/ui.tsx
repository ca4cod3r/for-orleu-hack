import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import type { Lang, Provider } from "../../shared/types";
import { TYPE_LABEL, UNIT_LABEL, formatKzt } from "../../shared/types";
import type { Engine } from "../lib/api";

export function Logo({ light = false }: { light?: boolean }) {
  return (
    <Link to="/" className="flex items-center gap-2 select-none">
      <svg viewBox="0 0 32 32" className="h-8 w-8" aria-hidden>
        <circle cx="16" cy="16" r="15" fill={light ? "#fff" : "#0f766e"} />
        <path d="M6 21c3-6 6-9 10-9s7 3 10 9" stroke={light ? "#0f766e" : "#fbbf24"} strokeWidth="2.5" fill="none" strokeLinecap="round" />
        <path d="M11 21v-4M16 21v-6M21 21v-4" stroke={light ? "#0f766e" : "#fff"} strokeWidth="2" strokeLinecap="round" />
      </svg>
      <span className={`text-xl font-extrabold tracking-tight ${light ? "text-white" : "text-steppe-800"}`}>Qonaq</span>
    </Link>
  );
}

export function EngineBadge({ engine }: { engine: Engine | null }) {
  if (!engine) return null;
  return (
    <span
      title={engine === "claude" ? "Ответы генерирует Claude" : "Демо-режим: без ключа API, ответы детерминированные"}
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
        engine === "claude" ? "bg-violet-100 text-violet-800" : "bg-stone-200 text-stone-700"
      }`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${engine === "claude" ? "bg-violet-500" : "bg-stone-500"}`} />
      {engine === "claude" ? "Claude AI" : "демо-режим"}
    </span>
  );
}

/** Wraps content in a phone mockup on desktop; renders full-bleed when embedded or on mobile. */
export function Phone({ children, embed, className = "" }: { children: ReactNode; embed?: boolean; className?: string }) {
  if (embed) return <div className={`relative h-full w-full overflow-hidden ${className}`}>{children}</div>;
  return (
    <div className="min-h-full w-full bg-stone-100 md:flex md:items-center md:justify-center md:py-4 ornament">
      <div
        className={`relative h-[100dvh] w-full overflow-hidden bg-white md:h-[min(820px,calc(100dvh-2rem))] md:w-[400px] md:rounded-[44px] md:border-[10px] md:border-stone-900 md:shadow-2xl ${className}`}
      >
        {children}
      </div>
    </div>
  );
}

export function ProviderCard({ p, lang, compact = false }: { p: Provider; lang: Lang; compact?: boolean }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
      <div className="flex h-24 items-center justify-center bg-gradient-to-br from-steppe-600 to-steppe-800 text-5xl">
        <span aria-hidden>{p.emoji}</span>
      </div>
      <div className="space-y-2 p-4">
        <div className="text-[11px] font-semibold uppercase tracking-wide text-steppe-700">
          {TYPE_LABEL[p.type][lang]} · {p.village}
        </div>
        <div className="font-bold leading-snug text-stone-900">{p.title[lang]}</div>
        {!compact && <p className="text-sm text-stone-600">{p.description[lang]}</p>}
        <div className="flex flex-wrap gap-1">
          {p.highlights[lang].slice(0, 3).map((h) => (
            <span key={h} className="rounded-full bg-sand-100 px-2 py-0.5 text-xs text-stone-700">
              {h}
            </span>
          ))}
        </div>
        <div className="flex items-baseline justify-between pt-1">
          <span className="text-lg font-extrabold text-steppe-800">{p.priceKzt ? formatKzt(p.priceKzt) : "—"}</span>
          <span className="text-xs text-stone-500">{UNIT_LABEL[p.unit][lang]}</span>
        </div>
      </div>
    </div>
  );
}

export function Spinner({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg className={`animate-spin ${className}`} viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeOpacity="0.25" strokeWidth="4" />
      <path d="M22 12a10 10 0 0 0-10-10" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}

export function StatusDot({ status }: { status: "pending" | "confirmed" | "declined" }) {
  const map = {
    pending: "bg-amber-400",
    confirmed: "bg-emerald-500",
    declined: "bg-rose-500",
  } as const;
  return <span className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${map[status]}`} />;
}
