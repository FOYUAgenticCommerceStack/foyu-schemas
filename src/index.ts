import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Ajv2020, type ErrorObject, type ValidateFunction } from "ajv/dist/2020.js";
import addFormatsImport from "ajv-formats";

// ajv-formats ships CommonJS; under NodeNext the default export may be nested.
const addFormats = ((addFormatsImport as unknown as { default?: unknown }).default ??
  addFormatsImport) as unknown as (ajv: Ajv2020) => Ajv2020;

const here = dirname(fileURLToPath(import.meta.url));
const jsonDir = join(here, "..", "json");

function load(file: string): object {
  return JSON.parse(readFileSync(join(jsonDir, file), "utf8")) as object;
}

const ajv = new Ajv2020({ allErrors: true, strict: true });
addFormats(ajv);
ajv.addSchema(load("money.schema.json"), "money.schema.json");

export type SchemaName = "IntentMandate" | "Offer" | "AgentManifest" | "ProductGraph" | "StoreManifest" | "ShopperVault";

const files: Record<SchemaName, string> = {
  IntentMandate: "intent-mandate.schema.json",
  Offer: "offer.schema.json",
  AgentManifest: "agent-manifest.schema.json",
  // The product graph, store manifest v1 and the shopper data vault export.
  ProductGraph: "product-graph.schema.json",
  StoreManifest: "store-manifest.schema.json",
  ShopperVault: "shopper-vault.schema.json",
};

const validators = new Map<SchemaName, ValidateFunction>();

function validatorFor(name: SchemaName): ValidateFunction {
  let v = validators.get(name);
  if (!v) {
    v = ajv.compile(load(files[name]));
    validators.set(name, v);
  }
  return v;
}

/** The JSON Schema of a contract, as published: a fresh copy each time. */
export const schemaOf = (name: SchemaName) => load(files[name]) as Record<string, unknown>;

export interface ValidationResult {
  ok: boolean;
  /** Plain-language error lines, empty when ok is true. */
  errors: string[];
}

function describe(errors: ErrorObject[] | null | undefined): string[] {
  return (errors ?? []).map((e) => `${e.instancePath || "(root)"} ${e.message ?? "is invalid"}`);
}

/** Validate a document against one of the FOYU data contracts. */
export function validate(name: SchemaName, doc: unknown): ValidationResult {
  if (!Object.hasOwn(files, name)) return { ok: false, errors: [`unknown contract ${name}; validate knows ${Object.keys(files).join(", ")}${CANONICAL_NAMES.includes(name) ? `. ${name} is a canonical object: use validateCanonical` : ""}`] };
  const v = validatorFor(name);
  const ok = v(doc) as boolean;
  return { ok, errors: ok ? [] : describe(v.errors) };
}

// ---------- Canonical commerce model (canonical/1.0, from FOYU Bridge) ----------

const canonicalDir = join(jsonDir, "canonical", "1.0");
const CANONICAL_BASE = "https://schemas.foyu.ai/canonical/1.0/";
// Generated files: a separate validator so the hand-written contracts above keep strict mode.
const canonicalAjv = new Ajv2020({ allErrors: true, strict: false });
addFormats(canonicalAjv);
const canonicalIndex = JSON.parse(readFileSync(join(canonicalDir, "index.json"), "utf8")) as { version: string; schemas: string[] };
for (const f of canonicalIndex.schemas) canonicalAjv.addSchema(JSON.parse(readFileSync(join(canonicalDir, f), "utf8")) as object);

export const CANONICAL_VERSION = canonicalIndex.version;
export const CANONICAL_NAMES: readonly string[] = canonicalIndex.schemas.map((f) => f.replace(/\.schema\.json$/, ""));

/** Validate a document against a canonical object, e.g. validateCanonical("Cart", cart). */
export function validateCanonical(name: string, doc: unknown): ValidationResult {
  const v = canonicalAjv.getSchema(`${CANONICAL_BASE}${name}.schema.json`);
  if (!v) return { ok: false, errors: [`unknown canonical object ${name}`] };
  const ok = v(doc) as boolean;
  return { ok, errors: ok ? [] : describe(v.errors) };
}

export type * as Canonical from "./canonical.js";
export * from "./profiles.js";
export * from "./storefront.js";
export * from "./onboarding.js";
export * from "./jit.js";
export * from "./facts.js";
export * from "./manifest.js";
export * from "./delivery.js";
export * from "./partner.js";
export * from "./listing.js";
export * from "./categories.js";
export * from "./events.js";
export * from "./registry.js";
export * from "./declared-manifest.js";
export * from "./agent-manifest.js";
export type { StorePassport } from "./passport.js";
