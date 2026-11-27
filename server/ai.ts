import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import type { Booking, BookingItem, Provider, TripPlan } from "../shared/types.js";
import { PROVIDER_TYPES, itemPrice } from "../shared/types.js";
import { translitName } from "../shared/translit.js";

/** QONAQ_MODEL overrides the model (e.g. claude-sonnet-5-5 for faster on-stage answers). */
const MODEL = process.env.QONAQ_MODEL?.trim() || "claude-opus-5-5";
type Effort = "low" | "medium" | "high";
/** QONAQ_EFFORT=low|medium|high — low keeps on-stage answers fast. */
const EFFORT: Effort = (["low", "medium", "high"] as const).find((e) => e === process.env.QONAQ_EFFORT) ?? "low";

export type Engine = "claude" | "demo";

let client: Anthropic | null = null;
export function aiEngine(): Engine {
  // Hosting dashboards often keep a trailing newline/space from copy-paste; that breaks the HTTP header.
  // Keys are [A-Za-z0-9_-] only, so drop anything else (newlines mid-key, zero-width chars, quotes).
  const raw = process.env.ANTHROPIC_API_KEY ?? "";
  const apiKey = raw.replace(/[^A-Za-z0-9_-]/g, "");
  if (!apiKey) return "demo";
  if (!client) {
    const dropped = raw.length - apiKey.length;
    console.log(`[ai] key loaded: ${apiKey.length} chars${dropped ? `, removed ${dropped} stray character(s)` : ""}`);
  }
  // Stage-friendly limits: one retry, 60 s cap, then the demo engine takes over.
  client ??= new Anthropic({ apiKey, maxRetries: 1, timeout: 60_000 });
  return "claude";
}

/** Never let a secret reach the logs (error messages can echo request headers). */
export function redact(s: string) {
  return s.replace(/sk-ant-[A-Za-z0-9_-]+/g, "sk-ant-…").replace(/\d{6,}:[A-Za-z0-9_-]{20,}/g, "<telegram-token>");
}

async function structured<S extends z.ZodType>(
  schema: S,
  system: string,
  messages: Anthropic.MessageParam[],
  effort: Effort,
): Promise<z.infer<S> | null> {
  if (aiEngine() !== "claude" || !client) return null;
  const t0 = Date.now();
  try {
    const res = await client.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      system,
      messages,
      output_config: { effort, format: zodOutputFormat(schema) },
    });
    console.log(`[ai] ${MODEL} ${effort}: ${Date.now() - t0} ms, in ${res.usage.input_tokens} / out ${res.usage.output_tokens} tokens`);
    if (res.stop_reason === "refusal" || res.stop_reason === "max_tokens") {
      console.warn(`[ai] stop_reason=${res.stop_reason}, falling back to demo engine`);
      return null;
    }
    return (res.parsed_output as z.infer<S> | null) ?? null;
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) console.error("[ai] invalid ANTHROPIC_API_KEY");
    else if (err instanceof Anthropic.RateLimitError) console.error("[ai] rate limited");
    else if (err instanceof Anthropic.APIError) console.error(`[ai] API error ${err.status}: ${redact(err.message)}`);
    else console.error("[ai] request failed:", redact(String((err as Error)?.message ?? err)));
    return null;
  }
}

/* ───────────────────────── 1. Host onboarding: voice → listing ───────────────────────── */

const i18n = z.object({ zh: z.string(), en: z.string(), ru: z.string(), kk: z.string() });
const ListingSchema = z.object({
  type: z.enum(PROVIDER_TYPES as [string, ...string[]]),
  owner_name: z.string(),
  village: z.string(),
  price_kzt: z.number(),
  unit: z.enum(["night", "person", "trip", "day"]),
  capacity: z.number(),
  emoji: z.string(),
  title: i18n,
  description: i18n,
  highlights: z.object({
    zh: z.array(z.string()),
    en: z.array(z.string()),
    ru: z.array(z.string()),
    kk: z.array(z.string()),
  }),
  xhs_post: z.string(),
  tags: z.array(z.string()),
});

export type ListingDraft = Omit<Provider, "id" | "phone" | "createdAt">;

