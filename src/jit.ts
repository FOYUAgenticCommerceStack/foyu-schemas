import type { StorePassport } from "./passport.js";

// Just-in-time UI (G8, 30 Nov 2026): a small view composed for one decision, on top of the agent-ready static pages
// (storefronts, Mini-Store cards). Three layers:
//  - Base: what FOYU checked (offers, signed terms, passport, agreed deals, the shopper's limits). Facts only.
//  - Composer: picks blocks from a fixed catalogue and their order. Deterministic rules by default; a model may
//    propose a plan (a list of block kinds), but code drops anything outside the catalogue or without facts, and
//    fills every value itself. A model never writes a number, a price or a word the shopper reads as a fact.
//  - Renderer: Pip's answer in the app (an AG-UI ACTIVITY_SNAPSHOT), the same event over MCP and Bridge.
// Store text (titles, names) is shown as data and never read as instructions (G6).

export const ACTIVITY_DECISION = "foyu.decision";

/** The fixed block catalogue. */
export const DECISION_BLOCKS = ["pick", "compare", "deal", "terms", "passport", "limit", "why", "ask"] as const;
export type DecisionBlockKind = (typeof DECISION_BLOCKS)[number];

/** What the shopper is deciding on, read from their words by fixed keywords. */
export type DecisionNeed = "cheapest" | "fastest" | "returns" | "compare" | "general";

export interface DecisionOption {
  title: string; store: string; priceMinor: number; currency: string; deliveryDays: number; returnsDays: number;
  /** Signed delivery and returns terms. */
  attested: boolean;
}
export interface DecisionFacts {
  intent: string;
  /** Ranked by Magister; the first is the pick. */
  options: DecisionOption[];
  /** A price Pip agreed with the pick's store agent, bound to this shopper's mandate. */
  deal?: { store: string; listMinor: number; agreedMinor: number };
  /** Store passport of the pick's store. */
  passport?: StorePassport;
  /** The shopper's per-order limit. */
  perOrderMinor?: number;
  /** The order needs the shopper's yes (Magister says ask, or the trust layer must ask). */
  mustAsk: boolean;
  askWhy?: string;
}

export type DecisionBlock =
  | { kind: "pick"; title: string; store: string; priceMinor: number; currency: string; line: string }
  | { kind: "compare"; by: "price" | "delivery" | "returns"; rows: { title: string; store: string; priceMinor: number; deliveryDays: number; returnsDays: number; pick: boolean }[] }
  | { kind: "deal"; store: string; listMinor: number; agreedMinor: number; savedMinor: number }
  | { kind: "terms"; deliveryDays: number; returnsDays: number; signed: boolean }
  | { kind: "passport"; store: string; facts: string[] }
  | { kind: "limit"; priceMinor: number; perOrderMinor: number; percent: number }
  | { kind: "why"; lines: string[] }
  /** The approval card. It always names the amount and the store, and the renderer always shows Stop (G6 checks). */
  | { kind: "ask"; why: string; store: string; priceMinor: number; currency: string; stop: true };

export interface DecisionView { need: DecisionNeed; blocks: DecisionBlock[]; composedBy: "rules" | "plan" }
export interface DecisionEvent { type: "ACTIVITY_SNAPSHOT"; messageId: string; activityType: typeof ACTIVITY_DECISION; content: DecisionView; replace: true; timestamp: number }

/** At most this many blocks besides "ask", so the view stays one glance. */
export const MAX_BLOCKS = 4;

const NEEDS: [DecisionNeed, RegExp][] = [
  ["compare", /\b(compare|vs|versus|which|options|difference)\b/i],
  ["cheapest", /\b(cheap|cheapest|budget|lowest|best price|deal|under|save)\b/i],
  ["fastest", /\b(fast|fastest|today|tonight|tomorrow|urgent|asap|quick)\b/i],
  ["returns", /\b(return|returns|refund|exchange)\b/i],
];
export const needOf = (intent: string): DecisionNeed => NEEDS.find(([, r]) => r.test(intent))?.[0] ?? "general";

