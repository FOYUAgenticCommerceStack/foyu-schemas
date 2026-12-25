// One format for an agent: the schema is the rule book, agentManifestProblems says the same in plain words.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { agentManifestProblems, validate } from "../src/index.js";

const example = (f: string) => JSON.parse(readFileSync(new URL(`../examples/${f}`, import.meta.url), "utf8")) as Record<string, unknown>;
const onSkills = example("agent-manifest.json"), own = example("agent-manifest-own.json");
const small = { name: "price-watcher", actions: ["watch_price"], result: { type: "alert" } };
const KEY = { kty: "OKP", crv: "Ed25519", x: "A".repeat(43) };

describe("agent manifest", () => {
  it("accepts both kinds of agent, and the smallest one", () => {
    for (const m of [onSkills, own, small, { ...own, examples: undefined, seat: "scout" }, { ...own, runs_at: "https://agent.example/turn", public_key: KEY }, { ...small, data: ["shipping_area", "order_history"] }]) {
      expect(agentManifestProblems(m), JSON.stringify(m)).toEqual([]);
    }
  });

  const wrong: [string, unknown, string][] = [
    ["no name", { ...small, name: undefined }, "name"], ["a capital in the name", { ...small, name: "Price-Watcher" }, "name"], ["a name that ends in a hyphen", { ...small, name: "price-" }, "name"],
    ["no result", { ...small, result: undefined }, "result"], ["an empty result", { ...small, result: {} }, "result"], ["a result as a list", { ...small, result: ["alert"] }, "result"],
    ["no actions", { ...small, actions: undefined }, "actions"], ["an unknown action", { ...small, actions: ["buy"] }, "actions"], ["actions as text", { ...small, actions: "propose" }, "actions"],
    ["orders without limits", { ...small, actions: ["place_order"] }, "requires_limits"], ["orders that say no limits", { ...small, actions: ["place_order"], requires_limits: false }, "requires_limits"],
    ["an unknown skill", { ...small, skills: ["restocking"] }, "skills"], ["card data", { ...small, data: ["Card number"] }, "data"], ["a PIN", { ...small, data: ["pin"] }, "data"], ["a PIN in words", { ...small, data: ["the PIN code"] }, "data"],
    ["a fee over 50", { ...small, price_per_result: { value: 51 } }, "price_per_result"], ["a fee as a number", { ...small, price_per_result: 2 }, "price_per_result"], ["a fee in another currency", { ...small, price_per_result: { value: 1, currency: "USD" } }, "price_per_result"],
    ["a misspelled field", { ...small, price_per_results: { value: 1 } }, "price_per_results"], ["an own-agent field without works_for", { ...small, job: "Do it" }, "job"],
    ["a side that does not exist", { ...own, works_for: "foyu" }, "works_for"], ["no job", { ...own, job: undefined }, "job"], ["a job of spaces", { ...own, job: " ".repeat(60) }, "job"], ["a short description", { ...own, description: "Helps" }, "description"],
    ["abilities as text", { ...own, abilities: "all" }, "abilities"], ["the same ability twice", { ...own, abilities: ["unmet_needs", "unmet_needs"] }, "abilities"], ["no examples and no seat", { ...own, examples: undefined }, "examples"], ["two examples", { ...own, examples: (own.examples as unknown[]).slice(1) }, "examples"],
    ["runs every hour", { ...own, every_hours: 1 }, "every_hours"], ["an address without a key", { ...own, runs_at: "https://agent.example" }, "runs_at"], ["a key without an address", { ...own, public_key: KEY }, "public_key"],
    ["a private key", { ...own, runs_at: "https://agent.example", public_key: { ...KEY, d: "secret" } }, "public_key"], ["http", { ...own, runs_at: "http://agent.example", public_key: KEY }, "runs_at"], ["skills on an own agent", { ...own, skills: ["restock"] }, "skills"],
  ];
  it.each(wrong)("refuses %s, and names the field", (_, m, field) => {
    expect(validate("AgentManifest", m).ok).toBe(false);
    const p = agentManifestProblems(m);
    expect(p.map((x) => x.split(":")[0]), p.join(" | ")).toContain(field);
    expect(p.length, p.join(" | ")).toBeLessThanOrEqual(2);
  });

  it("refuses what is not an object", () => {
    for (const m of [null, undefined, [], "x", 1]) expect(agentManifestProblems(m)).toEqual(["a manifest is a JSON object"]);
  });
});