const LISTING_SYSTEM = `You help small rural tourism providers in Kazakhstan (guesthouses, horse rides, drivers, home dinners, guides, yurts) near Kolsay and Kaindy lakes get found by Chinese tourists.
The host dictated a short voice message in Kazakh or Russian (speech-to-text, may contain recognition errors). Turn it into a listing.

Rules:
- Use only facts the host stated, in every language and in the post. Do not invent prices, amenities, food, views, distances or closeness to the lakes, or capacity. Translate faithfully: шай/чай is tea (茶), not milk tea, unless the host said milk (сүт/молоко). It is fine to say the place is in Saty village (萨特村). If the price is missing, set price_kzt to 0. If capacity is missing, use a modest typical value (stay 4, horse 6, food 8, transfer 4, guide 8, yurt 4).
- "мың" / "тысяч" means ×1000. Prices are in tenge (KZT).
- unit: stay/yurt → "night"; horse/food → "person"; transfer → "trip"; guide → "day", unless the host says otherwise.
- host_lang is not needed; owner_name is the person's first name as spoken (Cyrillic).
- title and description in four languages: zh (Simplified Chinese, natural for mainland tourists), en, ru, kk (Kazakh Cyrillic). Description: 1–2 sentences.
- Use Chinese place names: Kolsay 科尔赛湖, Kaindy 凯因迪湖, Saty 萨特村, Almaty 阿拉木图, Charyn 恰伦峡谷.
- highlights: 3 short items per language.
- xhs_post: a Xiaohongshu (小红书) style post in Chinese, 4–6 short lines with a few emoji, price line with 坚戈, and 3 hashtags.
- emoji: a single emoji that represents the offer. Never use flag emoji anywhere (they render as letters on Windows).
- tags: 2–4 lowercase English keywords.`;

export async function createListing(transcript: string, hostLang: "kk" | "ru"): Promise<{ draft: ListingDraft; engine: Engine }> {
  const out = await structured(
    ListingSchema,
    LISTING_SYSTEM,
    [{ role: "user", content: `Host language: ${hostLang === "kk" ? "Kazakh" : "Russian"}\nTranscript:\n${transcript}` }],
    EFFORT,
  );
  if (out) {
    return {
      engine: "claude",
      draft: {
        type: out.type as Provider["type"],
        ownerName: out.owner_name || "Хозяин",
        village: out.village || "Саты",
        hostLang,
        priceKzt: Math.max(0, Math.round(out.price_kzt)),
        unit: out.unit,
        capacity: Math.max(1, Math.round(out.capacity)),
        emoji: noFlags(out.emoji).trim() || "🏡",
        title: mapI18n(out.title, noFlags),
        description: mapI18n(out.description, noFlags),
        highlights: {
          zh: out.highlights.zh.map(noFlags),
          en: out.highlights.en.map(noFlags),
          ru: out.highlights.ru.map(noFlags),
          kk: out.highlights.kk.map(noFlags),
        },
        xhsPost: noFlags(out.xhs_post),
        tags: out.tags,
        source: transcript,
      },
    };
  }
  return { engine: "demo", draft: demoListing(transcript, hostLang) };
}

/* ───────────────────────── 2. Tourist request → trip package ───────────────────────── */

const PlanSchema = z.object({
  party_size: z.number(),
  nights: z.number(),
  date_from: z.string(),
  items: z.array(
    z.object({
      provider_id: z.string(),
      day: z.number(),
      time: z.string(),
      qty: z.number(),
      title_zh: z.string(),
      note_zh: z.string(),
    }),
  ),
  reply_zh: z.string(),
  reply_ru: z.string(),
  summary_ru: z.string(),
  unmet_zh: z.string(),
});

function catalogForPrompt(providers: Provider[]) {
  return providers.map((p) => ({
    id: p.id,
    type: p.type,
    owner: p.ownerName,
    village: p.village,
    title_zh: p.title.zh,
    title_ru: p.title.ru,
    description_ru: p.description.ru,
    price_kzt: p.priceKzt,
    unit: p.unit,
    capacity: p.capacity,
  }));
}

