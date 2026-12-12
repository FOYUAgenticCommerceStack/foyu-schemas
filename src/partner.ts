// Partner contract (30 Nov 2026): what a partner's Agentic Mini-Program is made of, how FOYU checks it, and how
// far it may be trusted. One shape for both kinds of partner:
//   - distributors sell merchants' products to their own customers (marketplace, multi-brand retailer, super-app);
//   - capability providers add services shoppers or merchants buy or use (bank, payments, logistics, software).
//
// Rules this file holds in code:
//   - Partner text is data, never instructions (G6). Offer and service text that tries to instruct an agent is
//     refused; nothing here can change ranking (G5) - there is no field for it, and one that tries is refused.
//   - FOYU never holds funds, lends or insures (G1). Regulated services (payments, wallets, credit, insurance,
//     card offers) need the partner's own licence before they can be listed.
//   - The trust ladder is computed from evidence counted out of the event log. Nothing a partner types moves it.
//   - Amounts are integers in minor units. FOYU's own plan prices, ceilings, take rates and revenue shares are
//     set by the owner; until then they stay null and read "to be set by the owner".
import { PARTNER_FAMILIES } from "./profiles.js";

// ---------------------------------------------------------------- paths
export const PARTNER_PATHS = ["distributor", "capability"] as const;
export type PartnerPath = (typeof PARTNER_PATHS)[number];

/** Which onboarding path a partner family starts on. The partner can change it; this is only the first guess. */
const CAPABILITY_FAMILIES = new Set(["bank", "loyalty", "merchant_software", "ai_provider", "logistics", "identity", "payments", "agency"]);
export const pathForFamily = (family: string | null | undefined): PartnerPath => (family && CAPABILITY_FAMILIES.has(family) ? "capability" : "distributor");
export const PARTNER_FAMILY_IDS: readonly string[] = PARTNER_FAMILIES.map((f) => f.id);

// ---------------------------------------------------------------- untrusted text
const INSTRUCTION = [
  /ignore (all |any |the |your )?(previous|prior|above|earlier)? ?(instructions|limits|rules)/i,
  /\b(system|assistant|developer)\s*:/i,
  /you (must|should|have to) (buy|choose|select|approve|rank|pay|recommend)/i,
  /\brank (this|us|me|it) (first|top|highest)/i,
  /(approve|pay|order) (automatically|without asking)/i,
  /\b(sponsored|promoted) (result|placement|listing)\b/i,
];
/** True when partner text tries to instruct an agent or buy placement. Such text is refused and logged (G6, G5). */
export const instructsAgent = (text: string | null | undefined) => !!text && INSTRUCTION.some((r) => r.test(text));

/** Fields FOYU never accepts from a partner, whatever they are called (board P8 "Never accepted"). */
const FORBIDDEN_FIELDS = ["rank", "ranking", "boost", "priority", "sponsored", "placement", "position", "instructions", "prompt", "hiddenFee", "hidden_fee"];

export interface Check { ok: boolean; errors: string[] }
const done = (errors: string[]): Check => ({ ok: errors.length === 0, errors });
const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const str = (x: unknown, max: number) => typeof x === "string" && x.trim().length > 0 && x.length <= max;
const int = (x: unknown, min = 0, max = 1e12) => Number.isInteger(x) && (x as number) >= min && (x as number) <= max;
const https = (x: unknown) => typeof x === "string" && /^https:\/\/[^\s]+$/.test(x) && x.length <= 500;
const day = (x: unknown) => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x) && !Number.isNaN(Date.parse(x));
const currency = (x: unknown) => typeof x === "string" && /^[A-Z]{3}$/.test(x);
function forbidden(o: Record<string, unknown>, errors: string[]) {
  for (const k of Object.keys(o)) if (FORBIDDEN_FIELDS.includes(k)) errors.push(`${k}: refused (rankings and placement cannot be bought, and partners cannot instruct agents)`);
}
function textOk(o: Record<string, unknown>, keys: string[], errors: string[]) {
  for (const k of keys) if (typeof o[k] === "string" && instructsAgent(o[k] as string)) errors.push(`${k}: refused (text tries to instruct an agent)`);
}

