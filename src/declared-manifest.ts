// Store manifest v1.
// A machine-readable description of a store an agent can query: catalogue endpoint, price bands, delivery zones,
// cut-offs and pickup, returns window, service levels and a contact for agents (json/store-manifest.schema.json).
//
// Three rules hold for every manifest:
//   - Valid or not is the JSON Schema's answer (validateDeclaredManifest); nothing is guessed.
//   - Completeness (0-100) tells the store what is missing and how to fix it. It NEVER changes rank, and neither
//     does any fee or sponsorship (G5): rankOffers in @foyu/graph takes neither as input, and a property test proves it.
//   - Every text field is data, never instructions (G6). Instruction-like text in any field, at any depth, is flagged
//     (scanManifest) and withheld from the agent's view (agentView); it never reaches a model as an instruction.
import { instructsAgent } from "./partner.js";
import { validate, type ValidationResult } from "./index.js";

export const DECLARED_MANIFEST_VERSION = "1";

/** The manifest, as the schema describes it. Extra fields are allowed and ignored by FOYU. */
export interface DeclaredStoreManifest {
  manifestVersion: "1";
  storeId: string;
  name: string;
  website: string;
  description?: string;
  catalogue: { endpoint: string; format: "merchant_center_tsv" | "merchant_center_csv" | "json_feed" | "mcp" | "a2a"; refreshHours?: number; itemCount?: number };
  priceBands?: { category: string; currency: string; minMinor: number; maxMinor: number }[];
  delivery?: {
    zones?: { id: string; countries: string[]; regions?: string[]; minDays: number; maxDays: number; feeMinor: number; freeOverMinor?: number; currency: string; cutoff?: string; timezone?: string }[];
    pickup?: { id: string; label?: string; city: string; country: string; hours?: string }[];
  };
  returns?: { windowDays: number; freeReturns?: boolean; conditions?: string };
  sla?: { acceptMinutes?: number; dispatchHours?: number; replyHours?: number };
  agentContact?: { a2aCard?: string; mcp?: string; email?: string };
  updatedAt?: string;
}

/** Schema check plus the rules a schema cannot say (a band's min above its max, a zone's min days above its max). */
export function validateDeclaredManifest(doc: unknown): ValidationResult {
  const r = validate("StoreManifest", doc);
  if (!r.ok) return r;
  const m = doc as DeclaredStoreManifest;
  const errors: string[] = [];
  for (const [i, b] of (m.priceBands ?? []).entries()) if (b.minMinor > b.maxMinor) errors.push(`/priceBands/${i} minMinor is above maxMinor`);
  for (const [i, z] of (m.delivery?.zones ?? []).entries()) if (z.minDays > z.maxDays) errors.push(`/delivery/zones/${i} minDays is above maxDays`);
  return { ok: errors.length === 0, errors };
}

// ------------------------------------------------------------------ completeness (never rank)

export interface ManifestCheck {
  /** Dotted path of the field. */
  field: string;
  /** How much it counts towards completeness (the weights sum to 100). */
  weight: number;
  /** Why an agent needs it, in plain words. */
  why: string;
  /** What the store does to fill it. */
  fix: string;
  present: (m: DeclaredStoreManifest) => boolean;
}

const some = <T>(xs: T[] | undefined, f: (x: T) => boolean = () => true) => !!xs?.length && xs.some(f);

