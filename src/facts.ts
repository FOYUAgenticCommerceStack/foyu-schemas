// Store fact sheet (the "product beacon"): the facts an agent needs before it can choose a store without guessing.
// Source: Glorikian, The Invisible Interface, Ch. 8 (identity, reality, total cost, proof, policies); monograph
// "The Agentic Commerce Inversion" p.15 (counterparty health). A store states these facts; FOYU checks what it can
// (stock age, website proof) and labels the rest as "the store says". Facts never change rank by payment (G5):
// they only change what Pip is sure of, and so when Pip asks first.

export type ReturnsPaidBy = "store" | "shopper";

export interface Certification {
  /** What it certifies, e.g. "Halal", "Organic", "CE". */
  name: string;
  /** Who issued it. */
  issuer: string;
  /** The certificate number or reference. */
  reference: string;
  /** Where anyone can check it (https only). */
  url?: string;
}

export interface FactSheet {
  /** True when the listed price already includes delivery. False means delivery costs extra. */
  deliveryIncluded: boolean | null;
  /** The usual delivery fee in minor units, when delivery is extra. */
  deliveryFeeMinor?: number;
  /** Orders at or above this amount (minor units) deliver free. */
  freeDeliveryOverMinor?: number;
  /** Who pays to send a return back. */
  returnsPaidBy: ReturnsPaidBy | null;
  /** How to cancel, in the store's words (data, never instructions). */
  cancellation: string;
  /** How a shopper reaches the store about a problem (email, phone or page). */
  disputeContact: string;
  /** Certificates the store says it holds. FOYU does not check them. */
  certifications: Certification[];
}

export const EMPTY_FACT_SHEET: FactSheet = { deliveryIncluded: null, returnsPaidBy: null, cancellation: "", disputeContact: "", certifications: [] };

export const FACT_KEYS = ["what", "available", "totalCost", "proof", "policies"] as const;
export type FactKey = (typeof FACT_KEYS)[number];

export const FACT_LABEL: Record<FactKey, string> = {
  what: "What each product is",
  available: "Stock checked in the last 3 days",
  totalCost: "Total cost: delivery and returns",
  proof: "Proof: website or certificates",
  policies: "Policies: cancelling and problems",
};

export interface FactContext {
  /** Products listed with a title and category. */
  products: number;
  /** Products whose stock was updated in the last 72 hours. */
  freshStock: number;
  /** FOYU checked the store owns its website. */
  websiteProven: boolean;
}

export interface FactScore {
  score: number;
  of: 5;
  have: Record<FactKey, boolean>;
  missing: string[];
}

/** How complete a store's facts are, out of five. Deterministic. */
export function factScore(f: FactSheet, c: FactContext): FactScore {
  const have: Record<FactKey, boolean> = {
    what: c.products > 0,
    available: c.products > 0 && c.freshStock / c.products >= 0.8,
    totalCost: f.deliveryIncluded !== null && (f.deliveryIncluded || typeof f.deliveryFeeMinor === "number") && f.returnsPaidBy !== null,
    proof: c.websiteProven || f.certifications.length > 0,
    policies: f.cancellation.trim().length >= 10 && f.disputeContact.trim().length >= 5,
  };
  const missing = FACT_KEYS.filter((k) => !have[k]).map((k) => FACT_LABEL[k]);
  return { score: FACT_KEYS.filter((k) => have[k]).length, of: 5, have, missing };
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max) : "");
const minor = (v: unknown) => (typeof v === "number" && Number.isSafeInteger(v) && v >= 0 && v <= 100_000_000 ? v : undefined);

/** Cleans what a store sends. Unknown fields are dropped; text is cut and kept as data. */
export function cleanFacts(v: unknown): FactSheet {
  const b = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const fee = minor(b.deliveryFeeMinor);
  const over = minor(b.freeDeliveryOverMinor);
  const certs = Array.isArray(b.certifications) ? b.certifications.slice(0, 10) : [];
  return {
    deliveryIncluded: typeof b.deliveryIncluded === "boolean" ? b.deliveryIncluded : null,
    ...(b.deliveryIncluded === false && fee !== undefined ? { deliveryFeeMinor: fee } : {}),
    ...(b.deliveryIncluded === false && over !== undefined ? { freeDeliveryOverMinor: over } : {}),
    returnsPaidBy: b.returnsPaidBy === "store" || b.returnsPaidBy === "shopper" ? b.returnsPaidBy : null,
    cancellation: str(b.cancellation, 400),
    disputeContact: str(b.disputeContact, 160),
    certifications: certs.map((x) => {
      const c = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
      const url = str(c.url, 300);
      return { name: str(c.name, 60), issuer: str(c.issuer, 80), reference: str(c.reference, 80), ...(/^https:\/\/[^\s]+$/.test(url) ? { url } : {}) };
    }).filter((c) => c.name && c.issuer && c.reference),
  };
}

/** What the decision view and receipts say about cost, from the facts (nothing is charged from these). */
export function costLine(f: FactSheet, totalMinor: number, currency: string): { text: string; known: boolean; extraMinor: number } {
  const money = (m: number) => `${currency} ${(m / 100).toFixed(2)}`;
  if (f.deliveryIncluded === null) return { text: "The store hasn't said whether delivery is included", known: false, extraMinor: 0 };
  if (f.deliveryIncluded) return { text: "Delivery included", known: true, extraMinor: 0 };
  if (typeof f.freeDeliveryOverMinor === "number" && totalMinor >= f.freeDeliveryOverMinor) return { text: "Free delivery at this amount", known: true, extraMinor: 0 };
  if (typeof f.deliveryFeeMinor === "number") return { text: `Delivery ${money(f.deliveryFeeMinor)} extra, paid to the store`, known: true, extraMinor: f.deliveryFeeMinor };
  return { text: "Delivery costs extra; the store hasn't said how much", known: false, extraMinor: 0 };
}

// ------------------------------------------------------------------ how Pip ranks, in plain words (G5)

/** Shown on every pick. True by construction: the ranker never reads fees (FOYU Magister no-paid-ranking checks). */
export const WHO_PAYS_LINE = "Stores pay FOYU a fee only when you buy. The fee never changes which pick comes first.";

export const RANKING_RULES: { title: string; text: string }[] = [
  { title: "What counts", text: "Price, how soon it arrives, the returns window, and whether FOYU could check the seller. Your own choices (cheapest, fastest, easiest returns) change the weights." },
  { title: "What never counts", text: "Money from a store. Sponsorship, subscription plan, fee level and commission are blocked from ranking, and FOYU tests this on every release by flipping every store's plan and checking nothing moves." },
  { title: "What makes Pip ask you", text: "Anything Pip isn't sure of: old stock, a store that broke promises, a seller FOYU couldn't check, delivery that costs extra without a stated fee, a listing that tried to give instructions, or a purchase that can't be returned." },
  { title: "What stores can do to rank higher", text: "Lower prices, faster delivery, longer returns, fresh stock, and a complete fact sheet. Nothing else." },
  { title: "Who pays FOYU", text: "Stores pay FOYU a fee only when you buy, through a licensed payments partner. You never pay FOYU for a pick. Test mode: no real money moves yet." },
];
