// How a product is sold (8 Dec 2026): subscriptions, rentals and services, and the product's own facts.
import { describe, expect, it } from "vitest";
import { cleanListing, cleanOffer, cleanSpecs, offerPer } from "../src/index.js";

describe("offers and specs", () => {
  it("keeps a clean subscription offer and drops what doesn't fit", () => {
    expect(cleanOffer({ kind: "subscription", every: { unit: "month", count: 1 }, termOption: " Term ", termMonths: [24, 3, 3, 200, "6", 12], rrpMinor: 189900, upfrontMinor: 0,
      addOns: [{ name: "Care", priceMinor: 1299 }, { name: "", priceMinor: 5 }, { name: "Bad", priceMinor: -1 }, null], endOfTerm: "upgrade or return" }))
      .toEqual({ kind: "subscription", every: { unit: "month", count: 1 }, termOption: "Term", termMonths: [3, 12, 24], rrpMinor: 189900, addOns: [{ name: "Care", priceMinor: 1299 }], endOfTerm: "upgrade or return" });
    expect(cleanOffer({ kind: "rental", every: { unit: "fortnight", count: 1 } })).toEqual({ kind: "rental" });
    expect(cleanOffer({ kind: "buy", termMonths: [3] })).toEqual({ kind: "buy" });
    expect(cleanOffer({ kind: "lease" })).toBeUndefined();
    expect(cleanOffer(null)).toBeUndefined();
    expect(cleanOffer("subscription")).toBeUndefined();
  });

  it("specs need a name and a value, once per name, at most 40", () => {
    expect(cleanSpecs([{ name: "Storage", value: "256GB" }, { name: "storage", value: "512GB" }, { name: "", value: "x" }, { name: "Colour" }, null])).toEqual([{ name: "Storage", value: "256GB" }]);
    expect(cleanSpecs(Array.from({ length: 60 }, (_, i) => ({ name: `n${i}`, value: "v" })))).toHaveLength(40);
    expect(cleanSpecs("nope")).toEqual([]);
  });

  it("says the period a price is for", () => {
    expect(offerPer({ kind: "subscription", every: { unit: "month", count: 1 } })).toBe("a month");
    expect(offerPer({ kind: "rental", every: { unit: "week", count: 2 } })).toBe("every 2 weeks");
    expect(offerPer({ kind: "subscription" })).toBe("");
    expect(offerPer({ kind: "buy" })).toBe("");
    expect(offerPer(undefined)).toBe("");
  });

  it("a listing carries its offer and specs; a plain sale carries none", () => {
    const base = { id: "ip", title: "iPhone", photos: [], sources: {}, variants: [{ sku: "IP-24", currency: "SGD", priceMinor: 7499, options: [], stock: [] }] };
    const a = cleanListing({ ...base, offer: { kind: "subscription", every: { unit: "month", count: 1 } }, specs: [{ name: "Storage", value: "256GB" }] });
    expect(a.ok && a.product.offer).toEqual({ kind: "subscription", every: { unit: "month", count: 1 } });
    expect(a.ok && a.product.specs).toEqual([{ name: "Storage", value: "256GB" }]);
    const b = cleanListing({ ...base, offer: { kind: "buy" }, specs: [] });
    expect(b.ok && "offer" in b.product).toBe(false);
    expect(b.ok && "specs" in b.product).toBe(false);
  });
});
