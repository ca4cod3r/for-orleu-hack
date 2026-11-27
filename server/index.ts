import express from "express";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import type { Booking, Provider } from "../shared/types.js";
import { PROVIDER_TYPES } from "../shared/types.js";
import { db, events, newId } from "./db.js";
import { aiEngine, createListing, planTrip, type ChatTurn, type HostNote, type ListingDraft } from "./ai.js";
import { notifyBooking, startTelegram, telegramInfo } from "./telegram.js";
import { applyStatus } from "./booking.js";

try {
  process.loadEnvFile();
} catch {
  // no .env file — demo engine
}

const app = express();
app.use(express.json({ limit: "1mb" }));

const today = () => new Date().toISOString().slice(0, 10);

/** Strip private fields before sending a provider to the browser. */
function pub(p: Provider): Provider {
  const { telegramChatId, ...rest } = p;
  return { ...rest, telegramLinked: Boolean(telegramChatId) };
}

/** Private IPv4 addresses of this laptop, so phones on the same Wi-Fi can open the demo via QR. */
app.get("/api/lan", (req, res) => {
  // Only the laptop itself (or its LAN) may learn its addresses; never answer the public internet.
  // Behind a hosting proxy (Render etc.) the socket address is private but the caller is the internet.
  if (req.headers["x-forwarded-for"]) return res.json({ ips: [] });
  const ip = (req.socket.remoteAddress ?? "").replace(/^::ffff:/, "");
  if (!/^(127\.|::1$|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip)) return res.json({ ips: [] });
  const skip = /vethernet|virtual|vmware|vbox|radmin|hamachi|wsl|docker|loopback|tailscale|zerotier/i;
  const ips: { name: string; address: string }[] = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    if (skip.test(name)) continue;
    for (const a of list ?? []) {
      if (a.family === "IPv4" && !a.internal && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address)) {
        ips.push({ name, address: a.address });
      }
    }
  }
  res.json({ ips });
});

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, engine: aiEngine(), today: today(), telegram: telegramInfo() });
});

/* ── Providers ── */
app.get("/api/providers", (_req, res) => res.json(db.providers().map(pub)));
app.get("/api/providers/:id", (req, res) => {
  const p = db.provider(req.params.id);
  if (!p) return res.status(404).json({ error: "not found" });
  res.json(pub(p));
});

app.post("/api/listing/draft", async (req, res) => {
  const transcript = String(req.body?.transcript ?? "").trim();
  const hostLang = req.body?.hostLang === "ru" ? "ru" : "kk";
  if (transcript.length < 5) return res.status(400).json({ error: "Слишком короткое сообщение" });
  const { draft, engine } = await createListing(transcript.slice(0, 2000), hostLang);
  res.json({ draft, engine });
});

app.post("/api/providers", (req, res) => {
  const draft = req.body?.draft as ListingDraft | undefined;
  if (!draft || !PROVIDER_TYPES.includes(draft.type) || !draft.title?.zh) {
    return res.status(400).json({ error: "invalid draft" });
  }
  const { telegramChatId: _ignored, telegramLinked: _ignored2, ...clean } = draft as Provider;
  const p: Provider = {
    ...clean,
    id: newId("p"),
    phone: String(req.body?.phone ?? "+7 700 000 00 00"),
    priceKzt: Math.max(0, Math.round(Number(draft.priceKzt) || 0)),
    capacity: Math.max(1, Math.round(Number(draft.capacity) || 1)),
    createdAt: new Date().toISOString(),
  };
  db.addProvider(p);
  res.json(pub(p));
});

/* ── Trip planning & bookings ── */
app.post("/api/plan", async (req, res) => {
  const conversation = (Array.isArray(req.body?.conversation) ? req.body.conversation : [])
    .filter((t: ChatTurn) => (t.role === "tourist" || t.role === "qonaq") && typeof t.text === "string")
    .slice(-12) as ChatTurn[];
  if (!conversation.some((t) => t.role === "tourist")) return res.status(400).json({ error: "empty request" });
  // the API requires the first message to be from the user
  while (conversation[0]?.role !== "tourist") conversation.shift();

  const { plan, engine, hostNotes } = await planTrip(conversation, db.providers(), today());
  const existing = req.body?.bookingId ? db.booking(String(req.body.bookingId)) : undefined;
  const booking: Booking = {
    id: existing && existing.status === "draft" ? existing.id : newId("b"),
    createdAt: new Date().toISOString(),
    touristName: String(req.body?.touristName ?? "李伟"),
    request: conversation.filter((t) => t.role === "tourist").map((t) => t.text).join("\n"),
    status: "draft",
    ...plan,
  };
  db.upsertBooking(booking);
  if (hostNotes) attachHostNotes(booking.id, hostNotes);
  else noteJobs.delete(booking.id);
  res.json({ booking, engine });
});

