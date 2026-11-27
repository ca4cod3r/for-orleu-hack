export type Lang = "zh" | "en" | "ru" | "kk";
export type I18n = Record<Lang, string>;

export type ProviderType = "stay" | "horse" | "transfer" | "food" | "guide" | "yurt";

export const PROVIDER_TYPES: ProviderType[] = ["stay", "horse", "transfer", "food", "guide", "yurt"];

export interface Provider {
  id: string;
  type: ProviderType;
  ownerName: string;
  village: string;
  phone: string;
  hostLang: "kk" | "ru";
  priceKzt: number;
  /** Price unit, e.g. per night / per person / per trip */
  unit: "night" | "person" | "trip" | "day";
  capacity: number;
  emoji: string;
  title: I18n;
  description: I18n;
  highlights: Record<Lang, string[]>;
  xhsPost: string;
  tags: string[];
  createdAt: string;
  /** Telegram chat linked via /start <providerId> */
  telegramChatId?: number;
  /** public flag: host linked a Telegram chat (chat id itself is never sent to clients) */
  telegramLinked?: boolean;
  /** original voice/text transcript from onboarding */
  source?: string;
}

export type ItemStatus = "pending" | "confirmed" | "declined";

export interface BookingItem {
  providerId: string;
  day: number; // 1-based day of trip
  time: string; // "15:00"
  qty: number; // nights / persons / trips
  priceKzt: number; // computed by server
  titleZh: string;
  noteZh: string;
  noteRu: string;
  noteKk: string;
  status: ItemStatus;
  /** set on a declined item: provider that took it over */
  replacedBy?: string;
  /** set on a replacement item: provider that declined */
  replaces?: string;
}

export interface Booking {
  id: string;
  createdAt: string;
  touristName: string;
  partySize: number;
  dateFrom: string; // ISO date
  nights: number;
  request: string;
  replyZh: string;
  replyRu: string;
  summaryRu: string;
  unmetZh: string;
  items: BookingItem[];
  totalKzt: number;
  status: "draft" | "booked";
}

export interface TripPlan {
  partySize: number;
  nights: number;
  dateFrom: string;
  replyZh: string;
  replyRu: string;
  summaryRu: string;
  unmetZh: string;
  items: BookingItem[];
  totalKzt: number;
}

export interface ServerEvent {
  type: "provider" | "booking" | "status";
  bookingId?: string;
  providerId?: string;
}

export const UNIT_LABEL: Record<Provider["unit"], Record<Lang, string>> = {
  night: { zh: "每晚", en: "per night", ru: "за ночь", kk: "түнге" },
  person: { zh: "每人", en: "per person", ru: "за человека", kk: "адамға" },
  trip: { zh: "每趟", en: "per trip", ru: "за поездку", kk: "сапарға" },
  day: { zh: "每天", en: "per day", ru: "за день", kk: "күніне" },
};

export const TYPE_LABEL: Record<ProviderType, Record<Lang, string>> = {
  stay: { zh: "民宿", en: "Guesthouse", ru: "Гостевой дом", kk: "Қонақ үй" },
  horse: { zh: "骑马", en: "Horse riding", ru: "Конная прогулка", kk: "Атпен серуен" },
  transfer: { zh: "接送", en: "Transfer", ru: "Трансфер", kk: "Трансфер" },
  food: { zh: "家庭餐", en: "Home dinner", ru: "Домашний ужин", kk: "Үй тағамы" },
  guide: { zh: "向导", en: "Guide", ru: "Гид", kk: "Гид" },
  yurt: { zh: "毡房", en: "Yurt stay", ru: "Юрта", kk: "Киіз үй" },
};

/** Server-side price computation — never trust the model with arithmetic. */
export function itemPrice(p: Provider, qty: number): number {
  return p.priceKzt * Math.max(1, qty);
}

export function formatKzt(n: number): string {
  return n.toLocaleString("ru-RU").replace(/,/g, " ") + " ₸";
}
