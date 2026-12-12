import type { StorePassport } from "./passport.js";

// Agentic Mini-Stores and Mini-Programs (29 Nov 2026): the storefront a store or programme shows shoppers, and the
// storefront manager that keeps it in order in the background.
//
// Two UI layers, one source of data:
//  - Ephemeral: a Mini-Store or Mini-Program card that appears inside normal shopping in the consumer app, built for
//    one answer from what FOYU checked, then gone (AG-UI ACTIVITY_SNAPSHOT events).
//  - Static and modular: a storefront page made of modules in an order the owner published. The manager proposes a
//    better layout when the data changes; the owner accepts or dismisses. It never changes a price, a term or a perk.
//
// The manager is deterministic code: the same facts always give the same proposal. Store text never reaches it (G6).

export type StorefrontKind = "store" | "programme";

export interface StorefrontModule {
  id: string;
  title: string;
  /** What the module shows shoppers. */
  line: string;
  /** Always on: a storefront always has its header. */
  fixed?: boolean;
}

export const STORE_MODULES: readonly StorefrontModule[] = [
  { id: "header", title: "Header", line: "Your name, website and how FOYU checks you", fixed: true },
  { id: "picks", title: "Products", line: "In-stock products agents can read, with price and photo" },
  { id: "terms", title: "Delivery and returns", line: "Your signed delivery and returns terms" },
  { id: "programmes", title: "Partner programmes", line: "Programmes whose members can shop with you" },
  { id: "posts", title: "Posts", line: "Your posts that are live in Discover" },
];

export const PROGRAMME_MODULES: readonly StorefrontModule[] = [
  { id: "header", title: "Header", line: "Your programme's name and colour", fixed: true },
  { id: "ask", title: "Ask", line: "Members ask for anything; FOYU compares the stores that joined" },
  { id: "stores", title: "Stores", line: "Stores that joined your programme" },
  { id: "perks", title: "What members can shop", line: "The categories your programme covers" },
];

export const modulesFor = (kind: StorefrontKind) => (kind === "store" ? STORE_MODULES : PROGRAMME_MODULES);

export interface LayoutEntry { id: string; on: boolean }
export type StorefrontLayout = LayoutEntry[];

/** Facts the manager reads: counts and flags only, never store text. */
export interface StorefrontFacts {
  kind: StorefrontKind;
  /** store: in-stock products; programme: stores that joined. */
  products: number;
  withImage: number;
  deliveryDays: number;
  returnsDays: number;
  termsSigned: boolean;
  /** store: live programmes it joined. */
  programmes: number;
  posts: number;
  /** programme: stores that joined, and whether it is open (live and past Sandbox). */
  stores: number;
  categories: number;
  open: boolean;
}

/** A layout from a browser or the database, cleaned to known modules, each once, header first and on. */
export function cleanLayout(kind: StorefrontKind, raw: unknown): StorefrontLayout {
  const known = modulesFor(kind);
  const seen = new Set<string>();
  const out: StorefrontLayout = [];
  for (const e of Array.isArray(raw) ? raw.slice(0, 20) : []) {
    const id = typeof e === "string" ? e : e && typeof e === "object" ? (e as { id?: unknown }).id : undefined;
    if (typeof id !== "string" || seen.has(id) || !known.some((m) => m.id === id)) continue;
    seen.add(id);
    const on = typeof e === "object" && e !== null && "on" in e ? (e as { on?: unknown }).on !== false : true;
    out.push({ id, on });
  }
  for (const m of known) if (!seen.has(m.id)) out.push({ id: m.id, on: false });
  return [{ id: "header", on: true }, ...out.filter((e) => e.id !== "header")];
}

const has = (f: StorefrontFacts, id: string): boolean => {
  switch (id) {
    case "header": return true;
    case "picks": return f.products > 0;
    case "terms": return f.termsSigned && f.deliveryDays > 0;
    case "programmes": return f.programmes > 0;
    case "posts": return f.posts > 0;
    case "ask": return f.open && f.stores > 0;
    case "stores": return f.stores > 0;
    case "perks": return f.categories > 0;
    default: return false;
  }
};