function plannerSystem(today: string, providers: Provider[]) {
  return `You are Qonaq, a trip coordinator for Saty village and the Kolsay / Kaindy lakes in Kazakhstan. Chinese tourists write to you in Chinese. You assemble a trip package only from the local providers in the catalog below and write the reply in Simplified Chinese.

Today is ${today}. If the tourist gives no date, plan for the coming Saturday.

Catalog (JSON):
${JSON.stringify(catalogForPrompt(providers))}

Rules:
- Use only provider ids from the catalog. Never invent providers, prices or services. If something the tourist wants is not in the catalog, say so honestly in unmet_zh (Chinese, one sentence) and leave it out; otherwise unmet_zh is "".
- Default party_size 2 and nights 1 if not stated.
- Accommodation: one stay or yurt provider per night. If the party is larger than a provider's capacity, pick another stay/yurt for the extra guests too.
- Include a transfer from Almaty (day 1 morning) and back (last day) when the tourist is coming from Almaty or doesn't say how they arrive: one item per direction, qty 1.
- qty: night → number of nights at that place; person → number of people taking part; trip → 1 per direction; day → number of guide days.
- day is 1-based within the trip; time is "HH:MM" 24h. Order items by day and time. Make the schedule realistic (Almaty→Saty is ~4.5 h; horse trip to Kaindy ~3 h; dinner at 19:00).
- title_zh: short Chinese title of the item. note_zh: one short sentence for the tourist.
- Special requests (diet, children, beginners, elderly) are passed on to the hosts automatically after you answer; mention in reply_zh which ones you passed on. Never promise anything a host's catalog entry does not offer.
- reply_zh: a warm, concise reply in Chinese, 2–3 short sentences: the plan in brief, plus which special requests were passed on to hosts (only if the tourist made any; otherwise say nothing about requests). Do not repeat every time and detail; the plan card shows them. No flag emoji. Do NOT state the total price or any sums; the app shows prices itself.
- reply_ru: the same reply translated into Russian (shown to Kazakh jury/hosts as a subtitle).
- summary_ru: one sentence in Russian summarizing the request for the village coordinator.
- If the tourist's latest message changes the plan, return the full updated plan.`;
}

export interface ChatTurn {
  role: "tourist" | "qonaq";
  text: string;
}

export interface HostNote {
  providerId: string;
  day: number;
  time: string;
  noteRu: string;
  noteKk: string;
}

