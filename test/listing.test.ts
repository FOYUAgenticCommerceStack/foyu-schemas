// Mini-Store listing model and automation ladder (30 Nov 2026).
import { describe, expect, it } from "vitest";
import { autoBuyAllowed, cleanListing, conflicts, gtinValid, ladder, type LadderContext, type ListingProduct } from "../src/index.js";

const now = new Date("2026-11-30T12:00:00Z");
const at = "2026-11-30T10:00:00.000Z";
const product = (over: Partial<ListingProduct> = {}): ListingProduct => ({
  id: "p1", title: "Kopi beans 250 g", description: "Single-origin beans roasted in Singapore every week.", brand: "Kopi Corner", category: "Coffee",
  photos: ["https://cdn.example/kopi.jpg"], sources: {},
  variants: [{ sku: "K250", options: [], priceMinor: 1200, currency: "SGD", stock: [{ location: "main", available: true, quantity: 40, observedAt: at }], floorMinor: 1000 }],
  ...over,
});
const ctx = (over: Partial<LadderContext> = {}): LadderContext => ({
  now, ownBrands: ["Kopi Corner"], openConflicts: [], track: { orders: 0, deliveredOnTime: 0, disputes: 0, refunds: 0 }, threshold: null,
  terms: { deliveryDays: 2, returnsDays: 14, cancellation: "Cancel before it ships, in the app.", contact: "help@kopi.example" },
  proofs: [
    { kind: "website", method: "dns_txt", status: "verified", verifiedAt: at, source: { kind: "merchant", ref: "dns", at } },
    { kind: "kyb", method: "acra_uen", status: "verified", verifiedAt: at, source: { kind: "merchant", ref: "uen", at } },
  ],
  ...over,
});

describe("automation ladder", () => {
  it("is not Listed without a price, and says so", () => {
    const r = ladder(product({ variants: [] }), ctx());
    expect(r.rung).toBeNull();
    expect(r.missing[0]).toMatchObject({ rung: "listed", key: "variants" });
  });

  it("stops at Listed and lists every gap for Agent-ready", () => {
    const r = ladder(product({ photos: [], brand: undefined }), ctx({ terms: { deliveryDays: 2 } }));
    expect(r.rung).toBe("listed");
    expect(r.missing.filter((m) => m.rung === "agent_ready").map((m) => m.key).sort()).toEqual(["brand", "photos", "terms.cancel", "terms.contact", "terms.returns"]);
  });

  it("treats stock older than 72 hours as not fresh", () => {
    const old = product({ variants: [{ sku: "K250", options: [], priceMinor: 1200, currency: "SGD", stock: [{ location: "main", available: true, quantity: 4, observedAt: "2026-11-27T11:00:00Z" }] }] });
    expect(ladder(old, ctx()).missing.map((m) => m.key)).toContain("stock");
  });

  it("an unanswered conflict keeps a product below Agent-ready", () => {
    expect(ladder(product(), ctx({ openConflicts: ["variants.K250.priceMinor"] })).rung).toBe("listed");
  });

  it("a reseller needs a brand authorisation to be Verified", () => {
    const r = ladder(product({ brand: "Nespresso" }), ctx());
    expect(r.rung).toBe("agent_ready");
    expect(r.missing.map((m) => m.key)).toContain("proof.brand");
    const ok = ladder(product({ brand: "Nespresso" }), ctx({ proofs: [...ctx().proofs, { kind: "brand_authorisation", subject: "nespresso", method: "foyu_review", status: "verified", source: { kind: "merchant", ref: "letter.pdf", at } }] }));
    expect(ok.rung).toBe("verified");
  });

  it("an expired proof does not count", () => {
    const proofs = ctx().proofs.map((p) => (p.kind === "kyb" ? { ...p, expiresAt: "2026-11-01T00:00:00Z" } : p));
    expect(ladder(product(), ctx({ proofs })).rung).toBe("agent_ready");
  });

  it("stops at Verified until the owner sets the auto-buy bar", () => {
    const r = ladder(product(), ctx({ track: { orders: 500, deliveredOnTime: 500, disputes: 0, refunds: 0 } }));
    expect(r.rung).toBe("verified");
    expect(r.missing).toEqual([{ rung: "auto_buy", key: "threshold", text: "Auto-buy bar to be set by the owner" }]);
    expect(autoBuyAllowed(r)).toBe(false);
  });

  it("reaches Auto-buy only with a track record from events that meets the bar, and a floor", () => {
    const threshold = { minOrders: 10, maxDisputeRate: 0.02, minOnTimeRate: 0.95 };
    expect(ladder(product(), ctx({ threshold, track: { orders: 4, deliveredOnTime: 4, disputes: 0, refunds: 0 } })).missing.map((m) => m.key)).toEqual(["track.orders"]);
    const r = ladder(product(), ctx({ threshold, track: { orders: 20, deliveredOnTime: 20, disputes: 0, refunds: 1 } }));
    expect(autoBuyAllowed(r)).toBe(true);
    const noFloor = product({ variants: [{ ...product().variants[0]!, floorMinor: undefined }] });
    expect(ladder(noFloor, ctx({ threshold, track: { orders: 20, deliveredOnTime: 20, disputes: 0, refunds: 0 } })).missing.map((m) => m.key)).toEqual(["floor"]);
  });
});

