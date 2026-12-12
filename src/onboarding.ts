// Agentic onboarding for Mini-Stores and Mini-Programs (29 Nov 2026). An onboarding agent runs set-up: it reads what
// the site reader found, drafts the store or programme, asks the owner only what it couldn't find, and scores how well
// shopping agents can use the result. This file holds the deterministic parts: the draft's shape and limits, and the
// agent-ready score. The model only proposes values; cleanDraft decides what a value may be, and only the owner's own
// taps create, sign or launch anything.

import { MERCHANT_GOALS, MERCHANT_MODELS, PARTNER_FAMILIES, PARTNER_GOALS } from "./profiles.js";

export type OnboardSide = "merchant" | "partner";

/** What the site reader found, as counts and flags (computed by code from the whole read, never by the model). */
export interface SiteStats {
  products: number;
  withImage: number;
  withGtin: number;
  withBrand: number;
  inStock: number;
  bundles: number;
  deliveryDays?: number;
  returnsDays?: number;
  pages: number;
  refused: boolean;
}

export interface OnboardDraft {
  name?: string;
  /** Profile id from the taxonomy (MERCHANT_MODELS or PARTNER_FAMILIES). */
  primary?: string;
  goals: string[];
  // merchant terms (drafts only; the owner signs them)
  deliveryDays?: number;
  returnsDays?: number;
  maxDiscountPct?: number;
  reviewAll?: boolean;
  // partner programme
  accent?: string;
  perkCapMinor?: number;
  cohortSize?: number;
}

export const ONBOARD_LIMITS = { name: 60, deliveryDays: [1, 60], returnsDays: [0, 365], maxDiscountPct: [0, 30], perkCapMinor: [0, 5_000_00], cohortSize: [0, 100_000] } as const;
export const PARTNER_ACCENTS = ["#004466", "#3A2659", "#0A3A5C", "#7A4E9C", "#C2552E", "#1E7A55", "#3B4B57"] as const;

const int = (v: unknown, [lo, hi]: readonly [number, number]) => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : undefined;
};

/** A draft from the model or a browser, cleaned to known fields and their limits. Unknown or bad values are dropped. */
export function cleanDraft(side: OnboardSide, raw: unknown, base: OnboardDraft = { goals: [] }): OnboardDraft {
  const r = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const out: OnboardDraft = { ...base, goals: [...(base.goals ?? [])] };
  if (typeof r.name === "string") { const n = r.name.replace(/[<>\n\r\t]+/g, " ").replace(/\s+/g, " ").trim().slice(0, ONBOARD_LIMITS.name); if (n) out.name = n; }
  const models: readonly { id: string }[] = side === "merchant" ? MERCHANT_MODELS : PARTNER_FAMILIES;
  if (typeof r.primary === "string" && models.some((m) => m.id === r.primary)) out.primary = r.primary;
  const goalIds: readonly string[] = (side === "merchant" ? MERCHANT_GOALS : PARTNER_GOALS).map((g) => g[0]);
  if (Array.isArray(r.goals)) out.goals = [...new Set(r.goals.filter((g): g is string => typeof g === "string" && goalIds.includes(g)))].slice(0, 3);
  if (side === "merchant") {
    const d = int(r.deliveryDays, ONBOARD_LIMITS.deliveryDays); if (d !== undefined) out.deliveryDays = d;
    const rt = int(r.returnsDays, ONBOARD_LIMITS.returnsDays); if (rt !== undefined) out.returnsDays = rt;
    const m = int(r.maxDiscountPct, ONBOARD_LIMITS.maxDiscountPct); if (m !== undefined) out.maxDiscountPct = m;
    if (typeof r.reviewAll === "boolean") out.reviewAll = r.reviewAll;
  } else {
    if (typeof r.accent === "string" && (PARTNER_ACCENTS as readonly string[]).includes(r.accent)) out.accent = r.accent;
    const p = int(r.perkCapMinor, ONBOARD_LIMITS.perkCapMinor); if (p !== undefined) out.perkCapMinor = p;
    const c = int(r.cohortSize, ONBOARD_LIMITS.cohortSize); if (c !== undefined) out.cohortSize = c;
  }
  return out;
}

export interface ReadinessPart { id: string; label: string; got: number; max: number; fix?: string }
export interface Readiness { score: number; parts: ReadinessPart[]; fixes: string[] }

/**
 * How well shopping agents can use the store, 0-100, from counts only. Agents choose what they can check: products
 * with price and stock, a photo, a barcode and brand to match the same item across stores, and clear delivery and
 * returns terms. The same facts always give the same score.
 */