/** dd.mm of trip day N. */
function tripDate(dateFrom: string, day: number) {
  const d = new Date(dateFrom + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + day - 1);
  return `${String(d.getUTCDate()).padStart(2, "0")}.${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** Instant, factual host note so an order is never empty while Claude writes the personal one. */
function templateNote(it: BookingItem, p: Provider, party: number, dateFrom: string): { ru: string; kk: string } {
  const when = `${tripDate(dateFrom, it.day)}, ${it.time}`;
  const lunch = Number(it.time.slice(0, 2)) < 16;
  const what: Record<Provider["type"], { ru: string; kk: string }> = {
    stay: { ru: `заселение на ${it.qty} ноч.`, kk: `${it.qty} түнге орналасу` },
    yurt: { ru: `ночёвка в юрте, ${it.qty} ноч.`, kk: `киіз үйде ${it.qty} түн` },
    food: lunch ? { ru: `обед на ${it.qty} чел.`, kk: `түскі ас, ${it.qty} адам` } : { ru: `ужин на ${it.qty} чел.`, kk: `кешкі ас, ${it.qty} адам` },
    horse: { ru: `конная прогулка, ${it.qty} чел.`, kk: `атпен серуен, ${it.qty} адам` },
    transfer: { ru: "трансфер", kk: "трансфер" },
    guide: { ru: `гид на ${it.qty} дн.`, kk: `${it.qty} күнге гид` },
  };
  const w = what[p.type];
  const end = (x: string) => (x.endsWith(".") ? x : x + ".");
  return { ru: end(`${party} гостя(ей) из Китая, ${when}: ${w.ru}`), kk: end(`Қытайдан ${party} қонақ, ${when}: ${w.kk}`) };
}

const NotesSchema = z.object({
  notes: z.array(z.object({ index: z.number(), note_ru: z.string(), note_kk: z.string() })),
});

const NOTES_SYSTEM = `You are Qonaq, the coordinator of Saty village (Kolsay / Kaindy lakes, Kazakhstan). A Chinese tourist group has a trip plan; each item is served by a local host. For every item write the host's part of the order: note_ru in Russian and note_kk in Kazakh (Cyrillic, natural rural Kazakh).
- 1–2 short sentences, addressed to the host: who is coming (from China), how many people, the date and time, what exactly to do.
- Add only the special requests from the tourist's messages that matter to THIS host: diet for those who feed guests (food, stay, yurt); children, elderly or beginners for horse rides and guides; pick-up details for transfers. Never invent requests the tourist did not make.
- Return one entry per item, using the item's index.`;

/** Phase 2: personal kk/ru notes for each host. Runs in the background while the tourist reads the plan. */
async function writeHostNotes(conversation: ChatTurn[], plan: TripPlan, providers: Provider[]): Promise<HostNote[] | null> {
  // Snapshot: booking items may change (decline → replacement) while Claude is writing.
  const keys = plan.items.map((it) => ({ providerId: it.providerId, day: it.day, time: it.time }));
  const items = plan.items.map((it, index) => {
    const p = providers.find((x) => x.id === it.providerId)!;
    return {
      index,
      host: p.ownerName,
      service: p.title.ru,
      type: p.type,
      date: tripDate(plan.dateFrom, it.day),
      time: it.time,
      qty: `${it.qty} × ${p.unit}`,
      for_tourist_zh: it.noteZh,
    };
  });
  const request = conversation.filter((t) => t.role === "tourist").map((t) => t.text).join("\n");
  const out = await structured(
    NotesSchema,
    NOTES_SYSTEM,
    [{ role: "user", content: `Tourist messages (Chinese):\n${request}\n\nParty size: ${plan.partySize}, nights: ${plan.nights}.\nItems (JSON):\n${JSON.stringify(items)}` }],
    EFFORT,
  );
  if (!out) return null;
  return out.notes
    .filter((n) => keys[n.index] && n.note_ru.trim() && n.note_kk.trim())
    .map((n) => ({
      ...keys[n.index],
      noteRu: noFlags(n.note_ru),
      noteKk: noFlags(n.note_kk),
    }));
}

export async function planTrip(
  conversation: ChatTurn[],
  providers: Provider[],
  today: string,
): Promise<{ plan: TripPlan; engine: Engine; hostNotes?: Promise<HostNote[] | null> }> {
  const messages: Anthropic.MessageParam[] = conversation.map((t) => ({
    role: t.role === "tourist" ? "user" : "assistant",
    content: t.text,
  }));
  const out = await structured(PlanSchema, plannerSystem(today, providers), messages, EFFORT);
  if (out) {
    const plan = finalizePlan(
      {
        partySize: out.party_size,
        nights: out.nights,
        dateFrom: out.date_from,
        replyZh: noFlags(out.reply_zh),
        replyRu: noFlags(out.reply_ru),
        summaryRu: out.summary_ru,
        unmetZh: out.unmet_zh,
        items: out.items.map((i) => ({
          providerId: i.provider_id,
          day: i.day,
          time: i.time,
          qty: i.qty,
          priceKzt: 0,
          titleZh: noFlags(i.title_zh),
          noteZh: noFlags(i.note_zh),
          noteRu: "",
          noteKk: "",
          status: "pending",
        })),
        totalKzt: 0,
      },
      providers,
      today,
    );
    if (plan.items.length > 0) {
      for (const it of plan.items) {
        const t = templateNote(it, providers.find((p) => p.id === it.providerId)!, plan.partySize, plan.dateFrom);
        it.noteRu = t.ru;
        it.noteKk = t.kk;
      }
      return { engine: "claude", plan, hostNotes: writeHostNotes(conversation, plan, providers) };
    }
  }
  const lastTourist = conversation.filter((t) => t.role === "tourist").map((t) => t.text).join("\n");
  return { engine: "demo", plan: demoPlan(lastTourist, providers, today) };
}

function mapI18n<T extends Record<string, string>>(o: T, f: (s: string) => string): T {
  return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, f(v)])) as T;
}

/** Windows shows regional-indicator flags as letters ("CN"), so drop them from generated text. */
export function noFlags(s: string) {
  return s.replace(/[\u{1F1E6}-\u{1F1FF}]{2}/gu, "").replace(/ {2,}/g, " ");
}

/** Validate model output against the catalog and compute prices on the server. */
export function finalizePlan(plan: TripPlan, providers: Provider[], today: string): TripPlan {
  const party = clampInt(plan.partySize, 1, 30, 2);
  const nights = clampInt(plan.nights, 1, 14, 1);
  const dateFrom = /^\d{4}-\d{2}-\d{2}$/.test(plan.dateFrom) ? plan.dateFrom : nextSaturday(today);
  const items: BookingItem[] = [];
  for (const it of plan.items) {
    const p = providers.find((x) => x.id === it.providerId);
    if (!p) continue;
    let qty: number;
    if (p.unit === "person") qty = party;
    else if (p.unit === "night") qty = clampInt(it.qty, 1, nights, nights);
    else if (p.unit === "day") qty = clampInt(it.qty, 1, nights + 1, 1);
    else qty = 1;
    items.push({
      ...it,
      day: clampInt(it.day, 1, nights + 1, 1),
      time: /^\d{1,2}:\d{2}$/.test(it.time) ? it.time : "12:00",
      qty,
      priceKzt: itemPrice(p, qty),
      status: "pending",
    });
  }
  items.sort((a, b) => a.day - b.day || a.time.localeCompare(b.time));
  return {
    ...plan,
    partySize: party,
    nights,
    dateFrom,
    items,
    totalKzt: items.reduce((s, i) => s + i.priceKzt, 0),
  };
}

