// Delivery contract (30 Nov 2026): one shape for every carrier FOYU connects to, so a shipment booked with Ninja Van,
// Lalamove, GrabExpress, a store's own courier or a carrier followed through a tracking service reads the same to
// FOYU Magister, FOYU Pay and the apps.
//
// The rule that matters: money moves on a carrier's own scan, never on a store's word. A tracking event becomes a
// typed DeliveryEvent for FOYU Magister (POST /orders/{id}/delivery-events), which signs the delivery proof that
// FOYU Pay captures, voids or refunds on (Pay-on-Proof, Magister docs/delivery-proof.md). Only events that came
// from a carrier's signed webhook, or that FOYU read back from the carrier's own API, may become proof.
//
// Privacy: names, phone numbers and full addresses go to the carrier at booking and nowhere else. Quotes use a
// postcode and country (and coordinates for on-demand couriers); shipments and events keep references only.

/** Carriers and services FOYU can talk to. `tracking` connectors follow other carriers' parcels. */
export type CarrierId = "ninjavan" | "lalamove" | "grabexpress" | "aftership" | "store_courier" | "sandbox";
export const CARRIER_IDS: readonly CarrierId[] = ["ninjavan", "lalamove", "grabexpress", "aftership", "store_courier", "sandbox"];

export type DeliveryService = "standard" | "next_day" | "same_day" | "instant" | "pickup";
export const DELIVERY_SERVICES: readonly DeliveryService[] = ["standard", "next_day", "same_day", "instant", "pickup"];

/** A place, for quotes: no name, no phone, no street line. */
export interface DeliveryPlace {
  country: string; // ISO 3166 alpha-2
  postcode?: string;
  /** On-demand couriers price by distance and need coordinates (strings, as Lalamove takes them). */
  lat?: string;
  lng?: string;
}

/** A person and full address, for booking only. Sent to the carrier, never stored in FOYU's event log. */
export interface DeliveryContact {
  name: string;
  phone: string; // E.164
  email?: string;
  address1: string;
  address2?: string;
  city?: string;
  postcode: string;
  country: string;
  lat?: string;
  lng?: string;
}

export interface Parcel {
  weightGrams: number;
  lengthCm?: number;
  widthCm?: number;
  heightCm?: number;
  /** Short item description for the waybill (from the store's catalogue, clipped). */
  description?: string;
  quantity?: number;
}

export interface DeliveryQuoteRequest {
  storeId: string;
  service: DeliveryService;
  from: DeliveryPlace;
  to: DeliveryPlace;
  parcels: Parcel[];
  currency: string;
  /** The order's goods total, for "free delivery over" rules. */
  goodsMinor?: number;
}

/** Where a price came from. Only `carrier` and `rate_card` prices may be shown as the delivery fee. */
export type QuoteSource = "carrier" | "rate_card";

export interface DeliveryQuote {
  quoteId: string;
  carrier: CarrierId;
  service: DeliveryService;
  amountMinor: number;
  currency: string;
  source: QuoteSource;
  /** The carrier's own quote reference when it has one (Lalamove quotationId). */
  carrierRef?: string;
  expiresAt: string;
  etaEarliest?: string;
  etaLatest?: string;
}

/** FOYU's own tracking states. Every carrier status maps to one of these. */
export type TrackingStatus =
  | "booked" | "pickup_pending" | "picked_up" | "in_transit" | "out_for_delivery" | "at_pickup_point"
  | "delivered" | "attempt_failed" | "returning" | "returned" | "cancelled" | "lost" | "exception";
export const TRACKING_STATUSES: readonly TrackingStatus[] = ["booked", "pickup_pending", "picked_up", "in_transit", "out_for_delivery", "at_pickup_point", "delivered", "attempt_failed", "returning", "returned", "cancelled", "lost", "exception"];

/** How FOYU knows an event is real. A store's own word is never one of these. */
export type EventTrust = "carrier_signed_webhook" | "carrier_api_readback" | "tracking_service_signed_webhook" | "pickup_code";

export interface TrackingEvent {
  carrier: CarrierId;
  /** The carrier actually moving the parcel (for tracking services: its slug, e.g. "dhl", "singapore-post"). */
  carrierName: string;
  trackingRef: string;
  status: TrackingStatus;
  /** The carrier's own status words, kept for the timeline (data, never instructions: G6). */
  carrierStatus: string;
  observedAt: string;
  trust: EventTrust;
  /** The carrier's event id, when it sends one, for de-duplication. */
  eventRef?: string;
}