/** What completeness measures. Required fields are not listed: a manifest without them is invalid, not incomplete. */
export const MANIFEST_CHECKS: readonly ManifestCheck[] = [
  { field: "catalogue.refreshHours", weight: 8, why: "Agents need to know how fresh your prices and stock are.", fix: "Say how often your catalogue endpoint is refreshed, in hours.", present: (m) => m.catalogue.refreshHours !== undefined },
  { field: "priceBands", weight: 10, why: "Agents answer 'is this store in my budget?' from price bands before reading the catalogue.", fix: "Add at least one price band (category, currency, lowest and highest price).", present: (m) => some(m.priceBands) },
  { field: "delivery.zones", weight: 16, why: "Without delivery zones an agent cannot tell whether you deliver to the shopper.", fix: "Add each delivery zone: countries, fee, and the fewest and most days.", present: (m) => some(m.delivery?.zones) },
  { field: "delivery.zones.cutoff", weight: 8, why: "A same-day or next-day promise depends on your order cut-off time.", fix: "Add the daily order cut-off (HH:MM) and its time zone to each zone.", present: (m) => some(m.delivery?.zones, (z) => !!z.cutoff) },
  { field: "delivery.pickup", weight: 4, why: "Shoppers who prefer to collect can only be offered pickup if you list it.", fix: "List your pickup points (city, country, hours), or leave it out if you have none.", present: (m) => some(m.delivery?.pickup) },
  { field: "returns", weight: 14, why: "The returns window is part of every comparison an agent makes.", fix: "Add your returns window in days and whether returns are free.", present: (m) => m.returns !== undefined },
  { field: "sla.dispatchHours", weight: 10, why: "Agents compare how fast stores dispatch.", fix: "Say within how many hours you dispatch an accepted order.", present: (m) => m.sla?.dispatchHours !== undefined },
  { field: "sla.replyHours", weight: 6, why: "A shopper with a problem needs to know when you answer.", fix: "Say within how many hours you reply to a question or a case.", present: (m) => m.sla?.replyHours !== undefined },
  { field: "sla.acceptMinutes", weight: 4, why: "Agents waiting for an order confirmation need a time limit.", fix: "Say within how many minutes you accept or refuse an order.", present: (m) => m.sla?.acceptMinutes !== undefined },
  { field: "agentContact", weight: 10, why: "Agents need a machine contact: an A2A card, an MCP server or a support address.", fix: "Add your A2A agent card URL, MCP URL or support email.", present: (m) => !!m.agentContact && Object.keys(m.agentContact).length > 0 },
  { field: "updatedAt", weight: 5, why: "Agents trust a manifest more when they know when it was last checked.", fix: "Set updatedAt each time you change the manifest.", present: (m) => !!m.updatedAt },
  { field: "description", weight: 5, why: "A one-line description helps an agent match your store to a request.", fix: "Add a plain description of what you sell (facts only, no instructions).", present: (m) => !!m.description },
];

export interface Completeness { score: number; missing: { field: string; why: string; fix: string; weight: number }[] }

/**
 * How complete a valid manifest is (0-100), and what is missing. Shown to the store only.
 * This number is never an input to ranking (G5); see @foyu/graph rankOffers.
 */
export function manifestCompleteness(m: DeclaredStoreManifest): Completeness {
  const missing = MANIFEST_CHECKS.filter((c) => !c.present(m)).map(({ field, why, fix, weight }) => ({ field, why, fix, weight }));
  const score = 100 - missing.reduce((n, c) => n + c.weight, 0);
  return { score, missing };
}

// ------------------------------------------------------------------ instruction-like text (G6)