function clampInt(v: unknown, min: number, max: number, dflt: number) {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return dflt;
  return Math.min(max, Math.max(min, n));
}

export function nextSaturday(today: string) {
  const d = new Date(today + "T00:00:00Z");
  const add = (6 - d.getUTCDay() + 7) % 7 || 7;
  d.setUTCDate(d.getUTCDate() + add);
  return d.toISOString().slice(0, 10);
}

/* ───────────────────────── Demo engine (no API key / offline stage fallback) ───────────────────────── */

const CN_NUM: Record<string, number> = { 一: 1, 两: 2, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };

function cnNumberBefore(text: string, suffixes: string[]): number | null {
  for (const s of suffixes) {
    const m = text.match(new RegExp(`(\\d+|[一两二三四五六七八九十])\\s*(?:个)?${s}`));
    if (m) return /\d/.test(m[1]) ? Number(m[1]) : CN_NUM[m[1]] ?? null;
  }
  return null;
}

interface Wishes {
  party: number;
  nights: number;
  yurt: boolean;
  horse: boolean;
  guide: boolean;
  noTransfer: boolean;
  childAge: number | null;
  child: boolean;
  veg: boolean;
  beginner: boolean;
  elderly: boolean;
  chinese: boolean;
}

function readWishes(text: string): Wishes {
  const family = text.match(/一家(\d+|[一两二三四五六七八九十])口/);
  const party =
    (family ? (/\d/.test(family[1]) ? Number(family[1]) : CN_NUM[family[1]]) : null) ??
    cnNumberBefore(text, ["人", "位", "口"]) ??
    2;
  const nights = cnNumberBefore(text, ["晚", "夜"]) ?? Math.max(1, (cnNumberBefore(text, ["天"]) ?? 2) - 1);
  const age = text.match(/(\d+)\s*岁的?(?:孩子|小孩|儿童|宝宝|女儿|儿子)/);
  const child = /孩子|小孩|儿童|宝宝|女儿|儿子/.test(text);
  return {
    party,
    nights,
    yurt: /毡房|蒙古包|帐篷|星星|星空/.test(text),
    horse: /骑马|马/.test(text),
    guide: /徒步|向导|导游|爬山/.test(text),
    noTransfer: /自驾|租车|我们有车|自己开车/.test(text),
    childAge: child && age ? Number(age[1]) : null,
    child,
    veg: /素食|吃素|不吃肉/.test(text),
    beginner: /新手|第一次骑|不会骑/.test(text),
    elderly: /老人|父母|爷爷|奶奶|外婆|外公/.test(text),
    chinese: /中文|汉语|普通话/.test(text),
  };
}

const UNMET: [RegExp, string][] = [
  [/滑雪/, "萨特村目前没有提供滑雪的家庭，这次行程里没有安排。"],
  [/温泉/, "村里没有温泉，可以用艾古丽家的传统桑拿（巴尼亚）代替。"],
  [/酒店|宾馆|五星/, "萨特村没有酒店，我们为您安排的是当地家庭民宿和毡房。"],
  [/直升机|热气球/, "目前村里没有直升机或热气球服务。"],
];

