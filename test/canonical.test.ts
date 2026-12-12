import { describe, expect, it } from "vitest";
import { validateCanonical, CANONICAL_NAMES, CANONICAL_VERSION } from "../src/index.js";
import type { Canonical, CartDecisionRequest } from "../src/index.js";

const cart: Canonical.Cart = {
  id: "cart_1", merchantId: "m_demo_1", currency: "USD",
  lines: [{ id: "l1", sku: "sku-1", title: "Oat milk", quantity: 2, unitPriceMinor: 1200, totals: [{ type: "subtotal", amountMinor: 2400 }] }],
  totals: [{ type: "subtotal", amountMinor: 2400 }, { type: "total", amountMinor: 2900 }],
};

describe("canonical model (FOYU Bridge)", () => {
  it("ships every object of canonical/1.0", () => {
    expect(CANONICAL_VERSION).toBe("canonical/1.0");
    for (const n of ["Cart", "Order", "Agent", "Mandate", "Product", "Money", "Extension"]) expect(CANONICAL_NAMES).toContain(n);
  });
  it("accepts a good cart", () => {
    expect(validateCanonical("Cart", cart)).toEqual({ ok: true, errors: [] });
  });
  it("refuses a cart with a card number or a lowercase currency", () => {
    expect(validateCanonical("Cart", { ...cart, cardNumber: "4242424242424242" }).ok).toBe(false);
    expect(validateCanonical("Cart", { ...cart, currency: "usd" }).ok).toBe(false);
  });
  it("an agent is never a person (G4)", () => {
    const agent = { kind: "agent", id: "a1", protocol: "ucp", credentialType: "http_signature", verified: true };
    expect(validateCanonical("Agent", agent).ok).toBe(true);
    expect(validateCanonical("Agent", { ...agent, kind: "human" }).ok).toBe(false);
  });
  it("unknown objects are refused", () => {
    expect(validateCanonical("Nope", {}).ok).toBe(false);
  });
  it("the decideCart request carries only identifiers and numbers", () => {
    const req: CartDecisionRequest = {
      mandateId: "mdt_1", idempotencyKey: "idk_1", principal: "p_1",
      agent: { id: "a1", protocol: "ucp", verified: true },
      cart: { merchant: "m_demo_1", lines: [{ sku: "sku-1", quantity: 2, total: { amountMinor: 2400, currency: "USD" } }], total: { amountMinor: 2900, currency: "USD" } },
      cartHash: "03acafd2e6799eb8e2687b9014cbd455dfde0917ead0c55d4aa9e5abbc3faa41",
    };
    expect(JSON.stringify(req)).not.toMatch(/\s/);
  });
});
