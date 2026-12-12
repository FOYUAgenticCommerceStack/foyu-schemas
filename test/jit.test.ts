import { describe, expect, it } from "vitest";
import { checkDecisionView, composeDecision, DECISION_BLOCKS, needOf, type DecisionFacts, type DecisionView } from "../src/jit.js";

const opt = (store: string, priceMinor: number, deliveryDays: number, returnsDays: number) => ({ title: `Mug from ${store}`, store, priceMinor, currency: "SGD", deliveryDays, returnsDays, attested: true });
const base: DecisionFacts = { intent: "a mug", options: [opt("Kopi Corner", 1200, 2, 14), opt("Clay Co", 1500, 4, 7)], perOrderMinor: 5000, mustAsk: false };

describe("just-in-time decision view (G8)", () => {
  it("says why only with fair comparisons: 'stores' for different stores, delivery and returns only when the pick beats one", () => {
    const why = (f: DecisionFacts) => (composeDecision(f, ["why"]).blocks.find((b) => b.kind === "why") as { lines?: string[] } | undefined)?.lines ?? [];
    expect(why(base)).toEqual(expect.arrayContaining(["Lowest price of 2 stores", "Fastest delivery", "Longest returns window"]));
    const oneStore = { ...base, options: [opt("LikeWise", 2900, 4, 14), opt("LikeWise", 6900, 4, 14), opt("LikeWise", 8900, 4, 14)] };
    expect(why(oneStore)).toContain("Lowest price of the 3 shown");
    expect(why(oneStore).join(" ")).not.toMatch(/stores|Fastest|Longest/);
  });

  it("reads the need from fixed keywords", () => {
    expect(needOf("cheapest mug")).toBe("cheapest");
    expect(needOf("need it tomorrow")).toBe("fastest");
    expect(needOf("compare these two")).toBe("compare");
    expect(needOf("easy returns please")).toBe("returns");
    expect(needOf("a mug")).toBe("general");
  });

  it("composes by rules from facts only, at most four blocks", () => {
    const v = composeDecision({ ...base, intent: "cheapest mug", deal: { store: "Kopi Corner", listMinor: 1400, agreedMinor: 1200 } });
    expect(v.composedBy).toBe("rules");
    expect(v.blocks.map((b) => b.kind)).toEqual(["pick", "deal", "compare", "limit"]);
    expect(v.blocks[1]).toMatchObject({ savedMinor: 200 });
    expect(v.blocks[3]).toMatchObject({ percent: 24 });
    expect(composeDecision({ ...base, intent: "cheapest mug" })).toEqual(composeDecision({ ...base, intent: "cheapest mug" }));
  });

  it("drops unknown, repeated and fact-less blocks from a plan, and fills every value itself", () => {
    const v = composeDecision(base, ["compare", "price: 1", "deal", "compare", "why", { kind: "pick", priceMinor: 1 }]);
    expect(v.composedBy).toBe("plan");
    expect(v.blocks.map((b) => b.kind)).toEqual(["compare", "why"]);
    expect(JSON.stringify(v)).not.toContain('"priceMinor":1,');
  });

  it("falls back to rules when a plan shows neither the pick nor a comparison", () => {
    expect(composeDecision(base, ["why", "terms"]).composedBy).toBe("rules");
  });

  it("always ends with the shopper's yes when the order needs it, and a plan cannot remove it", () => {
    const v = composeDecision({ ...base, mustAsk: true, askWhy: "New store" }, ["pick", "ask"]);
    expect(v.blocks.at(-1)).toEqual({ kind: "ask", why: "New store", store: "Kopi Corner", priceMinor: 1200, currency: "SGD", stop: true });
    expect(v.blocks.filter((b) => b.kind === "ask")).toHaveLength(1);
  });

  it("G6: no plan, however odd, yields an approval card without amount, store or Stop", () => {
    const kinds = [...DECISION_BLOCKS, "ad", "sponsored", 7, null];
    for (let i = 0; i < 400; i++) {
      // A fixed pseudo-random walk over plans, so the test is the same on every run.
      const plan = Array.from({ length: (i % 6) + 1 }, (_, j) => kinds[(i * 7 + j * 13) % kinds.length]);
      const facts = { ...base, intent: ["a mug", "cheapest mug", "compare", "tomorrow", "returns"][i % 5]!, mustAsk: i % 2 === 0 };
      const v = composeDecision(facts, plan);
      expect(checkDecisionView(v, facts.mustAsk), JSON.stringify(plan)).toEqual([]);
    }
  });

  it("G6: the checker refuses a view that drops the amount, the store or Stop, or hides the yes", () => {
    const ok = composeDecision({ ...base, mustAsk: true, askWhy: "New store" });
    const ask = ok.blocks.at(-1)!;
    const broken = (b: Record<string, unknown>): DecisionView => ({ ...ok, blocks: [...ok.blocks.slice(0, -1), { ...ask, ...b } as never] });
    expect(checkDecisionView(broken({ priceMinor: 0 }))).toContain("ask: amount missing");
    expect(checkDecisionView(broken({ store: " " }))).toContain("ask: store missing");
    expect(checkDecisionView(broken({ stop: false }))).toContain("ask: Stop missing");
    expect(checkDecisionView({ ...ok, blocks: ok.blocks.slice(0, -1) }, true)).toContain("ask: missing although the order needs a yes");
    expect(checkDecisionView({ ...ok, blocks: [ask, ...ok.blocks.slice(0, -1)] })).toContain("ask: must be the last block");
  });

  it("shows nothing without options", () => {
    expect(composeDecision({ ...base, options: [] }).blocks).toEqual([]);
  });
});
