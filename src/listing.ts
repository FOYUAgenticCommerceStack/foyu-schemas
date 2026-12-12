// Mini-Store listing model and the automation ladder (Mini-Store overhaul, 30 Nov 2026).
//
// A listing is what a merchant sells on FOYU, rich enough for the shopper's product card: photos, variants, bundles,
// GTIN, brand, category, origin, material, warranty, certificates, unit price, was-price, stock per location with
// its age, price lists, account prices and a floor. Every field remembers where it came from (a connector, the
// public site, the merchant's own browser, a file, the iPhone, the conversation), so conflicts between sources
// become questions for the merchant, never guesses.
//
// The ladder (Listed > Agent-ready > Verified > Auto-buy eligible) is computed here by deterministic code from facts
// and logged events. Each rung lists exactly what is missing. It never feeds ranking (G5): it only decides whether an
// agent must ask the shopper first. Auto-buy needs a track-record threshold that only the owner sets; until he sets
// it, no product passes Verified.

// ------------------------------------------------------------------ where a value came from

export const SOURCE_KINDS = ["connector", "public_data", "browser", "reader", "file", "iphone", "conversation", "merchant"] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];

export interface Provenance {
  kind: SourceKind;
  /** Which connector, file, page or message, e.g. "shopify", "products.csv", "https://shop.example/p/1". */
  ref: string;
  /** When the value was read (ISO time). */
  at: string;
}

// ------------------------------------------------------------------ the listing

export interface StockLevel {
  /** A location id the merchant named, e.g. "main", "orchard-shop". */
  location: string;
  /** In stock at this location. Public pages often say only this, without a count. */
  available: boolean;
  /** How many, when the source gave a count. */
  quantity?: number;
  /** When the stock was last read (ISO time). Freshness is measured from this. */
  observedAt: string;
}

export interface PriceListEntry {
  /** The price list's name, e.g. "Wholesale", or an account id for account prices. */
  list: string;
  /** "list" for a named price list, "account" for one business customer's price. */
  kind: "list" | "account";
  priceMinor: number;
  /** Smallest quantity this price applies to. */
  minQuantity?: number;
}

export interface Variant {
  sku: string;
  /** Size, colour and the like, e.g. { name: "Size", value: "M" }. */
  options: { name: string; value: string }[];
  priceMinor: number;
  currency: string;
  /** The earlier price, shown only when the store has sold at it (never invented). */
  wasPriceMinor?: number;
  /** Price per unit for comparison, e.g. 120 per 100 g. */
  unitPrice?: { amountMinor: number; per: number; unit: string };
  gtin?: string;
  stock: StockLevel[];
  priceLists?: PriceListEntry[];
  /** The lowest price the store's agent may agree to. Never below this, never shown to shoppers. */
  floorMinor?: number;
}

export interface BundlePart { sku: string; quantity: number }

export interface Certificate {
  name: string;
  issuer: string;
  reference: string;
  url?: string;
  expiresAt?: string;
}

export interface ListingVideo {
  /** https address of a playable file (mp4 preferred). */
  url: string;
  /** https still shown before the video plays, and instead of it when the shopper asked for reduced motion. */
  poster?: string;
}

/** Most videos a listing keeps. */
export const MAX_LISTING_VIDEOS = 5;

// ------------------------------------------------------------------ how a product is sold (8 Dec 2026)
// A device-as-a-service shop rents phones on 3 to 24 month plans; reading it as one-off
// products is wrong. A listing says how it is sold; each version's price is then the price per period.

export const OFFER_KINDS = ["buy", "subscription", "rental", "service"] as const;
export type OfferKind = (typeof OFFER_KINDS)[number];
export const OFFER_UNITS = ["day", "week", "month", "year"] as const;
export type OfferUnit = (typeof OFFER_UNITS)[number];

export interface ProductOffer {
  kind: OfferKind;
  /** For subscriptions and rentals: each version's price is charged every this often. */
  every?: { unit: OfferUnit; count: number };
  /** The option name that holds the plan length (for example "Term"), when the versions differ by it. */
  termOption?: string;
  /** Plan lengths offered, in months (for example 3, 6, 12, 24). */
  termMonths?: number[];
  /** The full retail price of the item, when the store shows one next to the plan price. */
  rrpMinor?: number;
  /** Paid once at the start (deposit or set-up fee), when the store charges one. */
  upfrontMinor?: number;
  /** Optional extras sold with it (protection plans, add-ons), each with its own price per period. */
  addOns?: { name: string; priceMinor: number }[];
  /** What happens at the end of the term, in the store's words ("upgrade, extend or return"). */
  endOfTerm?: string;
}

