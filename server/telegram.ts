// Optional Telegram channel for hosts: orders arrive on a real phone with Accept / Decline buttons.
// Enabled only when TELEGRAM_BOT_TOKEN is set. Uses long polling, so no public URL is needed.
import type { Booking, BookingItem, Provider } from "../shared/types.js";
import { formatKzt } from "../shared/types.js";
import { db } from "./db.js";
import { applyStatus } from "./booking.js";

const KK_MONTHS = ["қаңтар", "ақпан", "наурыз", "сәуір", "мамыр", "маусым", "шілде", "тамыз", "қыркүйек", "қазан", "қараша", "желтоқсан"];
const RU_MONTHS = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];

let token = "";
let username = "";
let offset = 0;
let running = false;

function api<T = unknown>(method: string, body?: unknown): Promise<T> {
  return fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body ?? {}),
  })
    .then((r) => r.json() as Promise<{ ok: boolean; result: T; description?: string }>)
    .then((j) => {
      if (!j.ok) throw new Error(j.description ?? `telegram ${method} failed`);
      return j.result;
    });
}

export function telegramInfo() {
  return { enabled: Boolean(token && username), username };
}

function dayDate(b: Booking, it: BookingItem, lang: "kk" | "ru") {
  const d = new Date(b.dateFrom + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + it.day - 1);
  const m = (lang === "kk" ? KK_MONTHS : RU_MONTHS)[d.getUTCMonth()];
  return `${d.getUTCDate()} ${m}, ${it.time}`;
}

function orderText(b: Booking, p: Provider, items: BookingItem[]) {
  const kk = p.hostLang === "kk";
  const lines = [
    kk ? "🔔 <b>Жаңа тапсырыс · Qonaq</b>" : "🔔 <b>Новый заказ · Qonaq</b>",
    kk ? `👥 Қытайдан ${b.partySize} қонақ (${b.touristName})` : `👥 ${b.partySize} гостя(ей) из Китая (${b.touristName})`,
  ];
  for (const it of items) {
    const nights = p.unit === "night" ? (kk ? ` · ${it.qty} түн` : ` · ${it.qty} ноч.`) : "";
    lines.push(`📅 ${dayDate(b, it, p.hostLang)}${nights}`);
    lines.push(`📝 ${escapeHtml(kk ? it.noteKk : it.noteRu)}`);
  }
  lines.push(`💰 <b>${formatKzt(items.reduce((s, i) => s + i.priceKzt, 0))}</b>`);
  return lines.join("\n");
}

function escapeHtml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Send each host with a linked Telegram chat their part of a booked trip (optionally only some hosts). */
export async function notifyBooking(b: Booking, only?: string[]) {
  if (!token) return;
  const pids = Array.from(new Set(b.items.filter((i) => i.status === "pending").map((i) => i.providerId))).filter(
    (pid) => !only || only.includes(pid),
  );
  await Promise.all(
    pids.map(async (pid) => {
      const p = db.provider(pid);
      if (!p?.telegramChatId) return;
      const kk = p.hostLang === "kk";
      try {
        await api("sendMessage", {
          chat_id: p.telegramChatId,
          text: orderText(b, p, b.items.filter((i) => i.providerId === pid && i.status === "pending")),
          parse_mode: "HTML",
          reply_markup: {
            inline_keyboard: [
              [
                { text: kk ? "✅ Қабылдау" : "✅ Принять", callback_data: `ok:${b.id}:${pid}` },
                { text: kk ? "❌ Бас тарту" : "❌ Отказаться", callback_data: `no:${b.id}:${pid}` },
              ],
            ],
          },
        });
      } catch (err) {
        console.error("[telegram] send failed:", (err as Error).message);
      }
    }),
  );
}

interface Update {
  update_id: number;
  message?: { chat: { id: number }; text?: string; from?: { first_name?: string } };
  callback_query?: { id: string; data?: string; message?: { chat: { id: number }; message_id: number; text?: string } };
}

async function handle(u: Update) {
  if (u.message?.text?.startsWith("/start")) {
    const chatId = u.message.chat.id;
    const pid = u.message.text.split(/\s+/)[1];
    const p = pid ? db.provider(pid) : undefined;
    if (p) {
      db.setProviderChat(p.id, chatId);
      const kk = p.hostLang === "kk";
      await api("sendMessage", {
        chat_id: chatId,
        text: kk
          ? `Сәлем, ${p.ownerName}! 👋 Енді Qonaq тапсырыстары осында келеді.\n«${p.title.kk.replace(/[«»]/g, "")}» карточкаңыз қытай туристеріне көрсетіліп тұр.`
          : `Здравствуйте, ${p.ownerName}! 👋 Теперь заказы Qonaq будут приходить сюда.\nВаша карточка «${p.title.ru.replace(/[«»]/g, "")}» показывается китайским туристам.`,
      });
    } else {
      await api("sendMessage", {
        chat_id: chatId,
        text: "Qonaq · ауыл — один отель.\nОткройте ссылку из приложения хозяина, чтобы привязать свой гостевой дом / Хозяин қосымшасындағы сілтемені ашыңыз.",
      });
    }
    return;
  }
  const cq = u.callback_query;
  if (cq?.data) {
    const [act, bookingId, pid] = cq.data.split(":");
    const status = act === "ok" ? "confirmed" : "declined";
    const r = applyStatus(bookingId, pid, status);
    const b = r?.booking;
    if (r?.takenBy) notifyBooking(r.booking, [r.takenBy]).catch(() => {});
    const p = db.provider(pid);
    const kk = p?.hostLang !== "ru";
    const note = !b
      ? "—"
      : !r?.changed
        ? kk
          ? "ℹ️ Бұл тапсырыс басқа хозяинге берілген."
          : "ℹ️ Этот заказ уже передан другому хозяину."
        : status === "confirmed"
        ? kk
          ? "✅ Сіз қабылдадыңыз. Турист хабарландыру алды."
          : "✅ Вы приняли заказ. Турист получил уведомление."
        : kk
          ? "❌ Сіз бас тарттыңыз. Qonaq басқа хозяин іздейді."
          : "❌ Вы отказались. Qonaq подберёт другого хозяина.";
    await api("answerCallbackQuery", { callback_query_id: cq.id, text: note.slice(0, 190) }).catch(() => {});
    if (cq.message && b && p) {
      await api("editMessageText", {
        chat_id: cq.message.chat.id,
        message_id: cq.message.message_id,
        text: `${orderText(b, p, b.items.filter((i) => i.providerId === pid))}\n\n${note}`,
        parse_mode: "HTML",
      }).catch(() => {});
    }
  }
}

async function loop() {
  while (running) {
    try {
      const updates = await api<Update[]>("getUpdates", { offset, timeout: 25, allowed_updates: ["message", "callback_query"] });
      for (const u of updates) {
        offset = u.update_id + 1;
        await handle(u).catch((e) => console.error("[telegram] handler:", (e as Error).message));
      }
    } catch (err) {
      console.error("[telegram] poll failed:", (err as Error).message);
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
}

export async function startTelegram() {
  token = process.env.TELEGRAM_BOT_TOKEN ?? "";
  if (!token) return;
  try {
    const me = await api<{ username: string }>("getMe");
    username = me.username;
    running = true;
    loop();
    console.log(`[telegram] bot @${username} is polling`);
  } catch (err) {
    console.error("[telegram] disabled:", (err as Error).message);
    token = "";
  }
}