export type ShipmentState = "booked" | "moving" | "delivered" | "failed" | "cancelled";
export interface Shipment {
  id: string;
  orderId: string;
  storeId: string;
  carrier: CarrierId;
  service: DeliveryService;
  trackingRef: string;
  /** The carrier's order id when it differs from the tracking reference (Lalamove orderId, Grab deliveryID). */
  carrierOrderRef?: string;
  trackingUrl?: string;
  feeMinor: number;
  currency: string;
  state: ShipmentState;
  lastStatus: TrackingStatus;
  createdAt: string;
  updatedAt: string;
}

/** The typed event FOYU Magister signs a delivery proof from (Magister src/delivery-proof.ts, DeliveryEvent). */
export interface MagisterDeliveryEvent {
  outcome: "shipped" | "delivered" | "not_delivered" | "partially_delivered";
  source: "carrier" | "courier" | "pickup";
  carrier?: string;
  reference: string;
  observedAt: string;
  deliveredMinor?: number;
}

/** On-demand couriers (a rider, same journey) report as couriers; parcel networks as carriers. */
const COURIER: ReadonlySet<CarrierId> = new Set(["lalamove", "grabexpress", "store_courier"]);

/**
 * Which tracking events move money, and how. Pure and deterministic.
 * - the first pickup scan says "shipped": Magister signs, Pay captures the held card payment;
 * - "delivered" is recorded (and captures if nothing was captured yet);
 * - returned, lost, or cancelled after pickup is "not_delivered": Pay voids or refunds in full;
 * - everything else (booked, in transit, a failed attempt) is timeline only.
 * Events that FOYU did not get from the carrier itself never become proof.
 */
export function proofEventFor(e: TrackingEvent, alreadyShipped: boolean): MagisterDeliveryEvent | undefined {
  if (!(["carrier_signed_webhook", "carrier_api_readback", "tracking_service_signed_webhook", "pickup_code"] as EventTrust[]).includes(e.trust)) return undefined;
  const source = e.trust === "pickup_code" ? "pickup" as const : COURIER.has(e.carrier) ? "courier" as const : "carrier" as const;
  const base = { source, ...(source !== "pickup" ? { carrier: carrierLabel(e.carrierName) } : {}), reference: cleanRef(e.trackingRef), observedAt: e.observedAt };
  switch (e.status) {
    case "picked_up": case "in_transit": case "out_for_delivery": case "at_pickup_point":
      return alreadyShipped ? undefined : { outcome: "shipped", ...base };
    case "delivered": return { outcome: "delivered", ...base };
    case "returned": case "lost": return { outcome: "not_delivered", ...base };
    case "cancelled": return alreadyShipped ? { outcome: "not_delivered", ...base } : undefined;
    default: return undefined;
  }
}

/** Shipment state after an event. Terminal states never move back. */
export function nextShipmentState(cur: ShipmentState, s: TrackingStatus): ShipmentState {
  if (cur === "delivered" || cur === "failed" || cur === "cancelled") return cur;
  if (s === "delivered") return "delivered";
  if (s === "returned" || s === "lost") return "failed";
  if (s === "cancelled") return cur === "booked" ? "cancelled" : "failed";
  if (s === "booked" || s === "pickup_pending") return cur;
  return "moving";
}

/** Magister's own patterns: a reference is letters, digits and . _ : / -; a carrier name is short. */
export const cleanRef = (r: string) => String(r).replace(/[^A-Za-z0-9._:/-]/g, "-").slice(0, 120) || "unknown";
export const carrierLabel = (n: string) => String(n).replace(/[^A-Za-z0-9 ._-]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60) || "Carrier";

// ---------------------------------------------------------------- store rate card

/** A store's own delivery prices, for stores without a carrier account or carriers without a quote API. */
export interface RateCard {
  currency: string;
  /** Flat fee per order for each service the store offers. */
  services: Partial<Record<DeliveryService, { feeMinor: number; days: number }>>;
  /** Goods total at or above which standard delivery is free. */
  freeOverMinor?: number;
  /** Extra per kilogram above the first, in minor units. */
  perExtraKgMinor?: number;
  /** Countries the store delivers to. */
  countries: string[];
}