/* Host notes are written by Claude in the background (phase 2); the latest plan revision wins. */
const noteJobs = new Map<string, { gen: number; done: Promise<void> }>();
let noteGen = 0;
function attachHostNotes(bookingId: string, job: Promise<HostNote[] | null>) {
  const gen = ++noteGen;
  const done = job
    .then((notes) => {
      if (!notes?.length || noteJobs.get(bookingId)?.gen !== gen) return;
      const b = db.booking(bookingId);
      if (!b) return;
      for (const n of notes) {
        const it = b.items.find((i) => i.providerId === n.providerId && i.day === n.day && i.time === n.time && !i.replaces);
        if (it) {
          it.noteRu = n.noteRu;
          it.noteKk = n.noteKk;
        }
      }
      db.upsertBooking(b);
    })
    .catch((e) => console.error("[ai] host notes failed:", e));
  noteJobs.set(bookingId, { gen, done });
}
const notesReady = (id: string, maxMs = 20_000) =>
  Promise.race([noteJobs.get(id)?.done ?? Promise.resolve(), new Promise<void>((r) => setTimeout(r, maxMs))]);

app.get("/api/bookings", (_req, res) => res.json(db.bookings()));
app.get("/api/bookings/:id", (req, res) => {
  const b = db.booking(req.params.id);
  if (!b) return res.status(404).json({ error: "not found" });
  const providers = b.items.map((i) => db.provider(i.providerId)).filter((p): p is Provider => Boolean(p));
  res.json({ booking: b, providers: Array.from(new Set(providers)).map(pub) });
});

app.post("/api/bookings/:id/book", (req, res) => {
  const b = db.booking(req.params.id);
  if (!b) return res.status(404).json({ error: "not found" });
  const first = b.status !== "booked";
  b.status = "booked";
  db.upsertBooking(b);
  // Telegram gets the personal notes if Claude is still writing them (capped wait).
  if (first) notesReady(b.id).then(() => notifyBooking(db.booking(b.id) ?? b)).catch(() => {});
  res.json(b);
});

app.post("/api/bookings/:id/items/:providerId", (req, res) => {
  const status = req.body?.status;
  if (status !== "confirmed" && status !== "declined" && status !== "pending") {
    return res.status(400).json({ error: "bad status" });
  }
  const r = applyStatus(req.params.id, req.params.providerId, status);
  if (!r) return res.status(404).json({ error: "not found" });
  if (r.takenBy) notifyBooking(r.booking, [r.takenBy]).catch(() => {});
  res.json(r.booking);
});

app.get("/api/hosts/:providerId/orders", (req, res) => {
  const pid = req.params.providerId;
  const orders = db
    .bookings()
    .filter((b) => b.status === "booked" && b.items.some((i) => i.providerId === pid))
    .map((b) => ({ booking: b, items: b.items.filter((i) => i.providerId === pid) }));
  res.json(orders);
});

/* ── National park load forecast ── */
app.get("/api/park/forecast", (_req, res) => {
  const TOILETS_NOW = 4;
  const start = new Date(today() + "T00:00:00Z");
  const days = Array.from({ length: 14 }, (_, k) => {
    const d = new Date(start);
    d.setUTCDate(d.getUTCDate() + k);
    const iso = d.toISOString().slice(0, 10);
    const dow = d.getUTCDay();
    // Baseline model: weekday vs weekend, gentle wave; stands in for park gate counts + historical data.
    const baseline = Math.round((dow === 6 ? 380 : dow === 0 ? 320 : 110) * (1 + 0.12 * Math.sin(k / 2)));
    const qonaq = db
      .bookings()
      .filter((b) => b.status === "booked")
      .filter((b) => {
        const from = new Date(b.dateFrom + "T00:00:00Z");
        const to = new Date(from);
        to.setUTCDate(to.getUTCDate() + b.nights);
        return d >= from && d <= to;
      })
      .reduce((s, b) => s + b.partySize, 0);
    const visitors = baseline + qonaq;
    return {
      date: iso,
      dow,
      baseline,
      qonaq,
      visitors,
      toiletsNeeded: Math.ceil(visitors / 75),
      toiletsNow: TOILETS_NOW,
      wasteKg: Math.round(visitors * 0.6),
      rangers: Math.ceil(visitors / 150),
    };
  });
  res.json({ days, toiletsNow: TOILETS_NOW });
});

app.post("/api/reset", (_req, res) => {
  db.reset();
  res.json({ ok: true });
});

/* ── Change counter for live updates (clients poll; avoids per-host connection limits with many iframes) ── */
let version = 0;
events.on("event", () => version++);
app.get("/api/version", (_req, res) => {
  res.set("Cache-Control", "no-store");
  res.json({ v: version });
});

/* ── Static client (production) ── */
const dist = path.resolve("dist");
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(dist, "index.html")));
}

const port = Number(process.env.PORT) || 3001;
startTelegram();
app.listen(port, () => {
  console.log(`[qonaq] api on http://localhost:${port} · AI engine: ${aiEngine()}`);
});