const ORDER: Record<DecisionNeed, DecisionBlockKind[]> = {
  cheapest: ["pick", "deal", "compare", "limit", "why"],
  fastest: ["pick", "terms", "compare", "why", "passport"],
  returns: ["pick", "terms", "passport", "why", "compare"],
  compare: ["compare", "pick", "deal", "passport", "why"],
  general: ["pick", "deal", "why", "passport", "terms"],
};

const day = (n: number) => `${n} day${n === 1 ? "" : "s"}`;

function passportFacts(p: StorePassport): string[] {
  const out: string[] = [];
  if (p.websiteProven) out.push("Owns its website");
  if (p.termsSigned) out.push("Signed delivery and returns terms");
  if (p.prices) out.push(p.prices.aboveUsual ? `${p.prices.aboveUsual} of ${p.prices.checked} prices above its usual` : `${p.prices.checked} prices at or below its usual`);
  if (p.promise.keepRate !== null) out.push(`Kept ${Math.round(p.promise.keepRate * 100)}% of ${p.promise.settled} promises`);
  if (p.signedAgent) out.push("Agent signed by FOYU");
  if (p.facts) out.push(`Fact sheet ${p.facts.score} of ${p.facts.of}`);
  if (p.arrivals && p.arrivals.answered >= 5) out.push(`${p.arrivals.arrived} of ${p.arrivals.answered} shoppers said it arrived as described`);
  return out;
}

function block(kind: DecisionBlockKind, f: DecisionFacts, need: DecisionNeed): DecisionBlock | null {
  const [top] = f.options;
  if (!top) return null;
  switch (kind) {
    case "pick": {
      const line = [`Delivers in ${day(top.deliveryDays)}`, top.returnsDays ? `${top.returnsDays}-day returns` : "No returns"].join(" · ");
      return { kind, title: top.title, store: top.store, priceMinor: top.priceMinor, currency: top.currency, line };
    }
    case "compare": {
      if (f.options.length < 2) return null;
      const by = need === "fastest" ? "delivery" : need === "returns" ? "returns" : "price";
      const rows = f.options.slice(0, 3).map((o, i) => ({ title: o.title, store: o.store, priceMinor: o.priceMinor, deliveryDays: o.deliveryDays, returnsDays: o.returnsDays, pick: i === 0 }));
      return { kind, by, rows };
    }
    case "deal": {
      const d = f.deal;
      if (!d || d.store !== top.store || !(d.agreedMinor < d.listMinor)) return null;
      return { kind, store: d.store, listMinor: d.listMinor, agreedMinor: d.agreedMinor, savedMinor: d.listMinor - d.agreedMinor };
    }
    case "terms":
      return { kind, deliveryDays: top.deliveryDays, returnsDays: top.returnsDays, signed: top.attested };
    case "passport": {
      const facts = f.passport ? passportFacts(f.passport) : [];
      return facts.length ? { kind, store: top.store, facts } : null;
    }
    case "limit":
      return f.perOrderMinor && f.perOrderMinor > 0 ? { kind, priceMinor: top.priceMinor, perOrderMinor: f.perOrderMinor, percent: Math.round((top.priceMinor / f.perOrderMinor) * 100) } : null;
    case "why": {
      const others = f.options.slice(1);
      const lines: string[] = [];
      // Claims compare like with like (1 Dec 2026): "stores" only when every option is a different store, and
      // delivery or returns only when the pick beats at least one other (three products of one store tie on both).
      const stores = new Set(f.options.map((o) => o.store)).size;
      if (others.length && others.every((o) => top.priceMinor <= o.priceMinor) && others.some((o) => top.priceMinor < o.priceMinor))
        lines.push(stores === f.options.length ? `Lowest price of ${f.options.length} stores` : `Lowest price of the ${f.options.length} shown`);
      if (others.length && others.every((o) => top.deliveryDays <= o.deliveryDays) && others.some((o) => top.deliveryDays < o.deliveryDays)) lines.push("Fastest delivery");
      if (others.length && others.every((o) => top.returnsDays >= o.returnsDays) && others.some((o) => top.returnsDays > o.returnsDays) && top.returnsDays > 0) lines.push("Longest returns window");
      if (top.attested) lines.push("Terms signed by the store");
      if (f.deal && f.deal.store === top.store && f.deal.agreedMinor < f.deal.listMinor) lines.push("Price agreed by Pip, only for you");
      return lines.length ? { kind, lines: lines.slice(0, 3) } : null;
    }
    case "ask":
      return f.mustAsk ? { kind, why: f.askWhy || "This order needs your yes.", store: top.store, priceMinor: top.priceMinor, currency: top.currency, stop: true } : null;
  }
}