export interface ManagerChange { module: string; to: "on" | "off" | "moved"; say: string }
export interface ManagerResult { layout: StorefrontLayout; changes: ManagerChange[]; fixes: string[] }

/**
 * The storefront manager. A module with data is shown, one without is hidden, and modules with data keep the
 * owner's order (new ones go after them in the default order). It also lists the fixes that would let more show.
 */
export function manageStorefront(f: StorefrontFacts, current: StorefrontLayout | null): ManagerResult {
  const known = modulesFor(f.kind);
  const base = current ? cleanLayout(f.kind, current) : known.map((m) => ({ id: m.id, on: true }));
  const ordered = [...base.filter((e) => has(f, e.id)), ...base.filter((e) => !has(f, e.id))];
  const layout = cleanLayout(f.kind, ordered.map((e) => ({ id: e.id, on: has(f, e.id) })));
  const title = (id: string) => known.find((m) => m.id === id)?.title ?? id;
  const changes: ManagerChange[] = [];
  if (current) {
    for (const e of layout) {
      const was = base.find((b) => b.id === e.id);
      if (was && was.on !== e.on) changes.push({ module: e.id, to: e.on ? "on" : "off", say: e.on ? `Show ${title(e.id)}: it has data now` : `Hide ${title(e.id)}: nothing to show yet` });
    }
    const order = (l: StorefrontLayout) => l.filter((e) => e.on).map((e) => e.id).join(",");
    if (!changes.length && order(layout) !== order(base)) changes.push({ module: "header", to: "moved", say: "Put the sections with data first" });
  }
  const fixes: string[] = [];
  if (f.kind === "store") {
    if (f.products === 0) fixes.push("Add products, or read them from your shop");
    else if (f.withImage < f.products) fixes.push(`${f.products - f.withImage} of ${f.products} products have no photo`);
    if (!f.termsSigned) fixes.push("Sign your delivery and returns terms");
    if (f.programmes === 0) fixes.push("Join a partner's programme to reach its members");
  } else {
    if (f.stores === 0) fixes.push("Invite stores: members see only stores that joined");
    if (!f.open) fixes.push("Open the programme past Sandbox so members can ask");
    if (f.categories === 0) fixes.push("Choose the categories members can shop");
  }
  return { layout, changes, fixes };
}

export const sameLayout = (a: StorefrontLayout, b: StorefrontLayout) =>
  a.length === b.length && a.every((e, i) => e.id === b[i]!.id && e.on === b[i]!.on);

// ---------------------------------------------------------------- the ephemeral layer
/** AG-UI activity types for the cards in shopping (AG-UI 1.0 ACTIVITY_SNAPSHOT). */
export const ACTIVITY_MINI_STORE = "foyu.ministore";
export const ACTIVITY_MINI_PROGRAM = "foyu.miniprogram";

/** The business's own look on FOYU-hosted cards: its logo and main colour, with a text colour that reads on it (29 Nov 2026). */
export interface CardBrand { logo?: string; primary?: string; ink?: string }
export interface MiniStoreCard {
  kind: "store"; id: string; name: string; host: string; deliveryDays: number; returnsDays: number; termsSigned: boolean;
  products: number; programmes: string[]; url: string; agentCard: string;
  /** Facts FOYU checked about the store (G6, 30 Nov 2026). */
  passport?: StorePassport; brand?: CardBrand;
}
export interface MiniProgramCard { kind: "programme"; slug: string; name: string; accent: string; stores: number; url: string; agentCard: string; brand?: CardBrand }
export type MiniCard = MiniStoreCard | MiniProgramCard;

export interface MiniCardEvent {
  type: "ACTIVITY_SNAPSHOT"; messageId: string; activityType: typeof ACTIVITY_MINI_STORE | typeof ACTIVITY_MINI_PROGRAM;
  content: MiniCard; replace: true; timestamp: number;
}