describe("cleaning a listing", () => {
  it("keeps the rich fields, drops bad ones, and says why", () => {
    const r = cleanListing({
      id: "p1", title: " Linen apron ", brand: "Clivio", origin: "pt", material: "Linen", warranty: "1 year",
      photos: ["https://cdn.example/a.jpg", "http://insecure.example/b.jpg", "javascript:alert(1)"],
      variants: [
        { sku: "A-M", options: [{ name: "Size", value: "M" }], priceMinor: 3900, currency: "sgd", wasPriceMinor: 4500, gtin: "4006381333931", floorMinor: 3500,
          stock: [{ location: "main", available: true, quantity: 3, observedAt: at }], priceLists: [{ list: "Wholesale", priceMinor: 2900, minQuantity: 10 }] },
        { sku: "A-L", priceMinor: 39.5, currency: "SGD" },
        { sku: "A-S", priceMinor: 3900, currency: "SGD", gtin: "4006381333932", floorMinor: 9999 },
      ],
      sources: { title: { kind: "connector", ref: "shopify", at }, bogus: { kind: "rumour", at } },
      secret: "ignored",
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.product.photos).toEqual(["https://cdn.example/a.jpg"]);
    expect(r.product.origin).toBe("PT");
    expect(r.product.variants.map((v) => v.sku)).toEqual(["A-M", "A-S"]);
    expect(r.product.variants[0]).toMatchObject({ currency: "SGD", wasPriceMinor: 4500, gtin: "4006381333931", floorMinor: 3500 });
    expect(r.product.variants[1]!.gtin).toBeUndefined();
    expect(r.product.variants[1]!.floorMinor).toBeUndefined(); // a floor above the price is dropped
    expect(Object.keys(r.product.sources)).toEqual(["title"]);
    expect(r.problems.join(" ")).toMatch(/A-L skipped/);
    expect(r.problems.join(" ")).toMatch(/not a valid GTIN/);
    expect(JSON.stringify(r.product)).not.toContain("ignored");
  });

  it("keeps up to five https videos with their posters, and drops the rest", () => {
    const v = (n: number) => ({ url: `https://cdn.example/v${n}.mp4`, poster: `https://cdn.example/v${n}.jpg` });
    const r = cleanListing({
      id: "p2", title: "Wrap dress", variants: [{ sku: "W-S", priceMinor: 8900, currency: "SGD" }],
      videos: [{ url: "http://insecure.example/x.mp4" }, { url: "https://cdn.example/a.mp4", poster: "javascript:alert(1)" }, "https://cdn.example/bare.mp4", v(1), v(2), v(3), v(4), v(5)],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.product.videos).toEqual([{ url: "https://cdn.example/a.mp4" }, v(1), v(2), v(3), v(4)]);
    const none = cleanListing({ id: "p3", title: "Plain", variants: [{ sku: "P", priceMinor: 100, currency: "SGD" }] });
    expect(none.ok && none.product.videos).toBeUndefined();
    expect(none.ok && none.product.tags).toBeUndefined();
  });

  it("keeps the store's tags as plain words, without repeats, at most 30", () => {
    const r = cleanListing({ id: "p4", title: "Alba midi dress", variants: [{ sku: "A", priceMinor: 100, currency: "SGD" }],
      tags: ["apparel", " dress ", "dress", 7, "", ...Array.from({ length: 40 }, (_, i) => `t${i}`)] });
    expect(r.ok && r.product.tags?.slice(0, 3)).toEqual(["apparel", "dress", "t0"]);
    expect(r.ok && r.product.tags).toHaveLength(30);
  });

  it("refuses a product with nothing to sell", () => {
    expect(cleanListing({ id: "x", title: "Empty", variants: [] }).ok).toBe(false);
  });

  it("checks GTIN check digits", () => {
    expect(gtinValid("4006381333931")).toBe(true);
    expect(gtinValid("4006381333932")).toBe(false);
    expect(gtinValid("96385074")).toBe(true);
  });
});

describe("conflicts between sources", () => {
  it("turns disagreements into questions, never a silent pick", () => {
    const a = product({ sources: { "*": { kind: "connector", ref: "shopify", at } } });
    const b = product({ brand: "Kopi Corner SG", variants: [{ ...product().variants[0]!, priceMinor: 1350 }], sources: { "*": { kind: "reader", ref: "https://kopi.example", at } } });
    const c = conflicts(a, b);
    expect(c.map((x) => x.field)).toEqual(["brand", "variants.K250.priceMinor"]);
    expect(c[1]!.values.map((v) => v.source.kind)).toEqual(["connector", "reader"]);
  });
});