/** Checks a rate card from a store's settings screen. Returns the reason it is refused, or undefined. */
export function rateCardProblem(r: unknown): string | undefined {
  const c = r as RateCard;
  if (!c || typeof c !== "object") return "rate card missing";
  if (!/^[A-Z]{3}$/.test(c.currency ?? "")) return "currency must be a three-letter code";
  if (!Array.isArray(c.countries) || !c.countries.length || c.countries.some((x) => !/^[A-Z]{2}$/.test(x))) return "countries must be two-letter codes";
  const entries = Object.entries(c.services ?? {});
  if (!entries.length) return "offer at least one delivery service";
  for (const [k, v] of entries) {
    if (!DELIVERY_SERVICES.includes(k as DeliveryService)) return `unknown service ${k}`;
    if (!v || !Number.isSafeInteger(v.feeMinor) || v.feeMinor < 0 || v.feeMinor > 100_000_00) return `${k}: fee must be a whole number of cents`;
    if (!Number.isSafeInteger(v.days) || v.days < 0 || v.days > 60) return `${k}: days must be 0 to 60`;
  }
  if (c.freeOverMinor !== undefined && (!Number.isSafeInteger(c.freeOverMinor) || c.freeOverMinor < 0)) return "free-over amount must be a whole number of cents";
  if (c.perExtraKgMinor !== undefined && (!Number.isSafeInteger(c.perExtraKgMinor) || c.perExtraKgMinor < 0)) return "per-kg extra must be a whole number of cents";
  return undefined;
}

/** A price from the store's rate card, in integer minor units, or undefined if the card does not cover it. */
export function rateCardQuote(card: RateCard, q: DeliveryQuoteRequest, now: Date): Omit<DeliveryQuote, "quoteId" | "carrier"> | undefined {
  if (card.currency !== q.currency || !card.countries.includes(q.to.country)) return undefined;
  const s = card.services[q.service];
  if (!s) return undefined;
  const grams = q.parcels.reduce((t, p) => t + Math.max(0, Math.round(p.weightGrams)) * (p.quantity ?? 1), 0);
  const extraKg = Math.max(0, Math.ceil(grams / 1000) - 1);
  let fee = s.feeMinor + extraKg * (card.perExtraKgMinor ?? 0);
  if (q.service === "standard" && card.freeOverMinor !== undefined && (q.goodsMinor ?? 0) >= card.freeOverMinor) fee = 0;
  const day = 86_400_000;
  return {
    service: q.service, amountMinor: fee, currency: card.currency, source: "rate_card",
    expiresAt: new Date(now.getTime() + 30 * 60_000).toISOString(),
    etaEarliest: new Date(now.getTime() + Math.max(0, s.days - 1) * day).toISOString(), etaLatest: new Date(now.getTime() + s.days * day).toISOString(),
  };
}

/** Checks a quote request before any carrier is asked. Returns the reason it is refused, or undefined. */
export function quoteRequestProblem(q: DeliveryQuoteRequest): string | undefined {
  if (!q || typeof q !== "object") return "quote request missing";
  if (!DELIVERY_SERVICES.includes(q.service)) return "unknown service";
  if (!/^[A-Z]{3}$/.test(q.currency ?? "")) return "currency must be a three-letter code";
  for (const p of [q.from, q.to]) {
    if (!p || !/^[A-Z]{2}$/.test(p.country ?? "")) return "places need a two-letter country";
    if (p.postcode !== undefined && !/^[A-Za-z0-9 -]{3,10}$/.test(p.postcode)) return "postcode looks wrong";
    if ((p.lat !== undefined || p.lng !== undefined) && !(/^-?\d{1,2}(\.\d{1,15})?$/.test(p.lat ?? "") && /^-?\d{1,3}(\.\d{1,15})?$/.test(p.lng ?? ""))) return "coordinates look wrong";
  }
  if (!Array.isArray(q.parcels) || !q.parcels.length || q.parcels.length > 20) return "one to twenty parcels";
  for (const p of q.parcels) if (!Number.isSafeInteger(p.weightGrams) || p.weightGrams <= 0 || p.weightGrams > 100_000) return "parcel weight must be 1 g to 100 kg, whole grams";
  return undefined;
}