function demoPlan(text: string, providers: Provider[], today: string): TripPlan {
  const w = readWishes(text);
  const { party, nights } = w;
  const byType = (t: Provider["type"]) => providers.filter((p) => p.type === t);

  // Special requests, translated for the hosts.
  const extrasRu: string[] = [];
  const extrasKk: string[] = [];
  const extrasZh: string[] = [];
  if (w.child) {
    extrasRu.push(w.childAge ? `с ребёнком ${w.childAge} лет` : "с ребёнком");
    extrasKk.push(w.childAge ? `${w.childAge} жастағы баламен` : "баламен");
    extrasZh.push(w.childAge ? `有${w.childAge}岁的孩子` : "有孩子同行");
  }
  if (w.elderly) {
    extrasRu.push("есть пожилые гости");
    extrasKk.push("егде жастағы қонақтар бар");
    extrasZh.push("有老人同行");
  }
  if (w.veg) extrasZh.push("有人吃素");
  // Diet matters only to hosts who feed the guests.
  const vegRu = "есть вегетарианец — нужно блюдо без мяса";
  const vegKk = "ет жемейтін қонақ бар — етсіз тағам керек";
  const group = (p: Provider) => {
    const feeds = w.veg && (p.type === "food" || p.type === "stay" || p.type === "yurt");
    const ru = [...extrasRu, ...(feeds ? [vegRu] : [])];
    const kk = [...extrasKk, ...(feeds ? [vegKk] : [])];
    return {
      ru: `${party} гостя(ей) из Китая${ru.length ? ", " + ru.join(", ") : ""}`,
      kk: `Қытайдан ${party} қонақ${kk.length ? ", " + kk.join(", ") : ""}`,
    };
  };

  const items: BookingItem[] = [];
  const add = (p: Provider | undefined, day: number, time: string, qty: number, titleZh: string, noteZh: string, ru: string, kk: string) => {
    if (!p) return;
    const g = group(p);
    items.push({ providerId: p.id, day, time, qty, priceKzt: 0, titleZh, noteZh, noteRu: `${g.ru}. ${ru}`, noteKk: `${g.kk}. ${kk}`, status: "pending" });
  };

  const transfer = byType("transfer")[0];
  if (!w.noTransfer && transfer) {
    add(transfer, 1, "08:00", 1, "阿拉木图 → 萨特村接送", "早上8点在阿拉木图酒店门口接您，途中在恰伦峡谷停留拍照。",
      "Забрать у отеля в Алматы в 08:00, по пути остановка на Чарыне.",
      "Алматыдағы қонақүйден 08:00-де алу, жолда Шарында аялдама.");
  }

  // Accommodation: fill capacity, yurt first if the tourist asked for it.
  const beds = [...(w.yurt ? byType("yurt") : []), ...byType("stay").sort((a, b) => b.capacity - a.capacity), ...(w.yurt ? [] : byType("yurt"))];
  let placed = 0;
  for (const p of beds) {
    if (placed >= party) break;
    const zh = p.type === "yurt" ? `入住毡房${nights}晚，晚上可以看星空。` : `入住${nights}晚，主人会准备热茶迎接您。`;
    add(p, 1, "13:30", nights, p.title.zh, zh, `Заезд в 13:30, ${nights} ноч.`, `13:30-да кіру, ${nights} түн.`);
    placed += p.capacity;
  }

  const rideDay = Math.min(2, nights + 1);
  if (w.horse || !w.guide) {
    const calm = w.beginner || w.child || w.elderly;
    add(byType("horse")[0], rideDay, "10:00", party, "骑马去凯因迪湖",
      `当地牧民带路，往返约3小时${calm ? "，已请主人准备温顺的马" : "，新手也可以"}。`,
      `Конная прогулка к Кайынды в 10:00${calm ? ", нужны спокойные лошади" : ""}.`,
      `Қайыңдыға атпен серуен 10:00-де${calm ? ", жуас аттар керек" : ""}.`);
  }
  if (w.guide) {
    const g = byType("guide")[0];
    add(g, 1, "15:00", 1, "科尔赛湖徒步", `向导${g ? translit(g.ownerName) : ""}带您从一号湖走向二号湖${w.chinese ? "，他会说简单中文" : ""}。`,
      `Поход Кольсай 1 → 2 в 15:00${w.chinese ? ", гости просят гида с китайским" : ""}.`,
      `Көлсай 1 → 2 жаяу серуен 15:00-де${w.chinese ? ", қонақтар қытайша сөйлейтін гид сұрайды" : ""}.`);
  }
  // A home dinner is the core "village" experience, so the demo engine always offers it.
  add(byType("food")[0], 1, "19:00", party, w.veg ? "哈萨克家宴 · 素食" : "哈萨克家宴 · 手抓肉",
    w.veg ? "在哈萨克家庭里吃晚饭，主人会准备素食。" : "在哈萨克家庭里吃手抓肉，喝奶茶。",
    `Ужин в 19:00${w.veg ? ", без мяса" : ""}.`, `Кешкі ас 19:00-де${w.veg ? ", етсіз" : ""}.`);
  if (!w.noTransfer && transfer) {
    add(transfer, nights + 1, "15:00", 1, "萨特村 → 阿拉木图", "下午3点出发返回阿拉木图。",
      "Обратно в Алматы, выезд в 15:00.", "Алматыға қайту, 15:00-де шығу.");
  }

  const unmet = UNMET.filter(([re]) => re.test(text)).map(([, zh]) => zh).join(" ");
  const rideZh = w.horse || !w.guide ? "骑马去凯因迪湖看水下森林，" : "";
  const rideRu = w.horse || !w.guide ? "конная прогулка к озеру Кайынды, " : "";
  const stayZh = w.yurt ? "住传统毡房" : "住在当地家庭民宿";
  const stayRu = w.yurt ? "ночёвка в юрте" : "ночёвка в местном гостевом доме";
  const extrasLine = extrasZh.length ? `我已经告诉主人：${extrasZh.join("，")}。` : "";
  const allRu = [...extrasRu, ...(w.veg ? ["есть вегетарианец"] : [])];
  const extrasLineRu = allRu.length ? `Я уже передал хозяевам: ${allRu.join(", ")}.` : "";

  return finalizePlan(
    {
      partySize: party,
      nights,
      dateFrom: nextSaturday(today),
      replyZh: `您好！欢迎来到萨特村 🏔️ 我为您${party}位安排了${nights}晚的行程：${stayZh}，${rideZh}${w.guide ? "跟向导徒步科尔赛湖，" : ""}晚上在哈萨克人家里吃饭。${extrasLine}所有服务都由村里的家庭提供，预订后主人们会直接收到订单。`,
      replyRu: `Здравствуйте! Добро пожаловать в Саты 🏔️ Я собрал для вас (${party} чел.) программу на ${nights} ноч.: ${stayRu}, ${rideRu}${w.guide ? "поход с гидом на Кольсай, " : ""}вечером ужин в казахской семье. ${extrasLineRu} Все услуги оказывают семьи из села — после брони хозяева сразу получат заказ.`.replace(/\s+/g, " "),
      summaryRu: `Группа ${party} чел. из Китая, ${nights} ноч.${allRu.length ? ", " + allRu.join(", ") : ""}.`,
      unmetZh: unmet,
      items,
      totalKzt: 0,
    },
    providers,
    today,
  );
}

