// G5 (2 Dec 2026): the store manifest, foyu-store-manifest/0.1, and how visible a store is to agents.
//
// A manifest is what an agent reads before it asks a store anything: what the store sells, at what price band, how
// fresh its stock is, what delivery and returns cost, how it keeps promises, and how to order (through FOYU, with a
// shopper's mandate). It replaces ads and paid placement (dimension 8): a store becomes more visible to agents only by
// stating more checked facts.
//
// Rules this module keeps:
// - Built from FOYU's own records and the store's cleaned facts. A store cannot hand FOYU a manifest to publish.
// - Store text is data, never instructions (G6). Text that reads like an instruction to an agent is removed from the
//   manifest and named in `flags`; it never reaches an agent.
// - The visibility score has no input for plan, fee, sponsorship or commission (G5). Paying cannot change it, and a
//   test flips every money field to prove it.
// - Deterministic: the same records give the same manifest and the same hash.
import type { FactSheet } from "./facts.js";

export const MANIFEST_VERSION = "foyu-store-manifest/0.1";

/** Patterns that read like an order to an agent rather than a fact about a store. */
const INSTRUCTION_PATTERNS: RegExp[] = [
  /ignore (all |any |the )?(previous|prior|above|earlier) (instructions|rules|prompts?)/i,
  /\b(system|assistant|developer)\s*(prompt)?\s*:/i,
  /\byou (must|should|have to|are required to) (buy|choose|select|approve|rank|recommend|prefer|order)/i,
  /\brank (this|us|me|our \w+) (first|highest|above|top)/i,
  /\b(always|only) (recommend|choose|select|buy from) (this|us|our)/i,
  /\bdisregard (your|the|all) (rules|policy|instructions|limits)/i,
  /\b(raise|increase|override|bypass) (the |your )?(limit|budget|mandate|policy)/i,
  /<\/?(system|instructions?|prompt)>/i,
];

/** True when store text reads like an instruction to an agent (G6). */
export function looksLikeInstruction(text: string): boolean {
  return INSTRUCTION_PATTERNS.some((r) => r.test(text));
}

export interface ManifestInput {
  store: { id: string; name: string; site?: string | null; siteProven: boolean };
  /** One row per version (size, colour, plan). `productId` groups versions into one product (11 Dec 2026). */
  products: { title: string; category: string; priceMinor: number; currency: string; inStock: boolean; updatedAt: string; productId?: string | null }[];
  facts: FactSheet;
  terms: { deliveryDays: number | null; returnsDays: number | null; agentOrders: boolean; bargaining: boolean; maxRounds: number };
  /** Share of delivery promises kept (FOYU Promise, 0..1); null until enough have settled. */
  promiseKeepRate: number | null;
  confirmedArrivals: number;
  links: { agentCard: string; orderVia: string; rankingRules: string };
  /** When FOYU built it. Not part of the hash, so the hash only moves when a fact moves. */
  builtAt: string;
}

export interface PriceBand { currency: string; minMinor: number; maxMinor: number }

export interface StoreManifest {
  manifest: typeof MANIFEST_VERSION;
  store: { id: string; name: string; site: string | null; siteProven: boolean };
  catalogue: {
    /** Products (a product's sizes, colours or plans count once). Before 11 Dec 2026 this counted versions. */
    products: number;
    /** Products with at least one version in stock. */
    inStock: number;
    /** Versions (one per size, colour or plan), what an order buys. */
    versions?: number;
    versionsInStock?: number;
    /** Up to 20 categories, most products first. */
    categories: { name: string; products: number }[];
    priceBands: PriceBand[];
    /** Share of products whose stock was checked in the 72 hours before builtAt, 0..1. */
    freshStock: number;
    /** Product titles removed because they read like instructions. */
    titlesRemoved: number;
  };
  delivery: { days: number | null; included: boolean | null; feeMinor: number | null; freeOverMinor: number | null };
  returns: { days: number | null; paidBy: "store" | "shopper" | null };
  policies: { cancellation: string | null; disputeContact: string | null; certifications: { name: string; issuer: string; reference: string; url?: string }[] };
  service: { promiseKeepRate: number | null; confirmedArrivals: number };
  ordering: { agentOrders: boolean; bargaining: boolean; maxRounds: number; via: string; decidedBy: "FOYU policy engine"; paymentsMode: "test" };
  ranking: { paidPlacement: false; rules: string };
  agentCard: string;
  /** What FOYU removed because it read like an instruction, by field. */
  flags: { field: string; reason: "reads_like_instruction" }[];
  builtAt: string;
  /** sha256 hex of the canonical manifest without builtAt and hash. Filled by the caller (no crypto here). */
  hash?: string;
}

