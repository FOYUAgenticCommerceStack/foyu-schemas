// Schema registry and its compatibility gate. Fixture schemas prove the gate catches each break type.
import { describe, expect, it } from "vitest";
import {
  compareRegistries, compatBreaks, currentEntries, EVENT_SCHEMAS, loadRegistry, rebuildRegistry, requiredBump, shapeOfEventSchema,
  shapeOfJsonSchema, staleEntries, compareVersions, canonicalJson, type EventSchema, type Registry, type RegistryEntry,
} from "../src/index.js";

const js = (s: object) => shapeOfJsonSchema(s);
const kinds = (prev: object, next: object) => compatBreaks(js(prev), js(next)).map((b) => b.kind);

// A small object contract, the way the hand-written contracts are written.
const BASE = {
  type: "object", required: ["id", "amount"],
  properties: {
    id: { type: "string", minLength: 1, maxLength: 64 },
    amount: { type: "number", minimum: 0 },
    note: { type: ["string", "null"] },
    status: { anyOf: [{ const: "open", type: "string" }, { const: "closed", type: "string" }] },
    tags: { type: "array", items: { type: "string" } },
    money: { $ref: "money.schema.json" },
  },
};
// Fixtures are edited in place, path by path: a loosely typed copy keeps each edit one line.
interface Mut { [k: string]: Mut & Mut[] & string & number }
const edit = (f: (s: Mut) => void): object => { const s = structuredClone(BASE) as unknown as Mut; f(s); return s; };

describe("compatibility: each break type is caught", () => {
  it("removed field", () => {
    expect(kinds(BASE, edit((s) => { delete s.properties.note; }))).toEqual(["removed_field"]);
  });
  it("narrowed type: string|null to string, number to integer, array items", () => {
    expect(kinds(BASE, edit((s) => { s.properties.note.type = "string"; }))).toEqual(["narrowed_type"]);
    expect(kinds(BASE, edit((s) => { s.properties.amount.type = "integer"; }))).toEqual(["narrowed_type"]);
    expect(kinds(BASE, edit((s) => { s.properties.tags.items = { type: "integer" }; }))).toEqual(["narrowed_type"]);
  });
  it("new required field, and optional made required", () => {
    expect(kinds(BASE, edit((s) => { s.properties.extra = { type: "string" }; s.required.push("extra"); }))).toEqual(["new_required"]);
    expect(kinds(BASE, edit((s) => { s.required.push("note"); }))).toEqual(["new_required"]);
  });
  it("narrowed enum, and a free value made an enum", () => {
    expect(kinds(BASE, edit((s) => { s.properties.status.anyOf.pop(); }))).toEqual(["narrowed_enum"]);
    expect(kinds(BASE, edit((s) => { s.properties.id = { enum: ["a", "b"] }; }))).toEqual(["narrowed_enum"]);
  });
  it("tightened constraints: raised minimum, lowered maximum, new pattern", () => {
    expect(kinds(BASE, edit((s) => { s.properties.amount.minimum = 1; }))).toEqual(["tightened_constraint"]);
    expect(kinds(BASE, edit((s) => { s.properties.id.maxLength = 32; }))).toEqual(["tightened_constraint"]);
    expect(kinds(BASE, edit((s) => { s.properties.id.pattern = "^x"; }))).toEqual(["tightened_constraint"]);
  });
  it("closed object, changed ref, narrowed union", () => {
    expect(kinds(BASE, edit((s) => { s.additionalProperties = false; }))).toEqual(["closed_object"]);
    expect(kinds(BASE, edit((s) => { s.properties.money = { $ref: "other.schema.json" }; }))).toEqual(["changed_ref"]);
    const u = { oneOf: [{ type: "string" }, { type: "array", items: { type: "string" } }] };
    expect(kinds({ properties: { m: u } }, { properties: { m: { oneOf: [{ type: "string" }] } } })).toEqual(["narrowed_union"]);
  });
  it("an event schema: new required field, new one-of group, mandate now required, enum narrowed, field removed", () => {
    const ev: EventSchema = { required: { orderId: "string" }, optional: { note: "string|null" }, oneOf: { kind: ["a", "b"] } };
    const k = (n: EventSchema) => compatBreaks(shapeOfEventSchema(ev), shapeOfEventSchema(n)).map((b) => b.kind);
    expect(k({ ...ev, required: { orderId: "string", amount: "number" } })).toEqual(["new_required"]);
    expect(k({ ...ev, anyOf: [["amount", "amountMinor"]] })).toEqual(["new_required"]);
    expect(k({ ...ev, mandate: true })).toEqual(["new_required"]);
    expect(k({ ...ev, oneOf: { kind: ["a"] } })).toEqual(["narrowed_enum"]);
    expect(k({ ...ev, optional: {} })).toEqual(["removed_field"]);
    expect(k({ ...ev, optional: { note: "string" } })).toEqual(["narrowed_type"]);
  });
});