export interface ProductSpec { name: string; value: string }

/** A cleaned offer, or undefined. Prices are whole minor units; text is cut to size. */
export function cleanOffer(v: unknown): ProductOffer | undefined {
  const o = (v && typeof v === "object" ? v : null) as Record<string, unknown> | null;
  if (!o || !OFFER_KINDS.includes(o.kind as OfferKind)) return undefined;
  const kind = o.kind as OfferKind;
  const e = (o.every && typeof o.every === "object" ? o.every : null) as Record<string, unknown> | null;
  const every = e && OFFER_UNITS.includes(e.unit as OfferUnit) && int(e.count, 1, 36) !== undefined ? { unit: e.unit as OfferUnit, count: e.count as number } : undefined;
  const terms = [...new Set((Array.isArray(o.termMonths) ? o.termMonths : []).filter((t) => int(t, 1, 120) !== undefined) as number[])].sort((a, b) => a - b).slice(0, 12);
  const rrp = int(o.rrpMinor, 1, 100_000_000), up = int(o.upfrontMinor, 1, 100_000_000);
  const addOns = (Array.isArray(o.addOns) ? o.addOns : []).slice(0, 10).map((a) => { const r = (a ?? {}) as Record<string, unknown>; const p = int(r.priceMinor, 0, 100_000_000); return p === undefined ? null : { name: str(r.name, 80), priceMinor: p }; })
    .filter((a): a is { name: string; priceMinor: number } => !!a && !!a.name);
  const termOption = str(o.termOption, 40), endOfTerm = str(o.endOfTerm, 200);
  if (kind === "buy") return { kind };
  return { kind, ...(every ? { every } : {}), ...(termOption ? { termOption } : {}), ...(terms.length ? { termMonths: terms } : {}), ...(rrp ? { rrpMinor: rrp } : {}),
    ...(up ? { upfrontMinor: up } : {}), ...(addOns.length ? { addOns } : {}), ...(endOfTerm ? { endOfTerm } : {}) };
}

/** Cleaned specs: name and value both set, names unique, at most 40. */
export function cleanSpecs(v: unknown): ProductSpec[] {
  const seen = new Set<string>(), out: ProductSpec[] = [];
  for (const x of (Array.isArray(v) ? v : []).slice(0, 80)) {
    const r = (x ?? {}) as Record<string, unknown>, name = str(r.name, 60), value = str(r.value, 200), k = name.toLowerCase();
    if (!name || !value || seen.has(k)) continue;
    seen.add(k); out.push({ name, value });
    if (out.length >= 40) break;
  }
  return out;
}

/** "S$74.99 a month", "S$30 a day": how a version's price reads under its offer. */
export function offerPer(o: ProductOffer | undefined): string {
  if (!o || o.kind === "buy" || !o.every) return "";
  return o.every.count === 1 ? `a ${o.every.unit}` : `every ${o.every.count} ${o.every.unit}s`;
}

export interface ListingProduct {
  id: string;
  title: string;
  description?: string;
  brand?: string;
  category?: string;
  /** The store's own search words, e.g. Shopify tags or its taxonomy path ("apparel", "dress"). Data, at most 30. */
  tags?: string[];
  /** Country of origin (ISO 3166-1 alpha-2). */
  origin?: string;
  material?: string;
  /** Warranty in plain words, e.g. "2 years, store's own". */
  warranty?: string;
  /** https photo addresses, best first. */
  photos: string[];
  /** Short https product videos, best first (at most 5), each with an optional https poster image. */
  videos?: ListingVideo[];
  variants: Variant[];
  /** When this product is a bundle: the variants inside it. */
  bundle?: BundlePart[];
  certificates?: Certificate[];
  /** How the product is sold when it isn't a plain one-off sale: a subscription, a rental or a service (8 Dec 2026). */
  offer?: ProductOffer;
  /** The product's own facts as the store writes them (storage, screen size, material...), at most 40. Data. */
  specs?: ProductSpec[];
  /** Where each field came from, by field name ("title", "photos", "variants.SKU1.priceMinor", ...). */
  sources: Record<string, Provenance>;
}

