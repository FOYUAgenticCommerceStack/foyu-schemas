import { describe, expect, it } from "vitest";
import { cleanFacts, costLine, factScore, EMPTY_FACT_SHEET, RANKING_RULES, WHO_PAYS_LINE } from "../src/index.js";

describe("store fact sheet", () => {
  const full = cleanFacts({ deliveryIncluded: false, deliveryFeeMinor: 500, freeDeliveryOverMinor: 6000, returnsPaidBy: "store",
    cancellation: "Cancel any time before we ship.", disputeContact: "help@store.sg",
    certifications: [{ name: "Halal", issuer: "MUIS", reference: "H-123", url: "https://muis.gov.sg/check" }, { name: "", issuer: "x", reference: "y" }] });

  it("scores five facts", () => {
    expect(factScore(full, { products: 10, freshStock: 9, websiteProven: false }).score).toBe(5);
    const e = factScore(EMPTY_FACT_SHEET, { products: 0, freshStock: 0, websiteProven: false });
    expect(e.score).toBe(0);
    expect(e.missing).toHaveLength(5);
  });

  it("cleans input and drops bad certificates and non-https links", () => {
    expect(full.certifications).toHaveLength(1);
    const c = cleanFacts({ deliveryIncluded: true, deliveryFeeMinor: 500, certifications: [{ name: "A", issuer: "B", reference: "C", url: "javascript:alert(1)" }], extra: 1 });
    expect(c.deliveryFeeMinor).toBeUndefined();
    expect(c.certifications[0]!.url).toBeUndefined();
    expect(Object.keys(c)).not.toContain("extra");
  });

  it("says what delivery costs without charging it", () => {
    expect(costLine(full, 3000, "SGD")).toMatchObject({ known: true, extraMinor: 500 });
    expect(costLine(full, 7000, "SGD").text).toBe("Free delivery at this amount");
    expect(costLine(EMPTY_FACT_SHEET, 3000, "SGD").known).toBe(false);
  });

  it("states that fees never change rank", () => {
    expect(WHO_PAYS_LINE).toMatch(/never changes/);
    expect(RANKING_RULES.map((r) => r.title)).toContain("What never counts");
  });
});
