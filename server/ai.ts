import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import type { BookingItem, Provider, TripPlan } from "../shared/types.js";
import { PROVIDER_TYPES, itemPrice } from "../shared/types.js";

const MODEL = "claude-opus-5-5";
type Effort = "low" | "medium" | "high";
/** QONAQ_EFFORT=low|medium|high — low keeps on-stage answers fast. */
const EFFORT: Effort = (["low", "medium", "high"] as const).find((e) => e === process.env.QONAQ_EFFORT) ?? "low";

export type Engine = "claude" | "demo";

let client: Anthropic | null = null;
export function aiEngine(): Engine {
  if (!process.env.ANTHROPIC_API_KEY) return "demo";
  // Stage-friendly limits: one retry, 60 s cap, then the demo engine takes over.
  client ??= new Anthropic({ maxRetries: 1, timeout: 60_000 });
  return "claude";
}

async function structured<S extends z.ZodType>(
  schema: S,
  system: string,
  messages: Anthropic.MessageParam[],
  effort: Effort,
): Promise<z.infer<S> | null> {
  if (aiEngine() !== "claude" || !client) return null;
  try {
    const res = await client.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      system,
      messages,
      output_config: { effort, format: zodOutputFormat(schema) },
    });
    if (res.stop_reason === "refusal" || res.stop_reason === "max_tokens") {
      console.warn(`[ai] stop_reason=${res.stop_reason}, falling back to demo engine`);
      return null;
    }
    return (res.parsed_output as z.infer<S> | null) ?? null;
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) console.error("[ai] invalid ANTHROPIC_API_KEY");
    else if (err instanceof Anthropic.RateLimitError) console.error("[ai] rate limited");
    else if (err instanceof Anthropic.APIError) console.error(`[ai] API error ${err.status}: ${err.message}`);
    else console.error("[ai] request failed:", err);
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
- Use only facts the host stated. Do not invent prices, amenities, distances or capacity. If the price is missing, set price_kzt to 0. If capacity is missing, use a modest typical value (stay 4, horse 6, food 8, transfer 4, guide 8, yurt 4).
- "мың" / "тысяч" means ×1000. Prices are in tenge (KZT).
- unit: stay/yurt → "night"; horse/food → "person"; transfer → "trip"; guide → "day", unless the host says otherwise.
- host_lang is not needed; owner_name is the person's first name as spoken (Cyrillic).
- title and description in four languages: zh (Simplified Chinese, natural for mainland tourists), en, ru, kk (Kazakh Cyrillic). Description: 1–2 sentences.
- Use Chinese place names: Kolsay 科尔赛湖, Kaindy 凯因迪湖, Saty 萨特村, Almaty 阿拉木图, Charyn 恰伦峡谷.
- highlights: 3 short items per language.
- xhs_post: a Xiaohongshu (小红书) style post in Chinese, 4–6 short lines with a few emoji, price line with 坚戈, and 3 hashtags.
- emoji: a single emoji that represents the offer.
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
        emoji: out.emoji || "🏡",
        title: out.title,
        description: out.description,
        highlights: out.highlights,
        xhsPost: out.xhs_post,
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
      note_ru: z.string(),
      note_kk: z.string(),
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
- title_zh: short Chinese title of the item. note_zh: one sentence for the tourist.
- note_ru and note_kk: what the host must do, written to the host in Russian and in Kazakh (Cyrillic): who is coming, how many people, when, and any special requests (diet, children, beginners). Keep it to 1–2 sentences.
- reply_zh: a friendly, concise reply in Chinese (3–5 sentences) that explains the plan. Do NOT state the total price or any sums; the app shows prices itself.
- reply_ru: the same reply translated into Russian (shown to Kazakh jury/hosts as a subtitle).
- summary_ru: one sentence in Russian summarizing the request for the village coordinator.
- If the tourist's latest message changes the plan, return the full updated plan.`;
}

export interface ChatTurn {
  role: "tourist" | "qonaq";
  text: string;
}

export async function planTrip(
  conversation: ChatTurn[],
  providers: Provider[],
  today: string,
): Promise<{ plan: TripPlan; engine: Engine }> {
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
        replyZh: out.reply_zh,
        replyRu: out.reply_ru,
        summaryRu: out.summary_ru,
        unmetZh: out.unmet_zh,
        items: out.items.map((i) => ({
          providerId: i.provider_id,
          day: i.day,
          time: i.time,
          qty: i.qty,
          priceKzt: 0,
          titleZh: i.title_zh,
          noteZh: i.note_zh,
          noteRu: i.note_ru,
          noteKk: i.note_kk,
          status: "pending",
        })),
        totalKzt: 0,
      },
      providers,
      today,
    );
    if (plan.items.length > 0) return { engine: "claude", plan };
  }
  const lastTourist = conversation.filter((t) => t.role === "tourist").map((t) => t.text).join("\n");
  return { engine: "demo", plan: demoPlan(lastTourist, providers, today) };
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

