import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validate, type SchemaName } from "../src/index.js";

const example = (file: string): Record<string, any> =>
  JSON.parse(readFileSync(join(__dirname, "..", "examples", file), "utf8"));

const cases: Array<[SchemaName, string]> = [
  ["IntentMandate", "intent-mandate.json"],
  ["Offer", "offer.json"],
  ["AgentManifest", "agent-manifest.json"],
];

describe("contract examples", () => {
  it.each(cases)("%s example is valid", (name, file) => {
    const r = validate(name, example(file));
    expect(r.errors).toEqual([]);
    expect(r.ok).toBe(true);
  });
});

describe("IntentMandate", () => {
  it("rejects a mandate without a proof (G3: limits must be signed)", () => {
    const doc = example("intent-mandate.json");
    delete doc.proof;
    expect(validate("IntentMandate", doc).ok).toBe(false);
  });

  it("rejects a lowercase currency", () => {
    const doc = example("intent-mandate.json");
    doc.scope.max_amount.currency = "sgd";
    expect(validate("IntentMandate", doc).ok).toBe(false);
  });

  it("rejects a negative limit", () => {
    const doc = example("intent-mandate.json");
    doc.scope.max_amount.value = -1;
    expect(validate("IntentMandate", doc).ok).toBe(false);
  });

  it("rejects a mandate id without the im_ prefix", () => {
    const doc = example("intent-mandate.json");
    doc.id = "7Q2example";
    expect(validate("IntentMandate", doc).ok).toBe(false);
  });

  it("accepts an explicit merchant allow-list", () => {
    const doc = example("intent-mandate.json");
    doc.scope.merchants = ["did:web:store.example"];
    expect(validate("IntentMandate", doc).ok).toBe(true);
  });
});

describe("Offer", () => {
  it("rejects an unsigned offer", () => {
    const doc = example("offer.json");
    delete doc.signature;
    expect(validate("Offer", doc).ok).toBe(false);
  });

  it("rejects negative stock", () => {
    const doc = example("offer.json");
    doc.stock = -3;
    expect(validate("Offer", doc).ok).toBe(false);
  });

  it("rejects a malformed delivery date", () => {
    const doc = example("offer.json");
    doc.delivery.earliest = "10 June";
    expect(validate("Offer", doc).ok).toBe(false);
  });

  it("returns plain-language errors", () => {
    const doc = example("offer.json");
    delete doc.price;
    const r = validate("Offer", doc);
    expect(r.errors.join(" ")).toContain("price");
  });
});

describe("AgentManifest", () => {
  it("rejects an uppercase agent name", () => {
    const doc = example("agent-manifest.json");
    doc.name = "Authenticity-Check";
    expect(validate("AgentManifest", doc).ok).toBe(false);
  });

  it("rejects a price with no charged_on outcomes", () => {
    const doc = example("agent-manifest.json");
    doc.price_per_result.charged_on = [];
    expect(validate("AgentManifest", doc).ok).toBe(false);
  });
});

describe("IntentMandate family block (allowance and care agents)", () => {
  it("accepts a child's allowance mandate inside the payer's mandate", () => {
    const r = validate("IntentMandate", example("intent-mandate-family.json"));
    expect(r.errors).toEqual([]);
  });
  it("accepts a care mandate with a restock list", () => {
    const doc = example("intent-mandate-family.json");
    doc.family = { kind: "care", member: { name: "Mom", relation: "mom", age_group: "senior" }, payer_mandate: "im_7Q2example",
      budgets: [{ category: "health", max_amount: { value: 120, currency: "SGD" }, period: "month" }], restock: [{ sku: "VIT-D3-60", every_days: 30 }] };
    expect(validate("IntentMandate", doc).ok).toBe(true);
  });
  it("rejects a family mandate without the payer's mandate (it must sit inside one)", () => {
    const doc = example("intent-mandate-family.json");
    delete doc.family.payer_mandate;
    expect(validate("IntentMandate", doc).ok).toBe(false);
  });
  it("rejects extra personal data about the member (data minimisation)", () => {
    const doc = example("intent-mandate-family.json");
    doc.family.member.date_of_birth = "2012-05-01";
    expect(validate("IntentMandate", doc).ok).toBe(false);
  });
  it("rejects a negative budget and an unknown kind", () => {
    const a = example("intent-mandate-family.json");
    a.family.budgets[0].max_amount.value = -5;
    expect(validate("IntentMandate", a).ok).toBe(false);
    const b = example("intent-mandate-family.json");
    b.family.kind = "employee";
    expect(validate("IntentMandate", b).ok).toBe(false);
  });
});

describe("validate with a name it does not know", () => {
  it("answers in words, and points a canonical object to validateCanonical", () => {
    expect(validate("Cart" as never, {})).toMatchObject({ ok: false, errors: [expect.stringContaining("validateCanonical")] });
    expect(validate("Nope" as never, {}).errors[0]).toContain("IntentMandate");
  });
});