describe("compatibility: widening is not a break", () => {
  it("added optional field, widened type, widened enum, looser bounds, opened object", () => {
    expect(kinds(BASE, edit((s) => { s.properties.extra = { type: "string" }; }))).toEqual([]);
    expect(kinds(BASE, edit((s) => { s.properties.amount = { type: ["number", "string"] }; }))).toEqual([]);
    expect(kinds(BASE, edit((s) => { s.properties.status.anyOf.push({ const: "held", type: "string" }); }))).toEqual([]);
    expect(kinds(BASE, edit((s) => { s.properties.id.maxLength = 128; delete s.properties.id.minLength; }))).toEqual([]);
    expect(kinds({ ...BASE, additionalProperties: false }, BASE)).toEqual([]);
    expect(kinds(BASE, edit((s) => { s.required = ["id"]; }))).toEqual([]);
    expect(kinds({ properties: { a: { type: "integer" } } }, { properties: { a: { type: "number" } } })).toEqual([]);
    expect(kinds({ properties: { a: { type: "string" } } }, { properties: { a: {} } })).toEqual([]);
  });
  it("a description change is patch, a new optional field minor, a break major", () => {
    const e = (s: object): Pick<RegistryEntry, "hash" | "shape"> => ({ hash: canonicalJson(s), shape: js(s) });
    expect(requiredBump(e(BASE), e(BASE)).part).toBe("none");
    expect(requiredBump(e(BASE), e({ ...BASE, description: "x" })).part).toBe("patch");
    expect(requiredBump(e(BASE), e(edit((s) => { s.properties.extra = { type: "string" }; }))).part).toBe("minor");
    expect(requiredBump(e(BASE), e(edit((s) => { delete s.properties.id; }))).part).toBe("major");
    expect(requiredBump({ hash: "a" }, { hash: "b" }).part).toBe("major"); // opaque: cannot be proved compatible
  });
});

