// The agent manifest: the one format that describes an agent to FOYU (json/agent-manifest.schema.json). The live check
// (check_agent_manifest, POST /v1/developer/check) runs this same schema, so a manifest that passes here passes there.
// This file only turns the schema's errors into lines a developer can act on; every rule is in the schema.
import { validate } from "./index.js";

/** What to write in each field, shown when the field is missing or wrong. */
const RULES: Readonly<Record<string, string>> = {
  name: "3 to 40 lowercase letters, digits or single hyphens between them",
  description: "up to 280 characters; an agent of your own (works_for) needs at least 10",
  developer: "leave it out, FOYU sets it; if given it is a did: id",
  result: "an object that says what the agent returns, for example {\"type\": \"Proposal\"}",
  inputs: "an object of input name to type, both text",
  actions: "at least one of search_offers, request_quote, propose, place_order, watch_price, read_saved_items, each once",
  requires_limits: "must be true for an agent with the place_order action, so a person's limits are checked at run time",
  skills: "any of restock, price_watch, quote_reply, case_first_reply, catalogue_check, deal_closer, weekly_report, each once",
  data: "a list of up to 20 names; card numbers, bank details, passwords and PINs are never available to agents",
  price_per_result: "{ \"value\": 0 to 50, \"currency\": \"SGD\", \"charged_on\": [results that are charged] }; currency and charged_on may be left out",
  certifications: "a list of text",
  works_for: "shopper, store or programme",
  job: "its instructions in plain words, 40 to 4000 characters",
  abilities: "1 to 12 different names from FOYU's list (GET /v1/developer/agents/own)",
  seat: "one of the open jobs in the gap cards",
  every_hours: "a whole number, 24 to 720",
  examples: "3 to 5, each with ask (10 to 240 characters) and expects (1 to 5 pieces of text the answer must hold)",
  runs_at: "a public https address without a port, a question mark or a sign-in, together with public_key",
  public_key: "the agent's Ed25519 public key as a JWK (kty OKP, crv Ed25519, x), together with runs_at; never the private part",
};
/** Fields that belong to one kind of agent only. */
const OWN = ["job", "abilities", "seat", "every_hours", "examples", "runs_at", "public_key"], ON_SKILLS = ["actions", "skills", "requires_limits", "data"];

/**
 * What is wrong with an agent manifest, one line per field, in words its developer can act on. Empty when it matches
 * the AgentManifest schema.
 */
export function agentManifestProblems(doc: unknown): string[] {
  const r = validate("AgentManifest", doc);
  if (r.ok) return [];
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) return ["a manifest is a JSON object"];
  const m = doc as Record<string, unknown>, has = (k: string) => m[k] !== undefined, own = has("works_for");
  const out: string[] = [];
  for (const k of Object.keys(m)) if (!Object.hasOwn(RULES, k)) out.push(`${k.slice(0, 40)}: unknown field; the fields are ${Object.keys(RULES).join(", ")}`);
  if (own) for (const k of ON_SKILLS) if (has(k)) out.push(`${k}: not for an agent of your own (works_for); its abilities say what it can do`);
  if (!own) for (const k of OWN) if (has(k)) out.push(`${k}: only for an agent of your own; add works_for (shopper, store or programme)`);
  const said = new Set(out.map((x) => x.slice(0, x.indexOf(":"))));
  // The field each remaining error is about: the first part of its path, or the one a rule says is missing.
  const wrong = new Set(r.errors.flatMap((e) => /^\/([^/ ]+)/.exec(e)?.[1] ?? /required property '([^']+)'/.exec(e)?.[1] ?? /when property (\w+) is present/.exec(e)?.[1] ?? []));
  if (own && wrong.delete("seat") && !has("seat")) wrong.add("examples"); // "seat or examples": examples is the usual one
  for (const [k, rule] of Object.entries(RULES)) if (wrong.has(k) && !said.has(k)) out.push(`${k}: ${rule}`);
  return out.length ? out : r.errors;
}