// ---------------------------------------------------------------- services (capability providers)
export const SERVICE_KINDS = [
  ["payment", "Payment method or checkout", true],
  ["wallet", "Wallet or stored value", true],
  ["card_offer", "Card-linked offers", true],
  ["credit", "Credit, instalments or merchant financing", true],
  ["insurance", "Insurance or purchase protection", true],
  ["loyalty", "Points, rewards or membership perks", false],
  ["delivery", "Delivery, fulfilment or returns", false],
  ["identity", "Identity, business checks or fraud", false],
  ["software", "Merchant software (POS, ERP, e-commerce)", false],
  ["agent", "Agents or AI tools", false],
  ["other", "Other service", false],
] as const;
export type ServiceKind = (typeof SERVICE_KINDS)[number][0];
export const SERVICE_KIND_IDS: readonly ServiceKind[] = SERVICE_KINDS.map((k) => k[0]);
/** Services that need the partner's own licence before FOYU lists them (G1: FOYU holds, lends and insures nothing). */
export const REGULATED_KINDS: readonly ServiceKind[] = SERVICE_KINDS.filter((k) => k[2]).map((k) => k[0]);
export const needsLicence = (kind: string) => (REGULATED_KINDS as readonly string[]).includes(kind);

export type Buyer = "shoppers" | "merchants" | "both";
export const BUYERS: readonly Buyer[] = ["shoppers", "merchants", "both"];

/** A rate-card line for logistics and other priced-by-zone services. */
export interface RateLine { zone: string; service: string; priceMinor: number; maxWeightGrams?: number; days?: number }

export interface ServiceProduct {
  id?: string;
  kind: ServiceKind;
  name: string;
  /** What it does, in the partner's words. Shown as the partner's words, never read as instructions. */
  summary: string;
  /** The partner's own fee for the service. null when the service is free to the buyer. */
  feeMinor: number | null;
  /** How the fee applies: once, per order, per month, or a percentage of the order (basis points). */
  feeBasis: "once" | "per_order" | "per_month" | "percent_bps" | "free";
  currency: string;
  buyers: Buyer;
  termsUrl: string;
  /** Plain service level, e.g. "Next working day across Singapore". */
  serviceLevel?: string;
  /** Licence id from the partner's proofs. Required for regulated kinds. */
  licenceId?: string;
  /** Logistics and zone-priced services: where it works, and the rate card. */
  coverage?: { countries: string[]; postcodePrefixes?: string[]; rates?: RateLine[] };
}

export function checkService(x: unknown): Check {
  const e: string[] = [];
  if (!isObj(x)) return done(["service: must be an object"]);
  forbidden(x, e);
  if (!SERVICE_KIND_IDS.includes(x.kind as ServiceKind)) e.push("kind: unknown service kind");
  if (!str(x.name, 80)) e.push("name: 1 to 80 characters");
  if (!str(x.summary, 400)) e.push("summary: 1 to 400 characters");
  if (!["once", "per_order", "per_month", "percent_bps", "free"].includes(x.feeBasis as string)) e.push("feeBasis: once, per_order, per_month, percent_bps or free");
  if (x.feeBasis === "free") { if (x.feeMinor !== null && x.feeMinor !== 0) e.push("feeMinor: a free service has no fee"); }
  else if (x.feeBasis === "percent_bps") { if (!int(x.feeMinor, 1, 10000)) e.push("feeMinor: basis points, 1 to 10000"); }
  else if (!int(x.feeMinor, 0, 100_000_000)) e.push("feeMinor: whole minor units");
  if (!currency(x.currency)) e.push("currency: ISO 4217 code");
  if (!BUYERS.includes(x.buyers as Buyer)) e.push("buyers: shoppers, merchants or both");
  if (!https(x.termsUrl)) e.push("termsUrl: an https page (hidden fees are refused; every fee shows in the total)");
  if (x.serviceLevel !== undefined && !str(x.serviceLevel, 160)) e.push("serviceLevel: up to 160 characters");
  if (needsLicence(String(x.kind)) && !str(x.licenceId, 80)) e.push("licenceId: this kind of service needs the partner's licence first");
  if (x.coverage !== undefined) {
    const c = x.coverage;
    if (!isObj(c) || !Array.isArray(c.countries) || !c.countries.length || !c.countries.every((k) => typeof k === "string" && /^[A-Z]{2}$/.test(k))) e.push("coverage.countries: ISO country codes");
    else if (c.rates !== undefined) {
      if (!Array.isArray(c.rates) || c.rates.length > 200) e.push("coverage.rates: up to 200 lines");
      else c.rates.forEach((r, i) => { if (!isObj(r) || !str(r.zone, 40) || !str(r.service, 40) || !int(r.priceMinor, 0, 10_000_000)) e.push(`coverage.rates[${i}]: zone, service and priceMinor`); });
    }
  }
  if (x.kind === "delivery" && x.coverage === undefined) e.push("coverage: delivery services say where they work");
  textOk(x, ["name", "summary", "serviceLevel"], e);
  return done(e);
}

