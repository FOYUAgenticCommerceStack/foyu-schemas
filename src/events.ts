// Event schemas (readiness review D9, 30 Nov 2026; dimension 9, data and telemetry).
// The append-only event log is FOYU's record of what happened. Each event type below has a schema, and
// @foyu/store's appendEvent checks it on write: a payload that does not match is refused, so a decision, a
// payment, a promise or a case can never be written half-described. Types not listed here are still written
// (the log holds about 120 types); they are added a few at a time, money and orders first.

export type FieldType = "string" | "number" | "boolean" | "array" | "object" | "string|null";
export interface EventSchema {
  /** Fields every payload must carry, with their type. */
  required: Record<string, FieldType>;
  /** Fields a payload may carry; when present they must have this type. */
  optional?: Record<string, FieldType>;
  /** Each group: at least one of these fields must be present (producers name the same thing differently). */
  anyOf?: readonly (readonly string[])[];
  /** Allowed values for a string field. */
  oneOf?: Record<string, readonly string[]>;
  /** The event must carry a mandate id (rule 4: every action names its mandate). */
  mandate?: boolean;
}

const PROMISE_KINDS = ["deliver_by", "returns_window", "price_held"] as const;
const promiseOutcome: EventSchema = {
  required: { promise: "string", order: "string", store: "string", kind: "string" },
  optional: { deliveredAt: "string", overdue: "boolean", nothingRecordedBy: "string", quoteHash: "string" },
  oneOf: { kind: PROMISE_KINDS },
};

export const EVENT_SCHEMAS: Readonly<Record<string, EventSchema>> = {
  // FOYU's checkout and hosted path write decisionId; FOYU Magister in process writes policyDecisionId.
  policy_decided: {
    required: { outcome: "string", reasons: "array" },
    optional: { decisionId: "string", policyDecisionId: "string", proposalId: "string", principal: "string", via: "string" },
    anyOf: [["decisionId", "policyDecisionId"]],
    oneOf: { outcome: ["allow", "ask", "deny"] }, mandate: true,
  },
  auto_buy_held: { required: { decisionId: "string", merchant: "string", reason: "string" }, mandate: true },
  // Written by checkout (with the decision id) and by FOYU Pay itself (with the charge id); both name the instruction.
  payment_instructed: { required: { instructionId: "string" }, optional: { decisionId: "string", created: "boolean", chargeId: "string|null" }, mandate: true },
  order_refunded: {
    // FOYU checkout writes amountMinor and currency; FOYU Magister writes amount as { amountMinor, currency }.
    required: { orderId: "string" },
    optional: { amountMinor: "number", currency: "string", amount: "object", magisterOrderId: "string|null", refundId: "string|null", by: "string", policyDecisionId: "string|null", caseId: "string" },
    anyOf: [["amountMinor", "amount"]], mandate: true,
  },
  // A return the store accepted: FOYU Magister's return decision and what FOYU Pay refunded.
  order_returned: {
    required: { orderId: "string", refundMinor: "number", policyDecisionId: "string" },
    optional: { magisterOrderId: "string|null", restockingFeeMinor: "number", currency: "string", lines: "array", by: "string" }, mandate: true,
  },
  dispute_opened: {
    required: { orderId: "string", disputeId: "string" },
    optional: { magisterOrderId: "string|null", reason: "string|null", evidenceDueBy: "string|null" }, mandate: true,
  },
  promise_made: {
    required: { promise: "string", order: "string", store: "string", kind: "string", dueAt: "string" },
    optional: { quoteHash: "string" }, oneOf: { kind: PROMISE_KINDS },
  },
  promise_kept: promiseOutcome,
  promise_broken: promiseOutcome,
  case_opened: { required: { case: "string", kind: "string" }, optional: { orderId: "string" } },
  // One shopper chat turn (surfaces/web/src/chat.ts). Never the message text: who (pseudonymous principal), which
  // model, which prompt version and hash, which tool surface (hash), tokens and latency.
  chat_turn: {
    required: { model: "string", fallback: "boolean", refused: "boolean", toolCalls: "array", inputTokens: "number", outputTokens: "number" },
    optional: {
      principal: "string", searches: "number", turns: "number", costUsd: "number", latencyMs: "number", backupFor: "string", modelError: "string",
      promptId: "string", promptVersion: "string", promptHash: "string", toolsHash: "string", cacheReadTokens: "number", cacheWriteTokens: "number",
    },
    mandate: true,
  },
  // Shopper data vault (@foyu/vault): counts and hashes only, never the exported data. The
  // principal is the pseudonymous shopper id; these rows outlive an erasure, as the log is append-only.
  vault_exported: { required: { principal: "string", purpose: "string", sha256: "string", sections: "array" }, optional: { counts: "object" } },
  vault_erased: { required: { principal: "string", purpose: "string", deleted: "object", kept: "object", receiptSha256: "string" } },
  vault_imported: { required: { principal: "string", sha256: "string", counts: "object" } },
  // A read of shopper data the purpose gate refused (FOYU Context): who asked, for what, and why not.
  data_access_refused: {
    required: { principal: "string", purpose: "string", reader: "string", reason: "string" },
    oneOf: { reason: ["no_consent", "unknown_purpose", "wrong_purpose"] },
  },
  // Store manifest v1 checked (@foyu/schemas manifestReport): validity, completeness and how many fields were flagged.
  manifest_checked: { required: { storeId: "string", valid: "boolean", flags: "number" }, optional: { completeness: "number", missing: "array" } },
  // Product graph built (@foyu/graph): sizes and freshness only.
  product_graph_built: { required: { listings: "number", products: "number", variants: "number", offers: "number", stale: "number" }, optional: { rejected: "number" } },
};