// ------------------------------------------------------------------ the store's terms and proofs

export interface StoreTermsFacts {
  deliveryDays?: number;
  returnsDays?: number;
  /** How a shopper cancels, in plain words. */
  cancellation?: string;
  /** Where a shopper gets help (email, phone or https page). */
  contact?: string;
}

export const STORE_PROOF_KINDS = ["website", "kyb", "brand_authorisation", "certificate"] as const;
export type StoreProofKind = (typeof STORE_PROOF_KINDS)[number];

export interface StoreProof {
  kind: StoreProofKind;
  /** For brand_authorisation, the brand; for certificate, the certificate name. */
  subject?: string;
  /** How it was checked, e.g. "dns_txt", "meta_tag", "acra_uen", "foyu_review". */
  method: string;
  status: "verified" | "pending" | "rejected";
  verifiedAt?: string;
  expiresAt?: string;
  source: Provenance;
}

/** What logged events say about the store (counted from the event log, never from the store's own words). */
export interface TrackRecord {
  orders: number;
  deliveredOnTime: number;
  disputes: number;
  refunds: number;
}

/** The owner's auto-buy bar. Null until the owner sets it: then nothing is auto-buy eligible. */
export interface AutoBuyThreshold {
  minOrders: number;
  /** Highest share of orders with a dispute, 0..1. */
  maxDisputeRate: number;
  /** Lowest share of orders delivered on time, 0..1. */
  minOnTimeRate: number;
}

// ------------------------------------------------------------------ the ladder

export const RUNGS = ["listed", "agent_ready", "verified", "auto_buy"] as const;
export type Rung = (typeof RUNGS)[number];
export const RUNG_LABEL: Record<Rung, string> = { listed: "Listed", agent_ready: "Agent-ready", verified: "Verified", auto_buy: "Auto-buy eligible" };

/** Stock older than this is not fresh (the store fact sheet uses the same 72 hours). */
export const STOCK_FRESH_HOURS = 72;

export interface LadderGap { rung: Rung; key: string; text: string }

export interface LadderContext {
  now: Date;
  terms: StoreTermsFacts;
  proofs: StoreProof[];
  /** Brands the store owns (its own label). Other brands need a brand authorisation to reach Verified. */
  ownBrands: string[];
  track: TrackRecord;
  threshold: AutoBuyThreshold | null;
  /** Fields with a conflict between sources that the merchant has not answered yet. */
  openConflicts: string[];
}

export interface LadderResult {
  /** The highest rung passed, or null when the product is not even Listed. */
  rung: Rung | null;
  /** Everything missing for each rung above the one passed, in order. */
  missing: LadderGap[];
}

const fresh = (iso: string, now: Date) => {
  const t = Date.parse(iso);
  return Number.isFinite(t) && t <= now.getTime() + 60_000 && now.getTime() - t <= STOCK_FRESH_HOURS * 3_600_000;
};
const valid = (p: StoreProof, now: Date) => p.status === "verified" && (!p.expiresAt || Date.parse(p.expiresAt) > now.getTime());
const norm = (s: string | undefined) => (s ?? "").trim().toLowerCase();