/** Pick a provider to take over an item a host declined: same type first, then the other kind of bed. */
export function findReplacement(booking: Booking, declined: BookingItem, providers: Provider[]): Provider | undefined {
  const declinedProvider = providers.find((p) => p.id === declined.providerId);
  if (!declinedProvider) return undefined;
  const busy = new Set(booking.items.filter((i) => i.status !== "declined").map((i) => i.providerId));
  const refused = new Set(booking.items.filter((i) => i.status === "declined").map((i) => i.providerId));
  const isBed = (p?: Provider) => p?.type === "stay" || p?.type === "yurt";
  // Beds still held by other hosts; the replacement must cover the rest of the party.
  const otherBeds = [...busy]
    .map((id) => providers.find((p) => p.id === id))
    .filter((p): p is Provider => isBed(p) && p!.id !== declinedProvider.id)
    .reduce((s, p) => s + p.capacity, 0);
  const needBeds = isBed(declinedProvider) ? Math.max(0, booking.partySize - otherBeds) : 0;
  const kinds: Provider["type"][] =
    declinedProvider.type === "stay" ? ["stay", "yurt"] : declinedProvider.type === "yurt" ? ["yurt", "stay"] : [declinedProvider.type];
  for (const kind of kinds) {
    const alt = providers
      .filter((p) => p.type === kind && !busy.has(p.id) && !refused.has(p.id) && p.capacity >= needBeds)
      .sort((a, b) => b.capacity - a.capacity)[0];
    if (alt) return alt;
  }
  return undefined;
}

const TYPE_RULES: [RegExp, Provider["type"]][] = [
  [/киіз үй|юрт/i, "yurt"],
  [/\bат\b|аттар|жылқы|лошад|конн/i, "horse"],
  [/тамақ|ас беремін|бешбармақ|бешбармак|ужин|кормлю|дастархан/i, "food"],
  [/көлік|машина|минивэн|трансфер|жеткіземін|вожу|отвезу/i, "transfer"],
  [/гид|жол көрсет|поход|экскурс/i, "guide"],
];

const translit = translitName;