const typeOf = (v: unknown): FieldType | "null" | "undefined" =>
  v === null ? "null" : v === undefined ? "undefined" : Array.isArray(v) ? "array" : (typeof v as FieldType);
const fits = (v: unknown, t: FieldType) => (t === "string|null" ? v === null || typeof v === "string" : typeOf(v) === t);

/** What is wrong with an event, by its type's schema. Empty when it fits or the type has no schema yet. */
export function checkEvent(type: string, payload: unknown, mandateId?: string | null): string[] {
  const s = EVENT_SCHEMAS[type];
  if (!s) return [];
  const p = (payload && typeof payload === "object" && !Array.isArray(payload) ? payload : {}) as Record<string, unknown>;
  const out: string[] = [];
  if (s.mandate && !mandateId) out.push("mandate id missing");
  for (const [k, t] of Object.entries(s.required)) if (!fits(p[k], t)) out.push(`${k}: expected ${t}, got ${typeOf(p[k])}`);
  for (const [k, t] of Object.entries(s.optional ?? {})) if (k in p && p[k] !== undefined && !fits(p[k], t)) out.push(`${k}: expected ${t}, got ${typeOf(p[k])}`);
  for (const g of s.anyOf ?? []) if (!g.some((k) => p[k] !== undefined && p[k] !== null)) out.push(`one of ${g.join(", ")} required`);
  for (const [k, vals] of Object.entries(s.oneOf ?? {})) if (typeof p[k] === "string" && !vals.includes(p[k] as string)) out.push(`${k}: "${String(p[k]).slice(0, 40)}" is not one of ${vals.join(", ")}`);
  return out;
}

/**
 * Would a payload field with this name carry personal data (email, phone, a person's name, an address)? No event
 * schema may declare one (dimension 9: minimum data; never email, phone or names in event properties).
 */
export function isPersonalField(name: string): boolean {
  const k = name.replace(/[^a-z0-9]/gi, "").toLowerCase();
  return /e?mail|phone|mobile|telephone|address|street|postcode|zipcode/.test(k)
    || /^(?:first|last|full|given|family|middle|display|user|customer|shopper|member|contact|recipient|sender|legal|real)?name$/.test(k)
    || /^(?:surname|contact|dob|dateofbirth|birthday|nric|passport)$/.test(k);
}

/**
 * The published JSON Schema (2020-12) of an event type's payload: the same rules as checkEvent, in a form any
 * validator can run. The mandate id is a column of the log, not a payload field, so it is stated in
 * `x-foyu-mandate` rather than validated here.
 */
export function eventJsonSchema(type: string): Record<string, unknown> | undefined {
  const s = EVENT_SCHEMAS[type];
  if (!s) return undefined;
  const field = (t: FieldType) => (t === "string|null" ? { type: ["string", "null"] } : { type: t });
  const properties: Record<string, unknown> = {};
  for (const [k, t] of Object.entries({ ...s.optional, ...s.required })) properties[k] = field(t);
  for (const [k, vals] of Object.entries(s.oneOf ?? {})) properties[k] = { ...(properties[k] as object), enum: [...vals] };
  const groups = (s.anyOf ?? []).map((g) => ({ anyOf: g.map((k) => ({ required: [k], properties: { [k]: { not: { type: "null" } } } })) }));
  return {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    $id: `https://schemas.foyu.ai/events/${type}.schema.json`,
    title: type, type: "object", required: Object.keys(s.required), properties,
    ...(groups.length ? { allOf: groups } : {}),
    "x-foyu-mandate": !!s.mandate,
  };
}