export function agentReadiness(side: OnboardSide, s: SiteStats, d: OnboardDraft, extra: { verified?: boolean; termsSigned?: boolean } = {}): Readiness {
  const share = (n: number) => (s.products > 0 ? Math.min(1, n / s.products) : 0);
  const parts: ReadinessPart[] = [];
  const add = (id: string, label: string, ratio: number, max: number, fix: string) => {
    const got = Math.round(max * Math.max(0, Math.min(1, ratio)));
    parts.push({ id, label, got, max, ...(got < max ? { fix } : {}) });
  };
  if (side === "merchant") {
    add("products", "Products agents can read", s.products >= 20 ? 1 : s.products / 20, 25, s.products ? "Add more products, or connect your shop so every product is read" : "Add products: read your shop, connect it, or upload a file");
    add("photos", "Products with a photo", share(s.withImage), 15, `${Math.max(0, s.products - s.withImage)} products have no photo`);
    add("barcodes", "Products with a barcode (GTIN)", share(s.withGtin), 15, "Add barcodes (GTIN) so agents can match your products across stores");
    add("brand", "Products with a brand", share(s.withBrand), 5, "Add the brand to each product");
    add("stock", "Stock shown", share(s.inStock) > 0 ? 1 : 0, 10, "Say which products are in stock");
    add("delivery", "Delivery days", d.deliveryDays ? 1 : 0, 10, "Set how many days delivery takes");
    add("returns", "Returns days", d.returnsDays !== undefined ? 1 : 0, 10, "Set your returns window");
    add("terms", "Terms signed", extra.termsSigned ? 1 : 0, 5, "Sign your terms with your passkey");
    add("verified", "Website ownership proven", extra.verified ? 1 : 0, 5, "Prove you own the website");
  } else {
    add("profile", "Kind of organisation", d.primary ? 1 : 0, 20, "Say what kind of organisation you are");
    add("goals", "Goals chosen", d.goals.length ? 1 : 0, 20, "Pick what you want FOYU to help you achieve");
    add("name", "Programme name", d.name ? 1 : 0, 10, "Name your programme");
    add("brand", "Brand colour", d.accent ? 1 : 0, 10, "Pick your brand colour");
    add("members", "Members to start with", d.cohortSize ? 1 : 0, 15, "Say how many members join first");
    add("site", "Website read", s.pages > 0 ? 1 : 0, 15, "Let the agent read your website");
    add("verified", "Website ownership proven", extra.verified ? 1 : 0, 10, "Prove you own the website");
  }
  return { score: parts.reduce((a, p) => a + p.got, 0), parts, fixes: parts.filter((p) => p.fix).sort((a, b) => b.max - b.got - (a.max - a.got)).map((p) => p.fix!) };
}

/** What the owner still has to answer, in order: the agent asks one at a time; with no model these are asked as written. */
export function openQuestions(side: OnboardSide, s: SiteStats, d: OnboardDraft): { id: string; question: string; options: string[] }[] {
  const q: { id: string; question: string; options: string[] }[] = [];
  if (!d.goals.length) q.push({ id: "goals", question: "What do you want FOYU to help you achieve first?", options: (side === "merchant" ? MERCHANT_GOALS : PARTNER_GOALS).slice(0, 4).map((g) => g[1]) });
  if (!d.primary) q.push({ id: "primary", question: side === "merchant" ? "Which best describes your business?" : "Which best describes your organisation?", options: (side === "merchant" ? MERCHANT_MODELS : PARTNER_FAMILIES).slice(0, 4).map((m) => m.label) });
  if (side === "merchant") {
    if (!d.deliveryDays) q.push({ id: "deliveryDays", question: "How many days does delivery usually take?", options: ["1-2 days", "3-5 days", "Up to a week", "Longer"] });
    if (d.returnsDays === undefined) q.push({ id: "returnsDays", question: "How many days do shoppers have to return something?", options: ["No returns", "7 days", "14 days", "30 days"] });
    if (d.maxDiscountPct === undefined) q.push({ id: "maxDiscountPct", question: "What's the most discount a shopper's agent may agree to without asking you?", options: ["None", "5%", "10%", "15%"] });
    if (d.reviewAll === undefined) q.push({ id: "reviewAll", question: "At first, should every agent order wait for your yes?", options: ["Yes, every order", "Only orders outside my terms"] });
  } else {
    if (!d.cohortSize) q.push({ id: "cohortSize", question: "How many members should be able to try it first?", options: ["Just my team", "100", "1,000", "10,000"] });
  }
  void s;
  return q;
}

/** Answers to the fixed questions, as draft values (used when there is no model, and to read a tapped option). */
export function answerToDraft(side: OnboardSide, id: string, answer: string): Partial<OnboardDraft> {
  const a = answer.trim().toLowerCase();
  const n = Number((a.match(/\d[\d,]*/)?.[0] ?? "").replace(/,/g, ""));
  switch (id) {
    case "goals": { const g = (side === "merchant" ? MERCHANT_GOALS : PARTNER_GOALS).find((x) => x[1].toLowerCase() === a); return g ? { goals: [g[0]] } : {}; }
    case "primary": { const m = (side === "merchant" ? MERCHANT_MODELS : PARTNER_FAMILIES).find((x) => x.label.toLowerCase() === a); return m ? { primary: m.id } : {}; }
    case "deliveryDays": return { deliveryDays: /week/.test(a) ? 7 : /longer/.test(a) ? 14 : /1-2/.test(a) ? 2 : /3-5/.test(a) ? 5 : n || undefined };
    case "returnsDays": return { returnsDays: /no returns/.test(a) ? 0 : n || undefined };
    case "maxDiscountPct": return { maxDiscountPct: /none/.test(a) ? 0 : n };
    case "reviewAll": return { reviewAll: /^yes/.test(a) };
    case "cohortSize": return { cohortSize: /team/.test(a) ? 5 : n || undefined };
    default: return {};
  }
}