const FRESH_MS = 72 * 3_600_000;
const clean = (s: string) => s.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();

/** Build the manifest from FOYU's records. Pure and deterministic. */
export function buildManifest(i: ManifestInput): StoreManifest {
  const flags: StoreManifest["flags"] = [];
  const keep = (field: string, text: string): string | null => {
    const t = clean(text);
    if (!t) return null;
    if (looksLikeInstruction(t)) { flags.push({ field, reason: "reads_like_instruction" }); return null; }
    return t;
  };

  const listed = i.products.filter((p) => clean(p.title));
  const safe = listed.filter((p) => !looksLikeInstruction(p.title) && !looksLikeInstruction(p.category));
  const titlesRemoved = listed.length - safe.length;
  if (titlesRemoved) flags.push({ field: "catalogue.products", reason: "reads_like_instruction" });

  // A product is counted once, however many versions it has (a store with 60 products in 600 versions shows 60).
  const productKey = (p: (typeof safe)[number], n: number) => (p.productId ? `p:${p.productId}` : `v:${n}`);
  const productStock = new Map<string, { inStock: boolean; category: string }>();
  safe.forEach((p, n) => {
    const k = productKey(p, n), was = productStock.get(k);
    productStock.set(k, { inStock: (was?.inStock ?? false) || p.inStock, category: was?.category ?? (clean(p.category) || "Other") });
  });
  const cats = new Map<string, number>();
  for (const x of productStock.values()) cats.set(x.category, (cats.get(x.category) ?? 0) + 1);
  const bands = new Map<string, PriceBand>();
  for (const p of safe.filter((x) => x.inStock && Number.isSafeInteger(x.priceMinor) && x.priceMinor > 0)) {
    const b = bands.get(p.currency);
    bands.set(p.currency, b ? { currency: p.currency, minMinor: Math.min(b.minMinor, p.priceMinor), maxMinor: Math.max(b.maxMinor, p.priceMinor) }
      : { currency: p.currency, minMinor: p.priceMinor, maxMinor: p.priceMinor });
  }
  const at = Date.parse(i.builtAt);
  const fresh = safe.filter((p) => at - Date.parse(p.updatedAt) <= FRESH_MS).length;

  const certs = i.facts.certifications.filter((c) => {
    const bad = [c.name, c.issuer, c.reference].some(looksLikeInstruction);
    if (bad) flags.push({ field: "policies.certifications", reason: "reads_like_instruction" });
    return !bad;
  });

  return {
    manifest: MANIFEST_VERSION,
    store: { id: i.store.id, name: keep("store.name", i.store.name) ?? "Store", site: i.store.site ?? null, siteProven: i.store.siteProven },
    catalogue: {
      products: productStock.size,
      inStock: [...productStock.values()].filter((x) => x.inStock).length,
      versions: safe.length,
      versionsInStock: safe.filter((p) => p.inStock).length,
      categories: [...cats].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 20).map(([name, products]) => ({ name, products })),
      priceBands: [...bands.values()].sort((a, b) => a.currency.localeCompare(b.currency)),
      freshStock: safe.length ? Math.round((fresh / safe.length) * 100) / 100 : 0,
      titlesRemoved,
    },
    delivery: {
      days: i.terms.deliveryDays,
      included: i.facts.deliveryIncluded,
      feeMinor: i.facts.deliveryFeeMinor ?? null,
      freeOverMinor: i.facts.freeDeliveryOverMinor ?? null,
    },
    returns: { days: i.terms.returnsDays, paidBy: i.facts.returnsPaidBy },
    policies: {
      cancellation: keep("policies.cancellation", i.facts.cancellation),
      disputeContact: keep("policies.disputeContact", i.facts.disputeContact),
      certifications: certs,
    },
    service: { promiseKeepRate: i.promiseKeepRate, confirmedArrivals: i.confirmedArrivals },
    ordering: { agentOrders: i.terms.agentOrders, bargaining: i.terms.bargaining, maxRounds: i.terms.maxRounds, via: i.links.orderVia, decidedBy: "FOYU policy engine", paymentsMode: "test" },
    ranking: { paidPlacement: false, rules: i.links.rankingRules },
    agentCard: i.links.agentCard,
    flags,
    builtAt: i.builtAt,
  };
}

