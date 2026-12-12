import { describe, expect, it } from "vitest";
import { nextShipmentState, proofEventFor, quoteRequestProblem, rateCardProblem, rateCardQuote, type RateCard, type TrackingEvent } from "../src/delivery.js";

const ev = (o: Partial<TrackingEvent>): TrackingEvent => ({ carrier: "ninjavan", carrierName: "Ninja Van", trackingRef: "NVSG123456789", status: "picked_up", carrierStatus: "Picked Up", observedAt: "2026-11-30T03:00:00.000Z", trust: "carrier_signed_webhook", ...o });
const card: RateCard = { currency: "SGD", countries: ["SG"], services: { standard: { feeMinor: 450, days: 3 }, same_day: { feeMinor: 1200, days: 0 } }, freeOverMinor: 6000, perExtraKgMinor: 100 };
const now = new Date("2026-11-30T03:00:00Z");

describe("delivery contract: only a carrier's own scan moves money", () => {
  it("first pickup scan is 'shipped', later moving scans are timeline only", () => {
    expect(proofEventFor(ev({}), false)).toEqual({ outcome: "shipped", source: "carrier", carrier: "Ninja Van", reference: "NVSG123456789", observedAt: "2026-11-30T03:00:00.000Z" });
    expect(proofEventFor(ev({ status: "in_transit" }), true)).toBeUndefined();
    expect(proofEventFor(ev({ status: "attempt_failed" }), true)).toBeUndefined();
  });
  it("delivered records; returned or lost is not delivered; cancelled before pickup moves nothing", () => {
    expect(proofEventFor(ev({ status: "delivered" }), true)?.outcome).toBe("delivered");
    expect(proofEventFor(ev({ status: "returned" }), true)?.outcome).toBe("not_delivered");
    expect(proofEventFor(ev({ status: "lost" }), true)?.outcome).toBe("not_delivered");
    expect(proofEventFor(ev({ status: "cancelled" }), false)).toBeUndefined();
    expect(proofEventFor(ev({ status: "cancelled" }), true)?.outcome).toBe("not_delivered");
  });
  it("on-demand riders report as couriers, pickup codes as pickups; references are cleaned to Magister's pattern", () => {
    expect(proofEventFor(ev({ carrier: "lalamove", carrierName: "Lalamove", trackingRef: "1234 5678" }), false)).toMatchObject({ source: "courier", reference: "1234-5678" });
    expect(proofEventFor(ev({ carrier: "store_courier", trust: "pickup_code" }), false)).toMatchObject({ source: "pickup" });
    expect(proofEventFor(ev({ carrier: "store_courier", trust: "pickup_code" }), false)).not.toHaveProperty("carrier");
  });
  it("an event FOYU did not get from the carrier never becomes proof", () => {
    expect(proofEventFor(ev({ trust: "store_says" as never }), false)).toBeUndefined();
  });
  it("terminal shipment states never move back", () => {
    expect(nextShipmentState("booked", "picked_up")).toBe("moving");
    expect(nextShipmentState("moving", "delivered")).toBe("delivered");
    expect(nextShipmentState("delivered", "returned")).toBe("delivered");
    expect(nextShipmentState("booked", "cancelled")).toBe("cancelled");
    expect(nextShipmentState("moving", "cancelled")).toBe("failed");
  });
});

describe("store rate card", () => {
  const q = { storeId: "s", service: "standard" as const, from: { country: "SG", postcode: "049145" }, to: { country: "SG", postcode: "238801" }, parcels: [{ weightGrams: 2500 }], currency: "SGD", goodsMinor: 3000 };
  it("fee plus extra kilos, free over the threshold, whole cents only", () => {
    expect(rateCardQuote(card, q, now)).toMatchObject({ amountMinor: 650, source: "rate_card", currency: "SGD" });
    expect(rateCardQuote(card, { ...q, goodsMinor: 6000 }, now)?.amountMinor).toBe(0);
    expect(rateCardQuote(card, { ...q, service: "same_day", goodsMinor: 9000 }, now)?.amountMinor).toBe(1400);
    expect(rateCardQuote(card, { ...q, service: "instant" }, now)).toBeUndefined();
    expect(rateCardQuote(card, { ...q, to: { country: "MY" } }, now)).toBeUndefined();
  });
  it("bad cards and bad requests are refused with a reason", () => {
    expect(rateCardProblem(card)).toBeUndefined();
    expect(rateCardProblem({ ...card, services: { standard: { feeMinor: 4.5, days: 3 } } })).toMatch(/whole number/);
    expect(rateCardProblem({ ...card, services: {} })).toMatch(/at least one/);
    expect(quoteRequestProblem(q)).toBeUndefined();
    expect(quoteRequestProblem({ ...q, parcels: [] })).toMatch(/parcels/);
    expect(quoteRequestProblem({ ...q, to: { country: "SG", lat: "abc", lng: "1" } })).toMatch(/coordinates/);
  });
});
