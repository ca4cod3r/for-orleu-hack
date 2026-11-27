import fs from "node:fs";
import path from "node:path";
import { EventEmitter } from "node:events";
import type { Booking, Provider, ServerEvent } from "../shared/types.js";
import { SEED_PROVIDERS } from "./seed.js";

interface Data {
  providers: Provider[];
  bookings: Booking[];
}

const FILE = path.resolve("data", "db.json");

function fresh(): Data {
  return { providers: structuredClone(SEED_PROVIDERS), bookings: [] };
}

function load(): Data {
  try {
    const raw = fs.readFileSync(FILE, "utf8");
    const parsed = JSON.parse(raw) as Data;
    if (Array.isArray(parsed.providers) && Array.isArray(parsed.bookings)) return parsed;
  } catch {
    // first run or corrupt file — start from seed
  }
  return fresh();
}

let data = load();

function save() {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(data, null, 2));
}

export const events = new EventEmitter();
events.setMaxListeners(100);

function emit(e: ServerEvent) {
  events.emit("event", e);
}

export const db = {
  providers: () => data.providers,
  provider: (id: string) => data.providers.find((p) => p.id === id),
  addProvider(p: Provider) {
    data.providers.push(p);
    save();
    emit({ type: "provider", providerId: p.id });
  },
  setProviderChat(id: string, chatId: number | undefined) {
    const p = data.providers.find((x) => x.id === id);
    if (!p) return;
    p.telegramChatId = chatId;
    save();
    emit({ type: "provider", providerId: id });
  },
  bookings: () => data.bookings,
  booking: (id: string) => data.bookings.find((b) => b.id === id),
  upsertBooking(b: Booking) {
    const i = data.bookings.findIndex((x) => x.id === b.id);
    if (i >= 0) data.bookings[i] = b;
    else data.bookings.push(b);
    save();
    emit({ type: "booking", bookingId: b.id });
  },
  setItemStatus(bookingId: string, providerId: string, status: Booking["items"][number]["status"]) {
    const b = this.booking(bookingId);
    if (!b) return undefined;
    for (const it of b.items) if (it.providerId === providerId) it.status = status;
    save();
    emit({ type: "status", bookingId, providerId });
    return b;
  },
  reset() {
    const chats = new Map(data.providers.map((p) => [p.id, p.telegramChatId]));
    data = fresh();
    for (const p of data.providers) if (chats.get(p.id)) p.telegramChatId = chats.get(p.id);
    save();
    emit({ type: "booking" });
  },
};

export function newId(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
}