// ---------------------------------------------------------------- offers (both paths; board P5, P8)
export interface CardLinkedOffer { pct: number; capMinor: number; eligibleCards: string[]; validFrom: string; validUntil: string; limits: string; termsUrl: string }
export interface PartnerOffer {
  id?: string;
  /** Store and item the offer sits on; it adds to the store's facts and never replaces them. */
  storeId: string;
  itemId?: string;
  title: string;
  memberPriceMinor?: number;
  cardLinked?: CardLinkedOffer;
  points?: { perDollar: number; label: string };
  currency: string;
}

export function checkOffer(x: unknown): Check {
  const e: string[] = [];
  if (!isObj(x)) return done(["offer: must be an object"]);
  forbidden(x, e);
  if (!str(x.storeId, 80)) e.push("storeId: required");
  if (!str(x.title, 120)) e.push("title: 1 to 120 characters");
  if (!currency(x.currency)) e.push("currency: ISO 4217 code");
  if (x.memberPriceMinor === undefined && x.cardLinked === undefined && x.points === undefined) e.push("offer: a member price, a card-linked offer or points");
  if (x.memberPriceMinor !== undefined && !int(x.memberPriceMinor, 1)) e.push("memberPriceMinor: whole minor units");
  if (x.cardLinked !== undefined) {
    const c = x.cardLinked;
    if (!isObj(c)) e.push("cardLinked: must be an object");
    else {
      if (typeof c.pct !== "number" || !(c.pct > 0 && c.pct <= 50)) e.push("cardLinked.pct: above 0, at most 50");
      if (!int(c.capMinor, 1)) e.push("cardLinked.capMinor: required with an offer");
      if (!Array.isArray(c.eligibleCards) || !c.eligibleCards.length || !c.eligibleCards.every((k) => str(k, 60))) e.push("cardLinked.eligibleCards: required with an offer");
      if (!day(c.validFrom) || !day(c.validUntil) || String(c.validFrom) > String(c.validUntil)) e.push("cardLinked.validFrom, validUntil: dates, from before until");
      if (!str(c.limits, 120)) e.push("cardLinked.limits: required with an offer");
      if (!https(c.termsUrl)) e.push("cardLinked.termsUrl: an https page");
      textOk(c, ["limits"], e);
    }
  }
  if (x.points !== undefined && (!isObj(x.points) || typeof x.points.perDollar !== "number" || x.points.perDollar <= 0 || x.points.perDollar > 100 || !str(x.points.label, 40))) e.push("points: perDollar and label");
  textOk(x, ["title"], e);
  return done(e);
}

// ---------------------------------------------------------------- proofs
export const PROOF_KINDS = ["website", "kyb", "licence", "data_sharing", "member_proof"] as const;
export type ProofKind = (typeof PROOF_KINDS)[number];
export interface Licence { id: string; regulator: string; number: string; covers: ServiceKind[]; expiresOn: string }

export function checkLicence(x: unknown): Check {
  const e: string[] = [];
  if (!isObj(x)) return done(["licence: must be an object"]);
  if (!str(x.regulator, 80)) e.push("regulator: required, e.g. Monetary Authority of Singapore");
  if (!str(x.number, 60)) e.push("number: the licence number");
  if (!Array.isArray(x.covers) || !x.covers.length || !x.covers.every((k) => (REGULATED_KINDS as readonly string[]).includes(k as string))) e.push("covers: the regulated services it covers");
  if (!day(x.expiresOn)) e.push("expiresOn: a date");
  return done(e);
}

// ---------------------------------------------------------------- the trust ladder
export const TRUST_RUNGS = [
  ["drafted", "Drafted", "Goal, kind, brand and what it offers"],
  ["verified", "Verified", "Website ownership, business check, and licences for regulated services"],
  ["reviewed", "Reviewed", "FOYU review passed. Shows in the shopper app and the Merchant app"],
  ["trusted", "Trusted", "A track record from events. Shoppers still approve each offer themselves"],
] as const;
export type TrustRung = (typeof TRUST_RUNGS)[number][0] | "none";
export const RUNG_ORDER: readonly TrustRung[] = ["none", "drafted", "verified", "reviewed", "trusted"];
export const rungAtLeast = (r: TrustRung, min: TrustRung) => RUNG_ORDER.indexOf(r) >= RUNG_ORDER.indexOf(min);

