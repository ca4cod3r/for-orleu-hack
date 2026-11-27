import { useEffect, useRef, useState } from "react";
import type { Booking, BookingItem, Provider, ServerEvent } from "../../shared/types";

async function req<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error ?? `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export type Engine = "claude" | "demo";
export type ListingDraft = Omit<Provider, "id" | "phone" | "createdAt">;
export interface ChatTurn {
  role: "tourist" | "qonaq";
  text: string;
}

export const api = {
  health: () =>
    req<{ ok: boolean; engine: Engine; today: string; telegram: { enabled: boolean; username: string } }>("/api/health"),
  providers: () => req<Provider[]>("/api/providers"),
  provider: (id: string) => req<Provider>(`/api/providers/${id}`),
  draftListing: (transcript: string, hostLang: "kk" | "ru") =>
    req<{ draft: ListingDraft; engine: Engine }>("/api/listing/draft", {
      method: "POST",
      body: JSON.stringify({ transcript, hostLang }),
    }),
  publish: (draft: ListingDraft, phone?: string) =>
    req<Provider>("/api/providers", { method: "POST", body: JSON.stringify({ draft, phone }) }),
  plan: (conversation: ChatTurn[], bookingId?: string) =>
    req<{ booking: Booking; engine: Engine }>("/api/plan", {
      method: "POST",
      body: JSON.stringify({ conversation, bookingId }),
    }),
  booking: (id: string) => req<{ booking: Booking; providers: Provider[] }>(`/api/bookings/${id}`),
  bookings: () => req<Booking[]>("/api/bookings"),
  book: (id: string) => req<Booking>(`/api/bookings/${id}/book`, { method: "POST" }),
  setStatus: (bookingId: string, providerId: string, status: BookingItem["status"]) =>
    req<Booking>(`/api/bookings/${bookingId}/items/${providerId}`, {
      method: "POST",
      body: JSON.stringify({ status }),
    }),
  hostOrders: (providerId: string) =>
    req<{ booking: Booking; items: BookingItem[] }[]>(`/api/hosts/${providerId}/orders`),
  forecast: () => req<{ days: ForecastDay[]; toiletsNow: number }>("/api/park/forecast"),
  reset: () => req<{ ok: boolean }>("/api/reset", { method: "POST" }),
};

export interface ForecastDay {
  date: string;
  dow: number;
  baseline: number;
  qonaq: number;
  visitors: number;
  toiletsNeeded: number;
  toiletsNow: number;
  wasteKg: number;
  rangers: number;
}

/**
 * Live updates: poll a tiny change counter and call handler when anything changed.
 * Polling (not SSE) because the demo stage runs 5+ iframes on one host and
 * long-lived connections exhaust the browser's per-host HTTP/1.1 limit.
 */
export function useServerEvents(handler: (e: ServerEvent) => void, intervalMs = 1000) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    let last: number | null = null;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try {
        const res = await fetch("/api/version", { cache: "no-store" });
        const { v } = (await res.json()) as { v: number };
        if (last !== null && v !== last) ref.current({ type: "status" });
        last = v;
      } catch {
        /* offline — keep trying */
      }
      if (!stopped) timer = setTimeout(tick, intervalMs);
    };
    tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [intervalMs]);
}

export function useOnline() {
  const [online, setOnline] = useState(typeof navigator === "undefined" ? true : navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  return online;
}

export function useEngine() {
  const [engine, setEngine] = useState<Engine | null>(null);
  useEffect(() => {
    api.health().then((h) => setEngine(h.engine)).catch(() => setEngine(null));
  }, []);
  return engine;
}

export const isEmbed = () => new URLSearchParams(window.location.search).has("embed");

/** Short notification chime via WebAudio (no asset needed). */
export function chime() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(880, ctx.currentTime);
    o.frequency.setValueAtTime(1320, ctx.currentTime + 0.12);
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.35);
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.4);
  } catch {
    /* audio blocked */
  }
}

const KK_MONTHS = ["қаңтар", "ақпан", "наурыз", "сәуір", "мамыр", "маусым", "шілде", "тамыз", "қыркүйек", "қазан", "қараша", "желтоқсан"];
const KK_DOW = ["жс", "дс", "сс", "ср", "бс", "жм", "сб"];

export function fmtDate(iso: string, locale: string) {
  const d = new Date(iso + "T00:00:00");
  // Chrome ships no Kazakh date names, so format kk by hand.
  if (locale.startsWith("kk")) return `${d.getDate()} ${KK_MONTHS[d.getMonth()]}, ${KK_DOW[d.getDay()]}`;
  return d.toLocaleDateString(locale, { day: "numeric", month: "long", weekday: "short" });
}

export function addDays(iso: string, n: number) {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