/** Where one product stands on the ladder, and exactly what each next rung still needs. Deterministic. */
export function ladder(p: ListingProduct, c: LadderContext): LadderResult {
  const listed: LadderGap[] = [], ready: LadderGap[] = [], verified: LadderGap[] = [], auto: LadderGap[] = [];
  const m = (list: LadderGap[], rung: Rung, key: string, text: string) => list.push({ rung, key, text });

  // Listed: a name and something to sell at a price.
  if (!p.title.trim()) m(listed, "listed", "title", "A product name");
  if (!p.variants.length) m(listed, "listed", "variants", "At least one version to sell (SKU)");
  else if (!p.variants.every((v) => Number.isSafeInteger(v.priceMinor) && v.priceMinor > 0 && /^[A-Z]{3}$/.test(v.currency))) m(listed, "listed", "price", "A price for every version");

  // Agent-ready: enough for an agent to choose without guessing (the shopper's product card), and the store's terms.
  if (!p.photos.length) m(ready, "agent_ready", "photos", "At least one photo");
  if ((p.description ?? "").trim().length < 20) m(ready, "agent_ready", "description", "A description of at least a sentence");
  if (!p.category?.trim()) m(ready, "agent_ready", "category", "A category");
  if (!p.brand?.trim()) m(ready, "agent_ready", "brand", "The brand");
  const stockOk = p.variants.length > 0 && p.variants.every((v) => v.stock.length > 0 && v.stock.every((s) => fresh(s.observedAt, c.now)));
  if (!stockOk) m(ready, "agent_ready", "stock", `Stock for every version, read in the last ${STOCK_FRESH_HOURS} hours`);
  if (p.bundle?.length && !p.bundle.every((b) => b.quantity > 0)) m(ready, "agent_ready", "bundle", "A quantity for every part of the bundle");
  if (c.terms.deliveryDays === undefined) m(ready, "agent_ready", "terms.delivery", "Delivery time");
  if (c.terms.returnsDays === undefined) m(ready, "agent_ready", "terms.returns", "Returns window");
  if ((c.terms.cancellation ?? "").trim().length < 10) m(ready, "agent_ready", "terms.cancel", "How to cancel");
  if ((c.terms.contact ?? "").trim().length < 5) m(ready, "agent_ready", "terms.contact", "Where shoppers get help");
  for (const f of c.openConflicts) m(ready, "agent_ready", `conflict.${f}`, `Pick the right value for "${f}" (your sources disagree)`);

  // Verified: FOYU checked who sells it, and that they may sell it.
  if (!c.proofs.some((x) => x.kind === "website" && valid(x, c.now))) m(verified, "verified", "proof.website", "Proof you control the website (DNS or page tag)");
  if (!c.proofs.some((x) => x.kind === "kyb" && valid(x, c.now))) m(verified, "verified", "proof.kyb", "Business registration checked (UEN)");
  const own = new Set(c.ownBrands.map(norm));
  if (p.brand && !own.has(norm(p.brand)) && !c.proofs.some((x) => x.kind === "brand_authorisation" && norm(x.subject) === norm(p.brand) && valid(x, c.now)))
    m(verified, "verified", "proof.brand", `Authorisation to sell ${p.brand}, reviewed by FOYU`);
  for (const cert of p.certificates ?? []) {
    if (!c.proofs.some((x) => x.kind === "certificate" && norm(x.subject) === norm(cert.name) && valid(x, c.now)))
      m(verified, "verified", `proof.certificate.${norm(cert.name)}`, `The ${cert.name} certificate checked and in date`);
  }

  // Auto-buy eligible: a track record from logged events that meets the owner's bar, and a floor on every version.
  if (!c.threshold) m(auto, "auto_buy", "threshold", "Auto-buy bar to be set by the owner");
  else {
    const t = c.threshold, n = c.track.orders;
    if (n < t.minOrders) m(auto, "auto_buy", "track.orders", `${t.minOrders - n} more completed order(s)`);
    if (n > 0 && c.track.disputes / n > t.maxDisputeRate) m(auto, "auto_buy", "track.disputes", "Fewer disputes");
    if (n > 0 && c.track.deliveredOnTime / n < t.minOnTimeRate) m(auto, "auto_buy", "track.on_time", "More orders delivered on time");
  }
  if (!p.variants.every((v) => typeof v.floorMinor === "number" && v.floorMinor > 0 && v.floorMinor <= v.priceMinor)) m(auto, "auto_buy", "floor", "A lowest price (floor) for every version");

  const steps: [Rung, LadderGap[]][] = [["listed", listed], ["agent_ready", ready], ["verified", verified], ["auto_buy", auto]];
  let rung: Rung | null = null;
  const missing: LadderGap[] = [];
  let blocked = false;
  for (const [r, need] of steps) {
    if (!blocked && !need.length) rung = r;
    else blocked = true;
    if (blocked) missing.push(...need);
  }
  return { rung, missing };
}

/** True when an agent may buy this product without asking, inside the shopper's mandate. Ranking never reads this. */
export const autoBuyAllowed = (r: LadderResult) => r.rung === "auto_buy";

// ------------------------------------------------------------------ cleaning input (text is data, G6)