function demoListing(text: string, hostLang: "kk" | "ru"): ListingDraft {
  const type = TYPE_RULES.find(([re]) => re.test(text))?.[1] ?? "stay";
  const name =
    text.match(/(?:атым|меня зовут|я\s*[-—]?)\s+([А-ЯЁӘІҢҒҮҰҚӨҺ][а-яёәіңғүұқөһ]+)/u)?.[1] ??
    text.match(/^([А-ЯЁӘІҢҒҮҰҚӨҺ][а-яёәіңғүұқөһ]+)/u)?.[1] ??
    "Хозяин";
  let price = 0;
  const priced = text.match(/(\d[\d\s]*?)\s*(мың|тысяч|тыс)/i);
  const tenge = text.match(/(\d[\d\s]*\d|\d)\s*(?:теңге|тенге|тг|₸)/i);
  if (priced) price = Number(priced[1].replace(/\s/g, "")) * 1000;
  else if (tenge) price = Number(tenge[1].replace(/\s/g, ""));
  else price = Math.max(0, ...(text.match(/\d{4,}/g) ?? []).map(Number));
  const cap = Number(text.match(/(\d+)\s*(?:адам|кісі|человек|гост|қонақ)/i)?.[1] ?? 0) ||
    (Number(text.match(/(\d+)\s*(?:бөлме|комнат)/i)?.[1] ?? 0) * 2) || 4;
  const unit: Provider["unit"] = type === "stay" || type === "yurt" ? "night" : type === "transfer" ? "trip" : type === "guide" ? "day" : "person";
  const banya = /монша|баня/i.test(text);
  const lat = translit(name); // Chinese/English readers get Latin, not Cyrillic
  const t = {
    stay: { zh: `${lat}家庭民宿 · 萨特村`, en: `${lat}'s Guesthouse · Saty`, ru: `Гостевой дом «${name}» · Саты`, kk: `«${name}» қонақ үйі · Саты`, e: "🏡" },
    yurt: { zh: `${lat}的毡房 · 科尔赛湖`, en: `${lat}'s Yurt · Kolsay`, ru: `Юрта ${name} · Кольсай`, kk: `${name} киіз үйі · Көлсай`, e: "⛺" },
    horse: { zh: `${lat}骑马之旅`, en: `${lat}'s Horse Trips`, ru: `Конные прогулки · ${name}`, kk: `${name} · атпен серуен`, e: "🐎" },
    food: { zh: `${lat}家宴`, en: `${lat}'s Home Dinner`, ru: `Домашний ужин у ${name}`, kk: `${name} үйіндегі дастархан`, e: "🍲" },
    transfer: { zh: `${lat}接送服务`, en: `${lat} Transfer`, ru: `Трансфер · ${name}`, kk: `${name} · трансфер`, e: "🚐" },
    guide: { zh: `向导${lat}`, en: `Guide ${lat}`, ru: `Гид ${name}`, kk: `Гид ${name}`, e: "🧭" },
  }[type];
  const hl = banya
    ? { zh: ["传统桑拿", "家庭氛围", "山景"], en: ["Banya", "Family atmosphere", "Mountain views"], ru: ["Баня", "Семейная атмосфера", "Вид на горы"], kk: ["Монша", "Отбасылық жылулық", "Тау көрінісі"] }
    : { zh: ["当地家庭", "真实体验", "山景"], en: ["Local family", "Authentic", "Mountain views"], ru: ["Местная семья", "Настоящий опыт", "Вид на горы"], kk: ["Жергілікті отбасы", "Шынайы тәжірибе", "Тау көрінісі"] };
  return {
    type,
    ownerName: name,
    village: "Саты",
    hostLang,
    priceKzt: price,
    unit,
    capacity: cap,
    emoji: t.e,
    title: { zh: t.zh, en: t.en, ru: t.ru, kk: t.kk },
    description: {
      zh: `萨特村当地家庭${lat}提供的服务，离科尔赛湖很近${banya ? "，有传统桑拿" : ""}。最多${cap}人。`,
      en: `Run by ${lat}, a local family in Saty, close to Kolsay Lake${banya ? ", with a traditional banya" : ""}. Up to ${cap} guests.`,
      ru: `Местная семья ${name} в Саты, рядом с Кольсаем${banya ? ", есть баня" : ""}. До ${cap} гостей.`,
      kk: `Сатыдағы ${name} отбасы, Көлсайға жақын${banya ? ", монша бар" : ""}. ${cap} қонаққа дейін.`,
    },
    highlights: hl,
    xhsPost: `${t.e}哈萨克斯坦｜萨特村${lat}家\n真正的当地家庭，离科尔赛湖很近🏔️${banya ? "\n晚上还能蒸传统桑拿～" : ""}\n💰${price ? price.toLocaleString("en-US") + "坚戈" : "价格请咨询"}\n#哈萨克斯坦旅行 #科尔赛湖 #小众目的地`,
    tags: [type, "saty", "kolsay"],
    source: text,
  };
}