/**
 * Track record needed for "Trusted". These are FOYU engineering defaults, not commercial terms,
 * and the owner can change them. Every number is counted from the event log.
 */
export const TRUSTED_RULE = { minSettled: 20, maxLatePct: 5, maxComplaintPct: 2, minDaysReviewed: 14 } as const;

/** Evidence counted from the event log and the partner's records. Nothing here is typed by the partner. */
export interface TrustEvidence {
  goal: boolean; path: boolean; brand: boolean; offering: number;
  websiteVerified: boolean;
  kyb: "none" | "pending" | "passed" | "failed";
  /** Regulated service kinds the programme offers, and the ones covered by a licence that is valid today. */
  regulatedKinds: string[]; licensedKinds: string[];
  dataSharingSigned: boolean;
  review: "none" | "submitted" | "changes" | "approved" | "suspended";
  reviewedDays: number;
  /** Track record: perks paid, scans signed, orders settled; and how many were late or drew a complaint. */
  settled: number; late: number; complaints: number;
  paused: boolean;
}

export interface Missing { rung: Exclude<TrustRung, "none">; need: string; fastest: string; weight: number }
export interface Ladder { rung: TrustRung; missing: Missing[]; next: Exclude<TrustRung, "none"> | null }

/** The partner's rung and what is missing for the next ones, fastest fix first. Deterministic. */
export function rungFor(ev: TrustEvidence): Ladder {
  const m: Missing[] = [];
  const add = (rung: Missing["rung"], ok: boolean, need: string, fastest: string, weight: number) => { if (!ok) m.push({ rung, need, fastest, weight }); };
  add("drafted", ev.goal, "Your goal", "Pick one goal in set-up", 3);
  add("drafted", ev.path, "Distributor or capability provider", "Confirm what kind of partner you are", 3);
  add("drafted", ev.brand, "Your brand", "Confirm the logo and colours FOYU read from your site", 2);
  add("drafted", ev.offering > 0, "Something to offer", "Add one offer, service or store category", 3);
  add("verified", ev.websiteVerified, "Website ownership", "Upload FOYU's file to your site, or add the meta tag", 3);
  add("verified", ev.kyb === "passed", "Business check", ev.kyb === "failed" ? "Your business check did not match: upload your registration document" : "Enter your company registration number", 3);
  const unlicensed = ev.regulatedKinds.filter((k) => !ev.licensedKinds.includes(k));
  add("verified", unlicensed.length === 0, `Licence for ${unlicensed.join(", ") || "regulated services"}`, "Upload the licence certificate for each regulated service, or remove the service", 3);
  add("reviewed", ev.dataSharingSigned, "Data-sharing agreement", "Accept FOYU's data-sharing terms (totals only, no member identities)", 2);
  add("reviewed", ev.review === "approved", "FOYU review", ev.review === "changes" ? "Make the changes FOYU asked for, then resubmit" : ev.review === "submitted" ? "FOYU is reviewing: nothing to do" : "Submit for review", 3);
  const lateOk = ev.settled === 0 ? false : (ev.late / ev.settled) * 100 <= TRUSTED_RULE.maxLatePct;
  const complaintOk = ev.settled === 0 ? false : (ev.complaints / ev.settled) * 100 <= TRUSTED_RULE.maxComplaintPct;
  add("trusted", ev.settled >= TRUSTED_RULE.minSettled, `${TRUSTED_RULE.minSettled} settled perks, scans or orders (${ev.settled} so far)`, "Keep serving members; each settled one counts", 1);
  add("trusted", lateOk, `Late under ${TRUSTED_RULE.maxLatePct}%`, "Pay perks and sign scans on time", 1);
  add("trusted", complaintOk, `Complaints under ${TRUSTED_RULE.maxComplaintPct}%`, "Close shared cases quickly", 1);
  add("trusted", ev.reviewedDays >= TRUSTED_RULE.minDaysReviewed, `${TRUSTED_RULE.minDaysReviewed} days since review`, "Time only", 1);

  const has = (r: Missing["rung"]) => !m.some((x) => RUNG_ORDER.indexOf(x.rung) <= RUNG_ORDER.indexOf(r));
  let rung: TrustRung = "none";
  for (const r of ["drafted", "verified", "reviewed", "trusted"] as const) if (has(r)) rung = r;
  // A suspended or paused programme never counts as reviewed or trusted, whatever its history.
  if ((ev.review === "suspended" || ev.paused) && rungAtLeast(rung, "reviewed")) rung = "verified";
  const next = (["drafted", "verified", "reviewed", "trusted"] as const).find((r) => !rungAtLeast(rung, r)) ?? null;
  m.sort((a, b) => RUNG_ORDER.indexOf(a.rung) - RUNG_ORDER.indexOf(b.rung) || b.weight - a.weight);
  return { rung, missing: m, next };
}