const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");
const int = (v: unknown, lo: number, hi: number) => (typeof v === "number" && Number.isSafeInteger(v) && v >= lo && v <= hi ? v : undefined);
const https = (v: unknown) => { const s = str(v, 1000); return /^https:\/\/[^\s"'<>]+$/.test(s) ? s : ""; };
const iso = (v: unknown) => { const s = str(v, 40); return s && Number.isFinite(Date.parse(s)) ? new Date(s).toISOString() : ""; };
const GTIN = /^(\d{8}|\d{12}|\d{13}|\d{14})$/;

/** True when a GTIN's check digit is right (GS1 mod 10). */
export function gtinValid(g: string): boolean {
  if (!GTIN.test(g)) return false;
  const d = g.split("").map(Number), check = d.pop()!;
  const sum = d.reverse().reduce((a, x, i) => a + x * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

function cleanProvenance(v: unknown): Provenance | undefined {
  const b = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const kind = SOURCE_KINDS.includes(b.kind as SourceKind) ? (b.kind as SourceKind) : undefined;
  const at = iso(b.at);
  return kind && at ? { kind, ref: str(b.ref, 300), at } : undefined;
}

/**
 * Cleans a listing from any source. Unknown fields are dropped; text is cut and kept as data; numbers must be whole
 * minor units; GTINs must pass their check digit; photos and videos must be https. Returns the problems found, in plain words.
 */
export function cleanListing(v: unknown): { ok: true; product: ListingProduct; problems: string[] } | { ok: false; problems: string[] } {
  const b = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const problems: string[] = [];
  const id = str(b.id, 80), title = str(b.title, 200);
  if (!id) problems.push("LadderGap product id");
  if (!title) problems.push("LadderGap product name");
  const variants: Variant[] = [];
  for (const raw of (Array.isArray(b.variants) ? b.variants : []).slice(0, 200)) {
    const x = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const sku = str(x.sku, 80), price = int(x.priceMinor, 1, 100_000_000), currency = str(x.currency, 3).toUpperCase();
    if (!sku || price === undefined || !/^[A-Z]{3}$/.test(currency)) { problems.push(`Version ${sku || "(no SKU)"} skipped: needs a SKU, a whole price and a currency`); continue; }
    const gtin = str(x.gtin, 14);
    if (gtin && !gtinValid(gtin)) problems.push(`Version ${sku}: barcode ${gtin} is not a valid GTIN, left out`);
    const was = int(x.wasPriceMinor, 1, 100_000_000), floor = int(x.floorMinor, 1, 100_000_000);
    const up = (x.unitPrice && typeof x.unitPrice === "object" ? x.unitPrice : null) as Record<string, unknown> | null;
    const upAmt = up ? int(up.amountMinor, 1, 100_000_000) : undefined, upPer = up ? int(up.per, 1, 100_000) : undefined, upUnit = up ? str(up.unit, 10) : "";
    variants.push({
      sku, currency, priceMinor: price,
      options: (Array.isArray(x.options) ? x.options : []).slice(0, 10).map((o) => { const r = (o ?? {}) as Record<string, unknown>; return { name: str(r.name, 40), value: str(r.value, 80) }; }).filter((o) => o.name && o.value),
      ...(was !== undefined && was > price ? { wasPriceMinor: was } : {}),
      ...(upAmt !== undefined && upPer !== undefined && upUnit ? { unitPrice: { amountMinor: upAmt, per: upPer, unit: upUnit } } : {}),
      ...(gtin && gtinValid(gtin) ? { gtin } : {}),
      stock: (Array.isArray(x.stock) ? x.stock : []).slice(0, 50).map((s) => { const r = (s ?? {}) as Record<string, unknown>; const q = int(r.quantity, 0, 10_000_000); return { location: str(r.location, 60) || "main", available: typeof r.available === "boolean" ? r.available : (q ?? 0) > 0, ...(q !== undefined ? { quantity: q } : {}), observedAt: iso(r.observedAt) }; })
        .filter((s) => (typeof s.available === "boolean") && s.observedAt),
      ...(Array.isArray(x.priceLists) ? { priceLists: x.priceLists.slice(0, 50).map((l) => { const r = (l ?? {}) as Record<string, unknown>; const p = int(r.priceMinor, 1, 100_000_000), q = int(r.minQuantity, 1, 1_000_000); return p === undefined ? null : { list: str(r.list, 60), kind: r.kind === "account" ? "account" as const : "list" as const, priceMinor: p, ...(q ? { minQuantity: q } : {}) }; }).filter((l): l is PriceListEntry => !!l && !!l.list) } : {}),
      ...(floor !== undefined && floor <= price ? { floorMinor: floor } : {}),
    });
  }
  if (!variants.length) problems.push("No version could be sold: each needs a SKU, a price and a currency");
  if (!id || !title || !variants.length) return { ok: false, problems };
  const photos = (Array.isArray(b.photos) ? b.photos : []).map(https).filter(Boolean).slice(0, 20);
  const videos = (Array.isArray(b.videos) ? b.videos : []).map((x) => {
    const r = (x && typeof x === "object" ? x : {}) as Record<string, unknown>; const url = https(r.url), poster = https(r.poster);
    return url ? { url, ...(poster ? { poster } : {}) } : null;
  }).filter((x): x is ListingVideo => !!x).slice(0, MAX_LISTING_VIDEOS);
  const certificates = (Array.isArray(b.certificates) ? b.certificates : []).slice(0, 10).map((c) => {
    const r = (c ?? {}) as Record<string, unknown>; const url = https(r.url), exp = iso(r.expiresAt);
    return { name: str(r.name, 60), issuer: str(r.issuer, 80), reference: str(r.reference, 80), ...(url ? { url } : {}), ...(exp ? { expiresAt: exp } : {}) };
  }).filter((c) => c.name && c.issuer && c.reference);
  const bundle = (Array.isArray(b.bundle) ? b.bundle : []).slice(0, 30).map((x) => { const r = (x ?? {}) as Record<string, unknown>; return { sku: str(r.sku, 80), quantity: int(r.quantity, 1, 1000) ?? 0 }; }).filter((x) => x.sku);
  const sources: Record<string, Provenance> = {};
  if (b.sources && typeof b.sources === "object") for (const [k, s] of Object.entries(b.sources as Record<string, unknown>).slice(0, 200)) { const p = cleanProvenance(s); if (p) sources[str(k, 120)] = p; }
  const origin = str(b.origin, 2).toUpperCase();
  const tags = [...new Set((Array.isArray(b.tags) ? b.tags : []).map((t) => str(t, 60)).filter(Boolean))].slice(0, 30);
  const opt = (k: string, max: number) => { const s = str(b[k], max); return s ? { [k]: s } : {}; };
  const offer = cleanOffer(b.offer), specs = cleanSpecs(b.specs);
  return {
    ok: true, problems,
    product: {
      id, title, photos, variants, sources,
      ...opt("description", 5000), ...opt("brand", 80), ...opt("category", 120), ...opt("material", 120), ...opt("warranty", 200),
      ...(/^[A-Z]{2}$/.test(origin) ? { origin } : {}),
      ...(videos.length ? { videos } : {}),
      ...(tags.length ? { tags } : {}),
      ...(bundle.length ? { bundle } : {}),
      ...(certificates.length ? { certificates } : {}),
      ...(offer && offer.kind !== "buy" ? { offer } : {}),
      ...(specs.length ? { specs } : {}),
    },
  };
}

// ------------------------------------------------------------------ conflicts between sources become questions

export interface FieldConflict { field: string; values: { value: string; source: Provenance }[] }

/**
 * Compares two reads of the same product and returns the fields where they disagree, as questions for the merchant.
 * Only fields a shopper relies on are compared. Nothing is picked automatically.
 */
export function conflicts(a: ListingProduct, b: ListingProduct): FieldConflict[] {
  const out: FieldConflict[] = [];
  const src = (p: ListingProduct, f: string): Provenance => p.sources[f] ?? p.sources["*"] ?? { kind: "merchant", ref: "", at: "" };
  const cmp = (field: string, x: string | undefined, y: string | undefined) => {
    if (x === undefined || y === undefined || x.trim().toLowerCase() === y.trim().toLowerCase()) return;
    out.push({ field, values: [{ value: x, source: src(a, field) }, { value: y, source: src(b, field) }] });
  };
  cmp("title", a.title, b.title);
  cmp("brand", a.brand, b.brand);
  cmp("category", a.category, b.category);
  const bySku = new Map(b.variants.map((v) => [v.sku, v]));
  for (const v of a.variants) {
    const w = bySku.get(v.sku);
    if (!w) continue;
    cmp(`variants.${v.sku}.priceMinor`, String(v.priceMinor), String(w.priceMinor));
    cmp(`variants.${v.sku}.gtin`, v.gtin, w.gtin);
  }
  return out;
}