describe("the CI gate (branch registry against main's)", () => {
  const entry = (id: string, version: string, s: object): RegistryEntry => ({ id, kind: "contract", version, hash: canonicalJson(s), shape: js(s) });
  const reg = (...entries: RegistryEntry[]): Registry => ({ format: 1, entries });
  const broken = edit((s) => { delete s.properties.note; });

  it("fails a break without a major bump, and passes it with one", () => {
    const r = compareRegistries(reg(entry("contract/X", "1.2.0", BASE)), reg(entry("contract/X", "1.3.0", broken)));
    expect(r.ok).toBe(false);
    expect(r.problems[0]).toMatch(/contract\/X: backward-incompatible change without a major bump \(1\.2\.0 -> 1\.3\.0\): removed_field at note/);
    expect(compareRegistries(reg(entry("contract/X", "1.2.0", BASE)), reg(entry("contract/X", "2.0.0", broken))).ok).toBe(true);
  });
  it("fails any change without a bump, and a version going backwards", () => {
    const wider = edit((s) => { s.properties.extra = { type: "string" }; });
    expect(compareRegistries(reg(entry("contract/X", "1.0.0", BASE)), reg(entry("contract/X", "1.0.0", wider))).problems[0]).toMatch(/without a version bump \(needs at least minor/);
    expect(compareRegistries(reg(entry("contract/X", "1.0.0", BASE)), reg(entry("contract/X", "1.1.0", wider))).ok).toBe(true);
    expect(compareRegistries(reg(entry("contract/X", "2.0.0", BASE)), reg(entry("contract/X", "1.9.0", BASE))).problems[0]).toMatch(/went backwards/);
  });
  it("fails a removed entry unless it is retired; notes new ones", () => {
    const base = reg(entry("contract/X", "1.0.0", BASE));
    expect(compareRegistries(base, reg()).problems[0]).toMatch(/removed_entry/);
    expect(compareRegistries(base, { format: 1, entries: [], retired: [{ id: "contract/X", version: "1.0.0" }] }).ok).toBe(true);
    expect(compareRegistries(reg(), base).notes).toEqual(["contract/X: new at 1.0.0"]);
  });
  it("an opaque entry (contracts.ts) needs a major bump for any change", () => {
    const o = (v: string, h: string): RegistryEntry => ({ id: "source/contracts.ts", kind: "source", version: v, hash: h });
    expect(compareRegistries(reg(o("1.0.0", "a")), reg(o("1.1.0", "b"))).problems[0]).toMatch(/opaque entry changed/);
    expect(compareRegistries(reg(o("1.0.0", "a")), reg(o("2.0.0", "b"))).ok).toBe(true);
  });
  it("the writer bumps patch or minor itself and refuses a break or removal unless told", () => {
    const prev = reg(entry("contract/X", "1.0.0", BASE));
    const cur = (s: object) => [{ id: "contract/X", kind: "contract" as const, hash: canonicalJson(s), shape: js(s) }];
    expect(rebuildRegistry(prev, cur({ ...BASE, title: "X" })).entries[0]!.version).toBe("1.0.1");
    expect(rebuildRegistry(prev, cur(edit((s) => { s.properties.extra = { type: "string" }; }))).entries[0]!.version).toBe("1.1.0");
    expect(() => rebuildRegistry(prev, cur(broken))).toThrow(/contract\/X: removed_field at note/);
    expect(rebuildRegistry(prev, cur(broken), { major: ["contract/X"] }).entries[0]!.version).toBe("2.0.0");
    expect(() => rebuildRegistry(prev, [])).toThrow(/removed_entry/);
    expect(rebuildRegistry(prev, [], { retire: ["contract/X"] }).retired).toEqual([{ id: "contract/X", version: "1.0.0" }]);
    expect(rebuildRegistry(undefined, cur(BASE)).entries[0]!.version).toBe("1.0.0");
  });
  it("compares semantic versions numerically", () => {
    expect(compareVersions("1.10.0", "1.9.9")).toBe(1);
    expect(compareVersions("1.0.0", "1.0.0")).toBe(0);
    expect(() => compareVersions("1.0", "1.0.0")).toThrow(/semantic version/);
  });
});

describe("the committed registry (schemas/registry.json)", () => {
  const reg = loadRegistry();
  it("is current: every event type and contract is registered with the hash its source has now", () => {
    expect(staleEntries(reg)).toEqual([]);
  });
  it("lists every event type, JSON contract and canonical object, each with a semantic version and hash", () => {
    const ids = reg.entries.map((e) => e.id);
    for (const t of Object.keys(EVENT_SCHEMAS)) expect(ids).toContain(`event/${t}`);
    for (const c of ["contract/IntentMandate", "contract/Offer", "contract/AgentManifest", "contract/Money", "canonical/Cart"])  expect(ids).toContain(c);
    expect(new Set(ids).size).toBe(ids.length);
    for (const e of reg.entries) {
      expect(e.version).toMatch(/^\d+\.\d+\.\d+$/);
      expect(e.hash).toMatch(/^[0-9a-f]{64}$/);
    }
    expect(reg.entries.length).toBe(currentEntries().length);
  });

  it("is compatible with itself, and a staleness check names a changed entry", () => {
    expect(compareRegistries(reg, reg).ok).toBe(true);
    const tampered: Registry = { ...reg, entries: reg.entries.map((e) => (e.id === "event/policy_decided" ? { ...e, hash: "0".repeat(64) } : e)) };
    expect(staleEntries(tampered)).toEqual(["event/policy_decided: changed since the registry was written"]);
    expect(staleEntries({ format: 1, entries: [...reg.entries, { id: "event/gone", kind: "event", version: "1.0.0", hash: "x" }] })).toContain("event/gone: registered but no longer in the source");
    expect(staleEntries({ format: 1, entries: reg.entries.slice(1) })[0]).toMatch(/not registered/);
  });
});
