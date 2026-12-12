// Schema registry with compatibility gates.
//
// Every event type and API contract in @foyu/schemas has an id, a semantic version and a content hash, listed in
// schemas/registry.json. Each entry also carries a normalised "shape" of its schema, so a branch's registry can be
// compared with main's without building main.
//
// What counts as backward-incompatible (a "break"), for a version on main versus the same id on a branch:
//   removed_field        a property the old schema declared is gone (consumers lose it)
//   narrowed_type        a value type the old schema accepted is no longer accepted (string|null -> string, number -> integer)
//   new_required         a field (or one-of group, or the mandate id) is now required that was not before
//   narrowed_enum        an allowed value was removed, or a free value became an enum
//   tightened_constraint pattern, format, multipleOf added or changed; a minimum raised; a maximum lowered
//   closed_object        additionalProperties went from allowed to false
//   changed_ref          a field now points at a different schema
//   narrowed_union       an alternative of anyOf / oneOf is no longer accepted
//   removed_entry        a registered id is gone (and was not retired on purpose)
// Rule of thumb: every document the old version accepted must still be accepted, and no declared field may vanish.
// A break is allowed only with a major version bump. Any other content change needs at least a minor (structural)
// or patch (annotations only) bump. An opaque entry (contracts.ts: TypeScript, no machine-readable shape) cannot
// be proved compatible, so any change to it needs a major bump.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { EVENT_SCHEMAS, type EventSchema, type FieldType } from "./events.js";

// ------------------------------------------------------------------ shapes

export interface Shape {
  /** Accepts anything (no type, or `true`). */
  any?: true;
  type?: string[];
  enum?: unknown[];
  ref?: string;
  union?: Shape[];
  properties?: Record<string, Shape>;
  required?: string[];
  /** additionalProperties: false */
  closed?: true;
  /** Event schemas: each group needs at least one of its fields. */
  requireOneOf?: string[][];
  items?: Shape;
  constraints?: Record<string, string | number>;
}

const LOWER = ["minLength", "minimum", "exclusiveMinimum", "minItems", "minProperties"] as const;
const UPPER = ["maxLength", "maximum", "exclusiveMaximum", "maxItems", "maxProperties"] as const;
const EXACT = ["pattern", "format", "multipleOf"] as const;

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => !!v && typeof v === "object" && !Array.isArray(v);
const typeOfValue = (v: unknown) => (v === null ? "null" : Array.isArray(v) ? "array" : Number.isInteger(v) ? "integer" : typeof v);

/** Normalise a JSON Schema node. `refId` turns a $ref ("CartLine.schema.json") into a registry id. */
export function shapeOfJsonSchema(s: unknown, refId: (ref: string) => string = (r) => r): Shape {
  if (s === true || (isObj(s) && Object.keys(s).every((k) => ["title", "description", "$schema", "$id", "examples", "default", "$comment"].includes(k)))) return { any: true };
  if (!isObj(s)) return { any: true };
  if (typeof s.$ref === "string") return { ref: refId(s.$ref) };
  const branches = (s.anyOf ?? s.oneOf) as unknown[] | undefined;
  if (Array.isArray(branches)) {
    const vals = branches.map((b) => (isObj(b) && "const" in b ? [b.const] : isObj(b) && Array.isArray(b.enum) ? b.enum : undefined));
    if (vals.every((v) => v !== undefined)) return enumShape(vals.flat() as unknown[]);
    return { union: branches.map((b) => shapeOfJsonSchema(b, refId)) };
  }
  if ("const" in s) return enumShape([s.const]);
  if (Array.isArray(s.enum)) return enumShape(s.enum);
  const out: Shape = {};
  if (s.type !== undefined) out.type = [...new Set(Array.isArray(s.type) ? (s.type as string[]) : [s.type as string])].sort();
  if (isObj(s.properties)) {
    out.properties = Object.fromEntries(Object.keys(s.properties).sort().map((k) => [k, shapeOfJsonSchema((s.properties as Json)[k], refId)]));
  }
  if (Array.isArray(s.required) && s.required.length) out.required = [...(s.required as string[])].sort();
  if (s.additionalProperties === false) out.closed = true;
  if (s.items !== undefined) out.items = shapeOfJsonSchema(s.items, refId);
  const c: Record<string, string | number> = {};
  for (const k of [...LOWER, ...UPPER, ...EXACT]) if (typeof s[k] === "number" || typeof s[k] === "string") c[k] = s[k] as string | number;
  if (Object.keys(c).length) out.constraints = c;
  if (!out.type && !out.properties && !out.items && !out.constraints && !out.required && !out.closed) return { any: true };
  return out;
}

function enumShape(values: unknown[]): Shape {
  const uniq = [...new Map(values.map((v) => [JSON.stringify(v), v])).values()];
  return { type: [...new Set(uniq.map(typeOfValue))].sort(), enum: uniq.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))) };
}