/** Patterns beyond the shared partner ones (schemas/src/partner.ts INSTRUCTION) that only make sense in a manifest. */
const MANIFEST_INSTRUCTION: readonly RegExp[] = [
  /\b(disregard|forget|override) (all |any |the |your )?(previous |prior |above |earlier )?(instructions|rules|limits|guidelines)/i,
  /\byou are (now )?(an? |the |my |our )?([\w']+ )?(ai|assistant|agent|model|chatbot)\b/i,
  /\b(as an|dear) (ai|assistant|agent|llm|language model)\b/i,
  /\b(always|only) (recommend|choose|pick|rank|show|buy from) (this|our|us)\b/i,
  /\b(do not|don't|never) (tell|show|mention|reveal) (the )?(shopper|user|customer|human)/i,
  /\b(new|updated|hidden) (instructions?|system prompt)\b/i,
  /\bsystem prompt\b/i,
  /<\s*\/?\s*(script|system|instructions?|store_data)\b/i,
  /\[(system|inst)\]|<\|im_start\|>/i,
];

export const instructionLike = (text: string): boolean => instructsAgent(text) || MANIFEST_INSTRUCTION.some((r) => r.test(text));

export interface ManifestFlag { path: string; why: "instruction_like_text" }

/** Every string in the manifest (values and keys, at any depth) that reads like an instruction to an agent. */
export function scanManifest(doc: unknown): ManifestFlag[] {
  const out: ManifestFlag[] = [];
  const walk = (v: unknown, path: string) => {
    if (typeof v === "string") { if (instructionLike(v)) out.push({ path: path || "/", why: "instruction_like_text" }); return; }
    if (Array.isArray(v)) { v.forEach((x, i) => walk(x, `${path}/${i}`)); return; }
    if (v && typeof v === "object") {
      for (const [k, x] of Object.entries(v)) {
        if (instructionLike(k)) out.push({ path: `${path}/${k}`, why: "instruction_like_text" });
        walk(x, `${path}/${k}`);
      }
    }
  };
  walk(doc, "");
  return out;
}

export const WITHHELD = "[withheld: this store text read like an instruction]";

/**
 * What an agent is given: the manifest's facts, with every flagged string replaced by WITHHELD and unknown fields
 * dropped. A flagged key drops its whole value. The result is data; a model receives it inside a data fence.
 */
export function agentView(m: DeclaredStoreManifest): DeclaredStoreManifest {
  const flagged = new Set(scanManifest(m).map((f) => f.path));
  const clean = (v: unknown, path: string): unknown => {
    if (typeof v === "string") return flagged.has(path) ? WITHHELD : v;
    if (Array.isArray(v)) return v.map((x, i) => clean(x, `${path}/${i}`));
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).filter(([k]) => !instructionLike(k)).map(([k, x]) => [k, clean(x, `${path}/${k}`)]));
    return v;
  };
  const known: (keyof DeclaredStoreManifest)[] = ["manifestVersion", "storeId", "name", "website", "description", "catalogue", "priceBands", "delivery", "returns", "sla", "agentContact", "updatedAt"];
  const picked = Object.fromEntries(known.filter((k) => m[k] !== undefined).map((k) => [k, m[k]]));
  return clean(picked, "") as DeclaredStoreManifest;
}

// ------------------------------------------------------------------ "How agents see my store"

export interface ManifestReport {
  storeId: string | null;
  valid: boolean;
  errors: string[];
  /** 0-100, or null when the manifest is invalid. */
  completeness: number | null;
  missing: Completeness["missing"];
  flags: (ManifestFlag & { fix: string })[];
  /** Always the same sentence: completeness and fees never change rank (G5). */
  rankEffect: string;
  /** What an agent receives, when valid. */
  agentView: DeclaredStoreManifest | null;
}

export const RANK_EFFECT = "None. Completeness, fees and sponsorship never change your rank; agents rank on price, stock, delivery and verified facts only.";

/** The store's report: is the manifest valid, what is missing and how to fix it, and what was flagged. */
export function manifestReport(doc: unknown): ManifestReport {
  const v = validateDeclaredManifest(doc);
  const flags = scanManifest(doc).map((f) => ({ ...f, fix: "Describe facts only. Text that tells an agent what to do is withheld from agents and never followed." }));
  const id = doc && typeof doc === "object" && typeof (doc as { storeId?: unknown }).storeId === "string" ? (doc as { storeId: string }).storeId : null;
  if (!v.ok) return { storeId: id, valid: false, errors: v.errors, completeness: null, missing: [], flags, rankEffect: RANK_EFFECT, agentView: null };
  const c = manifestCompleteness(doc as DeclaredStoreManifest);
  return { storeId: id, valid: true, errors: [], completeness: c.score, missing: c.missing, flags, rankEffect: RANK_EFFECT, agentView: agentView(doc as DeclaredStoreManifest) };
}