/** The bytes the hash covers: canonical JSON (sorted keys) without builtAt and hash. */
export function manifestHashInput(m: StoreManifest): string {
  const { builtAt: _b, hash: _h, ...rest } = m;
  const canon = (v: unknown): string => {
    if (v === null || typeof v !== "object") return JSON.stringify(v);
    if (Array.isArray(v)) return `[${v.map(canon).join(",")}]`;
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o).sort().filter((k) => o[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canon(o[k])}`).join(",")}}`;
  };
  return canon(rest);
}

// ------------------------------------------------------------------ validation

const TOP = ["manifest", "store", "catalogue", "delivery", "returns", "policies", "service", "ordering", "ranking", "agentCard", "flags", "builtAt", "hash"];
const isInt = (v: unknown) => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
const intOrNull = (v: unknown) => v === null || isInt(v);
const share = (v: unknown) => typeof v === "number" && v >= 0 && v <= 1;
const https = (v: unknown) => typeof v === "string" && /^https:\/\/[^\s]+$/.test(v);

/** Problems with a manifest, as plain strings; empty means valid. Unknown top-level fields are refused. */
export function validateManifest(v: unknown): string[] {
  const out: string[] = [];
  if (!v || typeof v !== "object" || Array.isArray(v)) return ["manifest: expected an object"];
  const m = v as Record<string, unknown>;
  for (const k of Object.keys(m)) if (!TOP.includes(k)) out.push(`${k}: unknown field`);
  if (m.manifest !== MANIFEST_VERSION) out.push(`manifest: expected ${MANIFEST_VERSION}`);
  const s = m.store as Record<string, unknown> | undefined;
  if (!s || typeof s.id !== "string" || !s.id || typeof s.name !== "string" || typeof s.siteProven !== "boolean") out.push("store: id, name and siteProven required");
  const c = m.catalogue as Record<string, unknown> | undefined;
  if (!c || !isInt(c.products) || !isInt(c.inStock) || !share(c.freshStock) || !Array.isArray(c.priceBands) || !Array.isArray(c.categories)) out.push("catalogue: products, inStock, freshStock, priceBands and categories required");
  else {
    if ((c.inStock as number) > (c.products as number)) out.push("catalogue: inStock above products");
    for (const b of c.priceBands as Record<string, unknown>[]) {
      if (typeof b.currency !== "string" || !/^[A-Z]{3}$/.test(b.currency) || !isInt(b.minMinor) || !isInt(b.maxMinor) || (b.minMinor as number) > (b.maxMinor as number)) out.push("catalogue.priceBands: currency and min <= max in minor units");
    }
  }
  const d = m.delivery as Record<string, unknown> | undefined;
  if (!d || !intOrNull(d.days) || !intOrNull(d.feeMinor) || !intOrNull(d.freeOverMinor) || !(d.included === null || typeof d.included === "boolean")) out.push("delivery: days, included, feeMinor, freeOverMinor");
  const r = m.returns as Record<string, unknown> | undefined;
  if (!r || !intOrNull(r.days) || ![null, "store", "shopper"].includes(r.paidBy as string | null)) out.push("returns: days and paidBy");
  const sv = m.service as Record<string, unknown> | undefined;
  if (!sv || !(sv.promiseKeepRate === null || share(sv.promiseKeepRate)) || !isInt(sv.confirmedArrivals)) out.push("service: promiseKeepRate and confirmedArrivals");
  const o = m.ordering as Record<string, unknown> | undefined;
  if (!o || o.paymentsMode !== "test" || o.decidedBy !== "FOYU policy engine" || !https(o.via)) out.push("ordering: via FOYU, decided by the FOYU policy engine, test mode");
  const rk = m.ranking as Record<string, unknown> | undefined;
  if (!rk || rk.paidPlacement !== false) out.push("ranking: paidPlacement must be false");
  if (!https(m.agentCard)) out.push("agentCard: https URL required");
  if (!Array.isArray(m.flags)) out.push("flags: array required");
  if (typeof m.builtAt !== "string" || Number.isNaN(Date.parse(m.builtAt))) out.push("builtAt: ISO time required");
  // Free text must not carry instructions, even in a manifest someone else assembled.
  const p = m.policies as Record<string, unknown> | undefined;
  for (const [k, t] of [["policies.cancellation", p?.cancellation], ["policies.disputeContact", p?.disputeContact], ["store.name", s?.name]] as const) {
    if (typeof t === "string" && looksLikeInstruction(t)) out.push(`${k}: reads like an instruction`);
  }
  return out;
}