const fieldShape = (t: FieldType): Shape => (t === "string|null" ? { type: ["null", "string"] } : { type: [t] });

/** The pseudo-field that stands for "this event must carry a mandate id" (rule 4). */
export const MANDATE_FIELD = "$mandateId";

/** Normalise one of the event log's schemas (events.ts). Extra payload fields are allowed, so the object is open. */
export function shapeOfEventSchema(e: EventSchema): Shape {
  const props: Record<string, Shape> = {};
  for (const [k, t] of Object.entries({ ...e.optional, ...e.required })) props[k] = fieldShape(t);
  for (const [k, vals] of Object.entries(e.oneOf ?? {})) props[k] = enumShape([...vals]);
  const required = Object.keys(e.required);
  if (e.mandate) { props[MANDATE_FIELD] = { type: ["string"] }; required.push(MANDATE_FIELD); }
  const out: Shape = { type: ["object"], properties: Object.fromEntries(Object.keys(props).sort().map((k) => [k, props[k]!])) };
  if (required.length) out.required = required.sort();
  if (e.anyOf?.length) out.requireOneOf = e.anyOf.map((g) => [...g].sort());
  return out;
}

// ------------------------------------------------------------------ compatibility

export type BreakKind =
  | "removed_field" | "narrowed_type" | "new_required" | "narrowed_enum" | "tightened_constraint"
  | "closed_object" | "changed_ref" | "narrowed_union" | "removed_entry";
export interface Break { kind: BreakKind; path: string; detail: string }

const at = (path: string, k: string) => (path ? `${path}.${k}` : k);

/** Every way `next` is backward-incompatible with `prev`. Empty means compatible. */
export function compatBreaks(prev: Shape, next: Shape, path = ""): Break[] {
  const out: Break[] = [];
  const p = path || "(root)";
  if (next.any) return out;
  if (prev.any) return [{ kind: "narrowed_type", path: p, detail: "accepted anything, now restricted" }];
  if (prev.ref !== undefined || next.ref !== undefined) {
    if (prev.ref !== next.ref) out.push({ kind: "changed_ref", path: p, detail: `${prev.ref ?? "inline schema"} -> ${next.ref ?? "inline schema"}` });
    return out;
  }
  if (prev.union || next.union) {
    const nb = next.union ?? [next];
    for (const [i, ob] of (prev.union ?? [prev]).entries()) {
      if (!nb.some((b) => compatBreaks(ob, b, path).length === 0)) out.push({ kind: "narrowed_union", path: p, detail: `alternative ${i + 1} is no longer accepted` });
    }
    return out;
  }
  if (next.type) {
    for (const t of prev.type ?? ["any"]) {
      if (!next.type.includes(t) && !(t === "integer" && next.type.includes("number"))) out.push({ kind: "narrowed_type", path: p, detail: `${t} no longer accepted (now ${next.type.join("|")})` });
    }
  }
  if (next.enum) {
    if (!prev.enum) out.push({ kind: "narrowed_enum", path: p, detail: "free value became a fixed list" });
    else {
      const keep = new Set(next.enum.map((v) => JSON.stringify(v)));
      for (const v of prev.enum) if (!keep.has(JSON.stringify(v))) out.push({ kind: "narrowed_enum", path: p, detail: `value ${JSON.stringify(v)} removed` });
    }
  }
  const pc = prev.constraints ?? {}, nc = next.constraints ?? {};
  for (const k of LOWER) if (nc[k] !== undefined && (pc[k] === undefined || (nc[k] as number) > (pc[k] as number))) out.push({ kind: "tightened_constraint", path: p, detail: `${k} ${pc[k] ?? "none"} -> ${nc[k]}` });
  for (const k of UPPER) if (nc[k] !== undefined && (pc[k] === undefined || (nc[k] as number) < (pc[k] as number))) out.push({ kind: "tightened_constraint", path: p, detail: `${k} ${pc[k] ?? "none"} -> ${nc[k]}` });
  for (const k of EXACT) if (nc[k] !== undefined && nc[k] !== pc[k]) out.push({ kind: "tightened_constraint", path: p, detail: `${k} ${pc[k] ?? "none"} -> ${nc[k]}` });
  for (const [k, ps] of Object.entries(prev.properties ?? {})) {
    const ns = next.properties?.[k];
    if (!ns) out.push({ kind: "removed_field", path: at(path, k), detail: "field removed" });
    else out.push(...compatBreaks(ps, ns, at(path, k)));
  }
  const had = new Set(prev.required ?? []);
  for (const k of next.required ?? []) if (!had.has(k)) out.push({ kind: "new_required", path: at(path, k), detail: k === MANDATE_FIELD ? "mandate id now required" : "field now required" });
  const groups = new Set((prev.requireOneOf ?? []).map((g) => g.join("|")));
  for (const g of next.requireOneOf ?? []) if (!groups.has(g.join("|"))) out.push({ kind: "new_required", path: p, detail: `one of ${g.join(", ")} now required` });
  if (next.closed && !prev.closed) out.push({ kind: "closed_object", path: p, detail: "additional properties no longer allowed" });
  if (prev.items || next.items) out.push(...compatBreaks(prev.items ?? { any: true }, next.items ?? { any: true }, at(path, "[]")));
  return out;
}

