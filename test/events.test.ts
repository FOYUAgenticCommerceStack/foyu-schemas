// Event schemas (readiness review D9, 30 Nov 2026): checked on write by @foyu/store's appendEvent.
import { describe, expect, it } from "vitest";
import { EVENT_SCHEMAS, checkEvent } from "../src/index.js";

describe("event schemas", () => {
  it("a decision needs its id, an outcome FOYU knows, reasons and a mandate", () => {
    expect(checkEvent("policy_decided", { decisionId: "pd_1", outcome: "allow", reasons: [] }, "im_1")).toEqual([]);
    expect(checkEvent("policy_decided", { decisionId: "pd_1", outcome: "maybe", reasons: [] }, "im_1")).toEqual(['outcome: "maybe" is not one of allow, ask, deny']);
    expect(checkEvent("policy_decided", { policyDecisionId: "pd_2", proposalId: "pr_1", outcome: "ask", reasons: ["x"] }, "im_1")).toEqual([]); // FOYU Magister in process
    expect(checkEvent("policy_decided", { outcome: "allow", reasons: "x" }, null)).toEqual(["mandate id missing", "reasons: expected array, got string", "one of decisionId, policyDecisionId required"]);
  });

  it("checkout's and FOYU Pay's payment events both fit; a refund amount must be a number", () => {
    expect(checkEvent("payment_instructed", { instructionId: "pi_1", decisionId: "pd_1", created: true }, "im_1")).toEqual([]);
    expect(checkEvent("payment_instructed", { instructionId: "pi_1", chargeId: null, split: {}, offSession: false }, "im_1")).toEqual([]);
    expect(checkEvent("order_refunded", { orderId: "o", amountMinor: "100", currency: "SGD" }, "im_1")).toEqual(["amountMinor: expected number, got string"]);
    expect(checkEvent("order_refunded", { orderId: "o", refundId: "re_1", amount: { amountMinor: 100, currency: "SGD" } }, "im_1")).toEqual([]); // FOYU Magister
    expect(checkEvent("order_refunded", { orderId: "o" }, "im_1")).toEqual(["one of amountMinor, amount required"]);
  });

  it("promises and cases: kinds are fixed; types without a schema yet pass", () => {
    expect(checkEvent("promise_made", { promise: "p", order: "o", store: "s", kind: "deliver_by", dueAt: "2026-12-01T00:00:00Z" })).toEqual([]);
    expect(checkEvent("promise_broken", { promise: "p", order: "o", store: "s", kind: "free_money" })).toEqual(['kind: "free_money" is not one of deliver_by, returns_window, price_held']);
    expect(checkEvent("case_opened", { case: "case_1" })).toEqual(["kind: expected string, got undefined"]);
    expect(checkEvent("something_new", { anything: 1 })).toEqual([]);
    expect(Object.keys(EVENT_SCHEMAS).length).toBeGreaterThanOrEqual(9);
  });
});

// Dimension 9 every registered event type has a published JSON Schema that agrees with checkEvent, an
// example that validates, and no field that would carry personal data.
import { readFileSync } from "node:fs";
import { Ajv2020 } from "ajv/dist/2020.js";
import { eventJsonSchema, isPersonalField, loadRegistry } from "../src/index.js";

const examples = JSON.parse(readFileSync(new URL("../examples/events.json", import.meta.url), "utf8")) as Record<string, { mandateId?: string; payload: Record<string, unknown> }>;

describe("every registered event type (dimension 9 schema test)", () => {
  const types = Object.keys(EVENT_SCHEMAS);
  const ajv = new Ajv2020({ allErrors: true, strict: true, strictTuples: false });
  ajv.addKeyword("x-foyu-mandate");
  const compiled = new Map<string, ReturnType<typeof ajv.compile>>();
  const validatorFor = (t: string) => { let v = compiled.get(t); if (!v) { v = ajv.compile(eventJsonSchema(t)!); compiled.set(t, v); } return v; };

  it("has an example, and the example validates against both checkEvent and its published JSON Schema", () => {
    expect(Object.keys(examples).filter((k) => k !== "//").sort()).toEqual([...types].sort());
    for (const t of types) {
      const ex = examples[t]!;
      expect(checkEvent(t, ex.payload, ex.mandateId), t).toEqual([]);
      const v = validatorFor(t);
      expect(v(ex.payload), `${t}: ${JSON.stringify(v.errors)}`).toBe(true);
      expect(eventJsonSchema(t)!["x-foyu-mandate"]).toBe(!!EVENT_SCHEMAS[t]!.mandate);
    }
    expect(eventJsonSchema("no_such_type")).toBeUndefined();
  });

  it("the published JSON Schema refuses what checkEvent refuses: each required field missing, each wrong type, each bad enum value", () => {
    let cases = 0;
    for (const t of types) {
      const s = EVENT_SCHEMAS[t]!, ex = examples[t]!;
      const v = validatorFor(t);
      const bad: Record<string, unknown>[] = [];
      for (const k of Object.keys(s.required)) { const p = { ...ex.payload }; delete p[k]; bad.push(p); }
      for (const [k, ft] of Object.entries({ ...s.optional, ...s.required })) bad.push({ ...ex.payload, [k]: ft === "number" ? "1" : 1 });
      for (const k of Object.keys(s.oneOf ?? {})) bad.push({ ...ex.payload, [k]: "not_a_known_value" });
      for (const g of s.anyOf ?? []) { const p = { ...ex.payload }; for (const k of g) delete p[k]; bad.push(p); }
      for (const p of bad) {
        expect(checkEvent(t, p, ex.mandateId).length, `${t} checkEvent ${JSON.stringify(p)}`).toBeGreaterThan(0);
        expect(v(p), `${t} JSON Schema ${JSON.stringify(p)}`).toBe(false);
        cases++;
      }
    }
    expect(cases).toBeGreaterThan(60);
  });

  it("is published in the registry with a version", () => {
    const reg = loadRegistry();
    for (const t of types) expect(reg.entries.find((e) => e.id === `event/${t}`)?.version, t).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("declares no field for an email, phone, name or address (guard)", () => {
    const fields = types.flatMap((t) => { const s = EVENT_SCHEMAS[t]!; return Object.keys({ ...s.required, ...s.optional, ...s.oneOf }).map((f) => `${t}.${f}`); });
    expect(fields.filter((f) => isPersonalField(f.split(".")[1]!))).toEqual([]);
    // The guard itself: what it must catch, and ordinary ids it must leave alone.
    for (const f of ["email", "emailAddress", "phone", "phone_number", "mobile", "name", "firstName", "last_name", "fullName", "customerName", "address", "shippingAddress", "street", "postcode", "contact"]) expect(isPersonalField(f), f).toBe(true);
    for (const f of ["orderId", "merchant", "store", "principal", "kind", "decisionId", "reasons", "model", "toolCalls"]) expect(isPersonalField(f), f).toBe(false);
  });
});