/**
 * Compose the view for one decision. `plan` is an optional list of block kinds (from a model or a test); anything
 * outside the catalogue, repeated or without facts is dropped. "ask" is never optional: it is added last whenever the
 * order needs the shopper's yes, and a plan cannot remove it. Same facts and plan, same view.
 */
export function composeDecision(f: DecisionFacts, plan?: unknown): DecisionView {
  const need = needOf(f.intent);
  if (!f.options.length) return { need, blocks: [], composedBy: "rules" };
  const fromPlan = Array.isArray(plan)
    ? [...new Set(plan.filter((k): k is DecisionBlockKind => typeof k === "string" && (DECISION_BLOCKS as readonly string[]).includes(k) && k !== "ask"))]
    : [];
  const build = (kinds: DecisionBlockKind[]) => kinds.map((k) => block(k, f, need)).filter((b): b is DecisionBlock => b !== null).slice(0, MAX_BLOCKS);
  let blocks = build(fromPlan);
  // A view always shows what is being decided: the pick or the comparison.
  const usable = blocks.some((b) => b.kind === "pick" || b.kind === "compare");
  const composedBy = usable ? "plan" : "rules";
  if (!usable) blocks = build(ORDER[need]);
  const ask = block("ask", f, need);
  return { need, blocks: ask ? [...blocks, ask] : blocks, composedBy };
}

/**
 * What is wrong with a decision view, as plain strings; empty means it may be shown. A renderer calls this before it
 * draws anything a model touched. The approval card must name the amount and the store and carry Stop; a view that
 * needs the shopper's yes must end with that card; only catalogue blocks; amounts are whole minor units.
 */
export function checkDecisionView(v: DecisionView, mustAsk?: boolean): string[] {
  const out: string[] = [];
  const amount = (n: unknown) => typeof n === "number" && Number.isSafeInteger(n) && n > 0;
  if (v.blocks.length > MAX_BLOCKS + 1) out.push("too many blocks");
  v.blocks.forEach((b, i) => {
    if (!(DECISION_BLOCKS as readonly string[]).includes(b.kind)) out.push(`block ${i}: not in the catalogue`);
    if (b.kind === "ask") {
      if (!amount(b.priceMinor) || !/^[A-Z]{3}$/.test(b.currency ?? "")) out.push("ask: amount missing");
      if (typeof b.store !== "string" || !b.store.trim()) out.push("ask: store missing");
      if (b.stop !== true) out.push("ask: Stop missing");
      if (i !== v.blocks.length - 1) out.push("ask: must be the last block");
    }
    if (b.kind === "pick" && !amount(b.priceMinor)) out.push("pick: amount missing");
    if (b.kind === "limit" && (!amount(b.priceMinor) || !amount(b.perOrderMinor))) out.push("limit: amounts missing");
  });
  if (mustAsk && !v.blocks.some((b) => b.kind === "ask")) out.push("ask: missing although the order needs a yes");
  return out;
}