// ------------------------------------------------------------------ registry

export type EntryKind = "event" | "contract" | "canonical" | "source";
export interface RegistryEntry {
  id: string;
  kind: EntryKind;
  version: string;
  /** sha256 of the canonical JSON of the source schema (or of the source text, for an opaque entry). */
  hash: string;
  /** Normalised schema; absent for an opaque entry. */
  shape?: Shape;
}
export interface Registry {
  format: 1;
  entries: RegistryEntry[];
  /** Ids removed on purpose, with their last version. Retiring an id is itself a breaking change, made explicit. */
  retired?: { id: string; version: string }[];
}

/** JSON with sorted keys: the same value always hashes the same. */
export function canonicalJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(",")}]`;
  if (isObj(v)) return `{${Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canonicalJson(v[k])}`).join(",")}}`;
  return JSON.stringify(v);
}
export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

const here = dirname(fileURLToPath(import.meta.url));
const pkgRoot = join(here, "..");

/** The hand-written JSON contracts (index.ts `validate`), by registry name. */
export const CONTRACT_FILES: Readonly<Record<string, string>> = {
  IntentMandate: "intent-mandate.schema.json", Offer: "offer.schema.json", AgentManifest: "agent-manifest.schema.json", Money: "money.schema.json",
  ProductGraph: "product-graph.schema.json", StoreManifest: "store-manifest.schema.json", ShopperVault: "shopper-vault.schema.json",
};

/** Every registrable schema in this package, without versions: what the source says right now. */
export function currentEntries(root = pkgRoot): Omit<RegistryEntry, "version">[] {
  const read = (f: string) => JSON.parse(readFileSync(join(root, f), "utf8")) as Json;
  const out: Omit<RegistryEntry, "version">[] = [];
  for (const [type, s] of Object.entries(EVENT_SCHEMAS)) out.push({ id: `event/${type}`, kind: "event", hash: sha256(canonicalJson(s)), shape: shapeOfEventSchema(s) });
  const byFile = Object.fromEntries(Object.entries(CONTRACT_FILES).map(([n, f]) => [f, n]));
  for (const [name, file] of Object.entries(CONTRACT_FILES)) {
    const s = read(join("json", file));
    out.push({ id: `contract/${name}`, kind: "contract", hash: sha256(canonicalJson(s)), shape: shapeOfJsonSchema(s, (r) => `contract/${byFile[r] ?? r}`) });
  }
  const index = read(join("json", "canonical", "1.0", "index.json")) as { schemas: string[] };
  for (const f of index.schemas) {
    const s = read(join("json", "canonical", "1.0", f));
    out.push({ id: `canonical/${f.replace(/\.schema\.json$/, "")}`, kind: "canonical", hash: sha256(canonicalJson(s)),
      shape: shapeOfJsonSchema(s, (r) => `canonical/${r.replace(/^.*\//, "").replace(/\.schema\.json$/, "")}`) });
  }
  return out.sort((a, b) => a.id.localeCompare(b.id));
}

const parse = (v: string) => { const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(v); if (!m) throw new Error(`not a semantic version: ${v}`); return [Number(m[1]), Number(m[2]), Number(m[3])] as const; };
/** -1, 0 or 1. */
export function compareVersions(a: string, b: string): number {
  const x = parse(a), y = parse(b);
  for (let i = 0; i < 3; i++) if (x[i]! !== y[i]!) return x[i]! < y[i]! ? -1 : 1;
  return 0;
}
const bump = (v: string, part: "major" | "minor" | "patch") => {
  const [a, b, c] = parse(v);
  return part === "major" ? `${a + 1}.0.0` : part === "minor" ? `${a}.${b + 1}.0` : `${a}.${b}.${c + 1}`;
};

/** How a change from prev to next must be versioned. */
export function requiredBump(prev: Pick<RegistryEntry, "hash" | "shape">, next: Pick<RegistryEntry, "hash" | "shape">): { part: "none" | "patch" | "minor" | "major"; breaks: Break[] } {
  if (prev.hash === next.hash) return { part: "none", breaks: [] };
  if (!prev.shape || !next.shape) return { part: "major", breaks: [] };
  const breaks = compatBreaks(prev.shape, next.shape);
  if (breaks.length) return { part: "major", breaks };
  return { part: canonicalJson(prev.shape) === canonicalJson(next.shape) ? "patch" : "minor", breaks };
}