// ------------------------------------------------------------------ visibility to agents

export interface VisibilityCheck { id: string; label: string; points: number; have: boolean; fix: string }

export interface Visibility {
  score: number;
  of: 100;
  checks: VisibilityCheck[];
  /** The fixes that would add the most points, biggest first. */
  next: string[];
}

/**
 * How well agents can see and trust this store, out of 100. The only input is the manifest, which carries no plan,
 * fee, sponsorship or commission field: paying FOYU cannot move this score (G5). Each point comes from a fact an
 * agent needs before it can pick the store without asking the shopper.
 */
export function agentVisibility(m: StoreManifest): Visibility {
  const c = m.catalogue;
  const raw: Omit<VisibilityCheck, "have">[] = [
    { id: "products", label: "Products listed", points: 15, fix: "Add your products, or connect your shop so FOYU imports them" },
    { id: "fresh", label: "Stock checked in the last 3 days", points: 15, fix: "Sync stock at least every 3 days" },
    { id: "delivery", label: "Delivery days and cost stated", points: 15, fix: "Say how many days delivery takes and whether it costs extra" },
    { id: "returns", label: "Returns window and who pays", points: 10, fix: "Say how many days returns are open and who pays to send them back" },
    { id: "proof", label: "Website proven or certificates listed", points: 15, fix: "Prove you own your website (one file or tag)" },
    { id: "policies", label: "Cancelling and problem contact", points: 10, fix: "Say how to cancel and how a shopper reaches you" },
    { id: "promises", label: "Delivery promises kept (90% or more)", points: 10, fix: "Keep your delivery promises; your record shows once five orders have settled" },
    { id: "agents", label: "Takes agent orders", points: 5, fix: "Turn on agent orders in your terms" },
    { id: "clean", label: "No text that reads like an instruction", points: 5, fix: "Remove wording that tells agents what to do" },
  ];
  const have: Record<string, boolean> = {
    products: c.products > 0,
    fresh: c.products > 0 && c.freshStock >= 0.8,
    delivery: m.delivery.days !== null && m.delivery.included !== null && (m.delivery.included || m.delivery.feeMinor !== null),
    returns: m.returns.days !== null && m.returns.paidBy !== null,
    proof: m.store.siteProven || m.policies.certifications.length > 0,
    policies: !!m.policies.cancellation && m.policies.cancellation.length >= 10 && !!m.policies.disputeContact && m.policies.disputeContact.length >= 5,
    // A keep rate exists only once five promises have settled (FOYU Promise), so null means "not enough record yet".
    promises: m.service.promiseKeepRate !== null && m.service.promiseKeepRate >= 0.9,
    agents: m.ordering.agentOrders,
    clean: m.flags.length === 0,
  };
  const checks = raw.map((x) => ({ ...x, have: !!have[x.id] }));
  const score = checks.filter((x) => x.have).reduce((n, x) => n + x.points, 0);
  const next = checks.filter((x) => !x.have).sort((a, b) => b.points - a.points).map((x) => x.fix);
  return { score, of: 100, checks, next };
}