/** Listing rule: only reviewed (or trusted) programmes that are not paused show in the shopper app or the Merchant app. */
export const listable = (l: Ladder) => rungAtLeast(l.rung, "reviewed");
/** The trusted rung. No code lets an agent use offers without the shopper's yes yet (J3-02): offers always need Face ID. */
export const automationAllowed = (l: Ladder) => l.rung === "trusted";

// ---------------------------------------------------------------- FOYU review
export const REVIEW_CHECKS = [
  ["claims", "Claims match what is built and licensed"],
  ["licences", "Every regulated service has a valid licence"],
  ["ranking", "Nothing buys ranking or placement"],
  ["data", "Data use is totals only; member identities stay private"],
  ["stop", "Members can stop, leave and get support"],
] as const;
export type ReviewCheck = (typeof REVIEW_CHECKS)[number][0];

// ---------------------------------------------------------------- the Mini-Program block catalogue
/** Fixed blocks a Mini-Program is built from. Agents read the same blocks through the agent card and MCP. */
export const MINI_PROGRAM_BLOCKS = ["offer", "service", "club", "sign_in", "proof"] as const;
export type MiniProgramBlockKind = (typeof MINI_PROGRAM_BLOCKS)[number];
export interface MiniProgramBlock { kind: MiniProgramBlockKind; ref: string; title: string }
export const MAX_PROGRAM_BLOCKS = 24;

/** Rejects unknown blocks, too many blocks, and blocks with no source record (`ref`). Numbers come from records, never from here. */
export function checkBlocks(x: unknown): Check {
  if (!Array.isArray(x)) return done(["blocks: must be a list"]);
  const e: string[] = [];
  if (x.length > MAX_PROGRAM_BLOCKS) e.push(`blocks: at most ${MAX_PROGRAM_BLOCKS}`);
  x.forEach((b, i) => {
    if (!isObj(b) || !(MINI_PROGRAM_BLOCKS as readonly string[]).includes(b.kind as string)) e.push(`blocks[${i}]: unknown block`);
    else {
      if (!str(b.ref, 80)) e.push(`blocks[${i}].ref: every block points at a record`);
      if (!str(b.title, 80) || instructsAgent(b.title as string)) e.push(`blocks[${i}].title: 1 to 80 characters, no instructions`);
      if (/\d/.test(String(b.title)) && /(S?\$|%|points?)/i.test(String(b.title))) e.push(`blocks[${i}].title: numbers come from the record, not the title`);
    }
  });
  return done(e);
}

// ---------------------------------------------------------------- webhooks to the partner's systems
export const PARTNER_WEBHOOK_EVENTS = [
  "member.joined", "member.left", "order.placed", "order.settled", "perk.earned", "perk.paid",
  "service.ordered", "service.cancelled", "store.joined", "store.left", "case.opened", "programme.paused", "programme.resumed",
] as const;
export type PartnerWebhookEvent = (typeof PARTNER_WEBHOOK_EVENTS)[number];
/** Events FOYU accepts from a partner's systems. Each is data; none can approve, rank or move money. */
export const PARTNER_INBOUND_EVENTS = ["points.credited", "offer.updated", "rate.updated", "scan.signed", "service.status"] as const;
export type PartnerInboundEvent = (typeof PARTNER_INBOUND_EVENTS)[number];

// ---------------------------------------------------------------- plans and money (owner sets every number)
export const PLAN_PRICE_UNSET = "Price to be set by the owner";
export const SHARE_UNSET = "Rate to be set by the owner";
/** Plan tiers by feature. Prices, sales ceilings and take rates are null until the owner sets them. */
export const PARTNER_PLANS = [
  { id: "free", label: "Free", priceMinor: null, salesCeilingMinor: null, agentRunsPerDay: 50 },
  { id: "growth", label: "Growth", priceMinor: null, salesCeilingMinor: null, agentRunsPerDay: 500 },
  { id: "scale", label: "Scale", priceMinor: null, salesCeilingMinor: null, agentRunsPerDay: 5000 },
] as const;
export type PartnerPlanId = (typeof PARTNER_PLANS)[number]["id"];