function demoPlan(text: string, providers: Provider[], today: string): TripPlan {
  const party = cnNumberBefore(text, ["人", "位"]) ?? 2;
  const nights = cnNumberBefore(text, ["晚", "夜"]) ?? Math.max(1, (cnNumberBefore(text, ["天"]) ?? 2) - 1);
  const byType = (t: Provider["type"]) => providers.filter((p) => p.type === t);
  const wantsYurt = /毡房|蒙古包|帐篷/.test(text);
  const wantsHorse = /骑马|马/.test(text);
  const wantsFood = /吃|美食|饭|菜|手抓肉/.test(text);
  const wantsGuide = /徒步|向导|导游|爬山/.test(text);
  const noTransfer = /自驾|租车|我们有车/.test(text);

  const items: BookingItem[] = [];
  const add = (p: Provider | undefined, day: number, time: string, qty: number, titleZh: string, noteZh: string) => {
    if (!p) return;
    items.push({
      providerId: p.id,
      day,
      time,
      qty,
      priceKzt: 0,
      titleZh,
      noteZh,
      noteRu: `${party} гостя(ей) из Китая, день ${day}, ${time}. ${p.unit === "night" ? `${qty} ноч.` : ""}`.trim(),
      noteKk: `Қытайдан ${party} қонақ, ${day}-күн, ${time}. ${p.unit === "night" ? `${qty} түн.` : ""}`.trim(),
      status: "pending",
    });
  };

  const transfer = byType("transfer")[0];
  if (!noTransfer) add(transfer, 1, "08:00", 1, "阿拉木图 → 萨特村接送", "早上8点在阿拉木图酒店门口接您，途中在恰伦峡谷拍照。");
  const stay = (wantsYurt ? byType("yurt")[0] : undefined) ?? byType("stay").find((p) => p.capacity >= party) ?? byType("stay")[0];
  add(stay, 1, "13:30", nights, stay?.title.zh ?? "住宿", `入住${nights}晚，主人会准备热茶迎接您。`);
  if (wantsHorse || !wantsGuide) add(byType("horse")[0], Math.min(2, nights + 1), "10:00", party, "骑马去凯因迪湖", "当地牧民带路，新手也可以，往返约3小时。");
  if (wantsGuide) add(byType("guide")[0], 1, "15:00", 1, "科尔赛湖徒步", "向导带您从一号湖走向二号湖。");
  // A home dinner is the core "village" experience, so the demo engine always offers it.
  add(byType("food")[0], 1, "19:00", party, "哈萨克家宴 · 手抓肉", "在哈萨克家庭里吃手抓肉，喝奶茶。");
  if (!noTransfer) add(transfer, nights + 1, "15:00", 1, "萨特村 → 阿拉木图", "下午3点出发返回阿拉木图。");

  const plan = finalizePlan(
    {
      partySize: party,
      nights,
      dateFrom: nextSaturday(today),
      replyZh: `您好！欢迎来到萨特村🇰🇿 我为您${party}位安排了${nights}晚的行程：住在当地家庭民宿，${wantsHorse || !wantsGuide ? "骑马去凯因迪湖看水下森林，" : ""}${wantsGuide ? "跟向导徒步科尔赛湖，" : ""}晚上在哈萨克人家里吃手抓肉。所有服务都由村里的家庭提供，确认后主人们会直接收到订单。`,
      replyRu: `Здравствуйте! Добро пожаловать в Саты 🇰🇿 Я собрал для вас (${party} чел.) программу на ${nights} ноч.: ночёвка в местном гостевом доме, ${wantsHorse || !wantsGuide ? "конная прогулка к озеру Кайынды, " : ""}${wantsGuide ? "поход с гидом на Кольсай, " : ""}вечером бешбармак в казахской семье. Все услуги оказывают семьи из села — после подтверждения хозяева сразу получат заказ.`,
      summaryRu: `Группа ${party} чел. из Китая, ${nights} ноч., интересы: ${[wantsHorse && "лошади", wantsFood && "еда", wantsGuide && "поход", wantsYurt && "юрта"].filter(Boolean).join(", ") || "природа"}.`,
      unmetZh: "",
      items,
      totalKzt: 0,
    },
    providers,
    today,
  );
  return plan;
}

const TYPE_RULES: [RegExp, Provider["type"]][] = [
  [/киіз үй|юрт/i, "yurt"],
  [/\bат\b|аттар|жылқы|лошад|конн/i, "horse"],
  [/тамақ|ас беремін|бешбармақ|бешбармак|ужин|кормлю|дастархан/i, "food"],
  [/көлік|машина|минивэн|трансфер|жеткіземін|вожу|отвезу/i, "transfer"],
  [/гид|жол көрсет|поход|экскурс/i, "guide"],
];

const TRANSLIT: Record<string, string> = {
  а: "a", ә: "a", б: "b", в: "v", г: "g", ғ: "gh", д: "d", е: "e", ё: "yo", ж: "zh", з: "z", и: "i", й: "y", і: "i",
  к: "k", қ: "q", л: "l", м: "m", н: "n", ң: "ng", о: "o", ө: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ұ: "u",
  ү: "u", ф: "f", х: "kh", һ: "h", ц: "ts", ч: "ch", ш: "sh", щ: "sch", ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya",
};

function translit(s: string) {
  return [...s]
    .map((ch) => {
      const lo = ch.toLowerCase();
      const t = TRANSLIT[lo];
      if (t === undefined) return ch;
      return ch === lo ? t : t.charAt(0).toUpperCase() + t.slice(1);
    })
    .join("");
}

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