export interface GateResult { ok: boolean; problems: string[]; notes: string[] }

/**
 * The CI gate: compare a branch's registry with main's. Fails when a change is not versioned, when a break comes
 * without a major bump, when a version goes backwards, or when an id disappears without being retired.
 */
export function compareRegistries(base: Registry, head: Registry): GateResult {
  const problems: string[] = [], notes: string[] = [];
  const headById = new Map(head.entries.map((e) => [e.id, e]));
  const retired = new Map((head.retired ?? []).map((r) => [r.id, r]));
  for (const b of base.entries) {
    const h = headById.get(b.id);
    if (!h) {
      if (retired.has(b.id)) notes.push(`${b.id}: retired at ${b.version}`);
      else problems.push(`${b.id}: removed_entry: registered at ${b.version} on main and gone here (add it to "retired" to remove it on purpose)`);
      continue;
    }
    const cmp = compareVersions(h.version, b.version);
    if (cmp < 0) { problems.push(`${b.id}: version went backwards (${b.version} -> ${h.version})`); continue; }
    const need = requiredBump(b, h);
    if (need.part === "none") continue;
    if (cmp === 0) { problems.push(`${b.id}: content changed without a version bump (needs at least ${need.part}, still ${h.version})`); continue; }
    if (need.part === "major" && parse(h.version)[0] <= parse(b.version)[0]) {
      const why = need.breaks.length ? need.breaks.map((x) => `${x.kind} at ${x.path} (${x.detail})`).join("; ") : "opaque entry changed; compatibility cannot be proved";
      problems.push(`${b.id}: backward-incompatible change without a major bump (${b.version} -> ${h.version}): ${why}`);
      continue;
    }
    notes.push(`${b.id}: ${b.version} -> ${h.version} (${need.part}${need.breaks.length ? `, breaks: ${need.breaks.map((x) => x.kind).join(", ")}` : ""})`);
  }
  for (const h of head.entries) if (!base.entries.some((b) => b.id === h.id)) notes.push(`${h.id}: new at ${h.version}`);
  return { ok: problems.length === 0, problems, notes };
}

/**
 * Rebuild the registry from source, keeping versions and bumping only what changed: patch for annotations, minor
 * for compatible structure. A break throws unless its id is in `major` (then the major version goes up); a removed id
 * throws unless it is in `retire`.
 */
export function rebuildRegistry(prev: Registry | undefined, current = currentEntries(), o: { major?: readonly string[]; retire?: readonly string[] } = {}): Registry {
  const major = o.major ?? [], retire = o.retire ?? [];
  const old = new Map((prev?.entries ?? []).map((e) => [e.id, e]));
  const errors: string[] = [];
  const entries = current.map((c) => {
    const p = old.get(c.id);
    if (!p) return { ...c, version: "1.0.0" };
    const need = requiredBump(p, c);
    if (need.part === "none") return { ...c, version: p.version };
    if (need.part === "major" && !major.includes(c.id)) {
      errors.push(`${c.id}: ${need.breaks.length ? need.breaks.map((x) => `${x.kind} at ${x.path}`).join("; ") : "opaque entry changed"}`);
      return { ...c, version: p.version };
    }
    return { ...c, version: bump(p.version, need.part) };
  });
  const gone = [...old.keys()].filter((id) => !current.some((c) => c.id === id));
  for (const id of gone) if (!retire.includes(id)) errors.push(`${id}: removed_entry (pass --retire ${id} to remove it on purpose)`);
  if (errors.length) throw new Error(`backward-incompatible changes need --major <id> or --retire <id>:\n- ${errors.join("\n- ")}`);
  const retired = [...(prev?.retired ?? []), ...gone.map((id) => ({ id, version: old.get(id)!.version }))];
  return { format: 1, entries, ...(retired.length ? { retired } : {}) };
}

/** Is the committed registry the one the source builds (same ids and hashes)? Lists what is stale. */
export function staleEntries(reg: Registry, current = currentEntries()): string[] {
  const out: string[] = [];
  const byId = new Map(reg.entries.map((e) => [e.id, e]));
  for (const c of current) {
    const r = byId.get(c.id);
    if (!r) out.push(`${c.id}: not registered`);
    else if (r.hash !== c.hash || canonicalJson(r.shape ?? null) !== canonicalJson(c.shape ?? null)) out.push(`${c.id}: changed since the registry was written`);
  }
  for (const r of reg.entries) if (!current.some((c) => c.id === r.id)) out.push(`${r.id}: registered but no longer in the source`);
  return out;
}

/** The committed registry (schemas/registry.json). */
export function loadRegistry(root = pkgRoot): Registry {
  return JSON.parse(readFileSync(join(root, "registry.json"), "utf8")) as Registry;
}
