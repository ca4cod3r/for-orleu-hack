import type { Booking, ItemStatus, Provider } from "../shared/types.js";
import { itemPrice } from "../shared/types.js";
import { translitName } from "../shared/translit.js";
import { findReplacement } from "./ai.js";
import { db } from "./db.js";

export function recomputeTotal(b: Booking) {
  b.totalKzt = b.items.filter((i) => i.status !== "declined").reduce((s, i) => s + i.priceKzt, 0);
}

export interface StatusResult {
  booking: Booking;
  /** false when the host's items were already handed over (e.g. a repeated tap) */
  changed: boolean;
  /** provider that took over a declined order, if any */
  takenBy?: string;
}

function qtyFor(alt: Provider, b: Booking, oldQty: number) {
  if (alt.unit === "person") return b.partySize;
  if (alt.unit === "night") return Math.max(1, Math.min(b.nights, oldQty));
  if (alt.unit === "day") return Math.max(1, Math.min(b.nights + 1, oldQty));
  return 1;
}

/**
 * Set a host's answer on all of their items. When a host declines, Qonaq hands the
 * items to another provider of the same kind (with enough beds), so the trip stays whole.
 */
export function applyStatus(bookingId: string, providerId: string, status: ItemStatus): StatusResult | undefined {
  const b = db.booking(bookingId);
  if (!b) return undefined;
  const mine = b.items.filter((i) => i.providerId === providerId && !i.replacedBy);
  if (mine.length === 0) return { booking: b, changed: false };
  for (const it of mine) it.status = status;

  let takenBy: string | undefined;
  if (status === "declined" && b.status === "booked") {
    const from = db.provider(providerId);
    const alt = findReplacement(b, mine[0], db.providers());
    if (alt && from) {
      takenBy = alt.id;
      const isBed = alt.type === "stay" || alt.type === "yurt";
      // Notes address the host by name ("Айгүл, к вам…"); the new host must see their own name.
      const swap = (s: string, a: string, z: string) => (a && s ? s.split(a).join(z) : s);
      for (const it of mine) {
        it.replacedBy = alt.id;
        const qty = qtyFor(alt, b, it.qty);
        b.items.push({
          ...it,
          providerId: alt.id,
          // beds are titled by the place; activities keep their own title (e.g. outbound vs return transfer)
          titleZh: isBed ? alt.title.zh : it.titleZh,
          // Claude may write names in characters (艾古丽), so a bed swap shows the new place's own description.
          noteZh: isBed ? alt.description.zh : swap(it.noteZh, translitName(from.ownerName), translitName(alt.ownerName)),
          noteRu: swap(it.noteRu ?? "", from.ownerName, alt.ownerName),
          noteKk: swap(it.noteKk ?? "", from.ownerName, alt.ownerName),
          qty,
          priceKzt: itemPrice(alt, qty),
          status: "pending",
          replacedBy: undefined,
          replaces: providerId,
        });
      }
      b.items.sort((x, y) => x.day - y.day || x.time.localeCompare(y.time));
    }
  }
  recomputeTotal(b);
  db.upsertBooking(b);
  return { booking: b, changed: true, takenBy };
}
