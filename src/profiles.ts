// FOYU organisation profiles and use cases (29 Nov 2026), from the owner's Merchant and Partner Profile Taxonomy.
// One organisation has one primary profile plus any others, goals, and the jobs it needs done. Profiles configure the
// existing screens (labels, fields, checks, metrics); they are never a gate or a new console (taxonomy §10, §12).
//
// A use case is switched on only when its data, rules and backend exist (§5, §12.5). `evaluateUseCases` is
// deterministic: the same facts always give the same answer, and no model is involved. A model may propose a profile
// with its source and confidence; a person confirms it (§12.6).

// ---------------------------------------------------------------- merchant profiles (§1)
export const MERCHANT_MODELS = [
  { id: "d2c_brand", label: "D2C or digital-native brand", hint: "Your own brand, sold direct" },
  { id: "manufacturer", label: "Manufacturer or product maker", hint: "You make the goods" },
  { id: "retailer", label: "Retailer", hint: "Shops, online or both, selling your own or others' products" },
  { id: "reseller", label: "Reseller or dealer", hint: "You buy and resell, often with local expertise" },
  { id: "marketplace_seller", label: "Marketplace seller", hint: "You sell on Shopee, Lazada, Amazon and the like" },
  { id: "wholesaler", label: "Wholesaler, distributor or importer", hint: "You supply other businesses" },
  { id: "marketplace_operator", label: "Marketplace operator", hint: "You run a platform with many sellers" },
  { id: "franchise", label: "Franchise or chain", hint: "Many locations under one brand" },
  { id: "local_merchant", label: "Independent local business", hint: "One or a few locations" },
  { id: "service", label: "Service or appointment business", hint: "You sell time, skill or capacity" },
  { id: "subscription", label: "Subscription or membership", hint: "Recurring plans or replenishment" },
  { id: "digital", label: "Digital goods, software or content", hint: "Downloads, licences, courses" },
  { id: "b2b", label: "B2B seller", hint: "Account prices, quotes and invoices" },
] as const;

export const VERTICALS = [
  ["apparel", "Apparel, footwear and fashion", /(apparel|cloth|shirt|dress|jacket|shoe|sneaker|footwear|sock|bag|fashion|wear|hoodie|pants|jeans)/],
  ["beauty", "Beauty, personal care and fragrance", /(beauty|skin|serum|cosmetic|makeup|lipstick|hair|fragrance|perfume|grooming|shampoo)/],
  ["wellness", "Health, wellness and fitness products", /(supplement|vitamin|protein|wellness|fitness|yoga|massage)/],
  ["food", "Food, grocery and beverage", /(food|grocery|coffee|kopi|tea|snack|sauce|bean|chocolate|wine|beer|juice|pantry|rice|noodle)/],
  ["restaurant", "Restaurants, cafés and prepared food", /(restaurant|cafe|café|menu|bakery|catering|meal)/],
  ["electronics", "Consumer electronics and computing", /(phone|laptop|computer|electronic|headphone|audio|camera|charger|cable|gaming|smart home)/],
  ["home", "Home, furniture and housewares", /(home|furniture|sofa|chair|table|lamp|kitchen|cookware|bedding|decor|ceramic|mug|plate)/],
  ["diy", "DIY, hardware, garden and outdoor living", /(tool|hardware|garden|plant|drill|paint|outdoor furniture)/],
  ["sports", "Sports, outdoor and recreation", /(sport|camping|cycling|bike|hiking|running|swim|golf|tennis)/],
  ["toys", "Toys, games, hobbies and collectibles", /(toy|game|lego|puzzle|hobby|collectible|craft)/],
  ["books", "Books, stationery and learning materials", /(book|stationery|notebook|pen|paper|journal)/],
  ["baby", "Baby, children and family", /(baby|kid|child|infant|toddler|diaper)/],
  ["pets", "Pets and animal care", /(pet|dog|cat|puppy|kitten|aquarium)/],
  ["auto", "Automotive, mobility and parts", /(car|auto|tyre|tire|motor|vehicle|scooter)/],
  ["travel", "Travel, hospitality and accommodation", /(hotel|travel|tour|stay|resort|flight)/],
  ["events", "Events, entertainment and ticketing", /(ticket|event|concert|show|festival)/],
  ["care_services", "Health and care services", /(clinic|dental|optical|therapy|pharmacy)/],
  ["personal_services", "Personal and home services", /(cleaning|repair|salon|tutor|moving|plumb)/],
  ["professional", "Professional and business services", /(consult|legal|accounting|agency|design service)/],
  ["education", "Education, training and courses", /(course|class|training|workshop|lesson)/],
  ["industrial", "Construction, industrial and trade supply", /(industrial|construction|safety equipment|machinery)/],
  ["office", "Office, workplace and institutional supply", /(office|printer|workplace)/],
  ["digital_subs", "Digital subscriptions and memberships", /(subscription|membership|streaming|software|saas|licen[cs]e)/],
  ["charity", "Charities and social enterprises", /(charity|donat|fundrais|nonprofit|non-profit)/],
] as const;

// ---------------------------------------------------------------- partner profiles (§3)
/** `kind` is the console skin the Mini-Program already has (home screen, words for members). */
export const PARTNER_FAMILIES = [
  { id: "marketplace", label: "Marketplace or commerce platform", kind: "marketplace", words: /(marketplace|sellers|vendors|multi-brand|classifieds)/ },
  { id: "brand_supply", label: "Brand, retailer or distributor seeking demand", kind: "other", words: /(distributor|wholesale|brand|manufacturer)/ },
  { id: "bank", label: "Bank, wallet or financial institution", kind: "bank", words: /(bank|banking|card|wallet|credit|debit|deposit|fintech|insurer|insurance)/ },
  { id: "telco", label: "Telco or super-app", kind: "telco", words: /(telco|mobile plan|sim card|broadband|5g|super.?app)/ },
  { id: "loyalty", label: "Loyalty, rewards or benefits operator", kind: "other", words: /(loyalty|rewards|points|miles|perks|benefits)/ },
  { id: "community", label: "Community or member organisation", kind: "community", words: /(community|club|members|membership|association|society|alumni|union|chamber|guild)/ },
  { id: "institution", label: "Employer, school, healthcare or institution", kind: "community", words: /(employee|employer|university|school|college|hospital|students|staff benefits)/ },
  { id: "media", label: "Social, creator or media organisation", kind: "community", words: /(creator|publisher|magazine|media|podcast|influencer|newsletter)/ },
  { id: "travel", label: "Travel, hospitality or events platform", kind: "other", words: /(travel|hotel|airline|booking|tour|events|tickets)/ },
  { id: "merchant_software", label: "Merchant software or commerce platform", kind: "marketplace", words: /(pos|point of sale|ecommerce platform|inventory software|erp|crm|merchants use|for merchants)/ },
  { id: "ai_provider", label: "Technology, data or AI provider", kind: "agent_builder", words: /(\bai\b|agent|llm|api|developer|machine learning)/ },
  { id: "logistics", label: "Logistics, fulfilment or service network", kind: "delivery", words: /(delivery|courier|logistics|shipping|fulfil|3pl|parcel)/ },
  { id: "identity", label: "Identity, trust or risk provider", kind: "other", words: /(kyc|identity|verification|fraud|compliance)/ },
  { id: "payments", label: "Payment, settlement or capital provider", kind: "bank", words: /(payments|acquirer|psp|bnpl|installment|settlement)/ },
  { id: "procurement", label: "Franchise, B2B or procurement network", kind: "community", words: /(procurement|buying group|franchise|trade association|supplier network)/ },
  { id: "agency", label: "Agency, integrator or managed service", kind: "other", words: /(agency|integrator|consultancy|implementation|managed service)/ },
] as const;

export const NETWORK_ROLES = [
  ["demand", "Brings customers or members"], ["supply", "Owns products, services or capacity"], ["operator", "Runs a marketplace or transaction surface"],
  ["trust", "Holds a trusted relationship"], ["capability", "Supplies payment, delivery, identity or software"], ["developer", "Builds or runs agents"],
  ["risk", "Finances or underwrites"], ["integrator", "Implements for other organisations"],
] as const;

// ---------------------------------------------------------------- goals (asked first: "What do you want FOYU to help you achieve?")
export const MERCHANT_GOALS = [
  ["sales", "Sell more", "Orders from shoppers' agents, inside your terms"],
  ["reach", "Reach new customers", "New buyers through partners and assistants"],
  ["repeat", "Bring customers back", "Reorders and repeat visits"],
  ["margin", "Protect my margin", "Discounts and quotes never below your floor"],
  ["service", "Spend less time on service", "Agents draft replies; you approve"],
  ["channel", "Open a new channel", "Be bought by every shopping agent"],
] as const;
export const PARTNER_GOALS = [
  ["value", "Give my customers more value", "Useful deals and services they come back for"],
  ["engagement", "More engagement", "More weekly visits and actions"],
  ["revenue", "New revenue", "A share of sales or non-dues revenue"],
  ["merchants", "Activate merchants", "Bring stores onto agent channels"],
  ["retention", "Keep customers longer", "Renewals and fewer leaving"],
  ["service", "Launch a new service", "An agent under my brand"],
] as const;

export type Side = "merchant" | "partner";
export interface OrgProfile { primary: string | null; also: string[]; verticals: string[]; goals: string[]; roles: string[]; confirmedAt?: string | null }

// ---------------------------------------------------------------- facts the server computes for one store or programme
export interface StoreFacts {
  products: number; agentReady: number; launched: boolean; termsVersion: number; deliveryDays: number; returnsDays: number;
  partners: number; posts: number; orders: number; team: number; agents: number; liveAgents: number; source: string;
  /** Connections and set-up for bookings and invoices (29 Nov 2026); absent counts as not done. */
  calendar?: boolean; bookingRules?: boolean; books?: boolean;
  /** Active subscription plans (29 Nov 2026). Optional so facts built before it keep working. */
  plans?: number;
}
export interface ProgrammeFacts {
  stage: string; stores: number; campaigns: number; members: number; perkCapMinor: number; orders: number; team: number;
  agents: number; liveAgents: number; posts: number; website: boolean;
  /** Partner sign-in (OIDC or SAML) is set up and on for this programme's customers. Optional for older callers. */
  sso?: boolean;
}

type Need<F> = { say: string; ok: (f: F) => boolean; go?: string };
export interface UseCase<F> {
  id: string; side: Side; title: string; line: string;
  /** Profiles and goals this use case fits; empty = every organisation. */
  profiles: readonly string[]; goals: readonly string[];
  reads: string; recommends: string; drafts: string; does: string; measured: string;
  /** "built": FOYU runs it today (test mode). "later": a proposal; it is never switched on. */
  backend: "built" | "later";
  laterWhy?: string;
  /** The FOYU Trust / runtime skill the store or programme agent uses, if any. */
  skill?: string;
  needs: readonly Need<F>[];
  screen: string;
}

const M = (u: Omit<UseCase<StoreFacts>, "side">): UseCase<StoreFacts> => ({ side: "merchant", ...u });
const P = (u: Omit<UseCase<ProgrammeFacts>, "side">): UseCase<ProgrammeFacts> => ({ side: "partner", ...u });
const products: Need<StoreFacts> = { say: "Add at least one product", ok: (f) => f.products > 0, go: "start" };
const ready: Need<StoreFacts> = { say: "Make at least one product agent-ready", ok: (f) => f.agentReady > 0, go: "products" };
const terms: Need<StoreFacts> = { say: "Set delivery and returns in Terms", ok: (f) => f.deliveryDays > 0 && f.returnsDays > 0, go: "terms" };
const launched: Need<StoreFacts> = { say: "Launch the store in Review", ok: (f) => f.launched, go: "start/3" };

export const MERCHANT_USE_CASES: readonly UseCase<StoreFacts>[] = [
  M({ id: "storefront", title: "Agent-ready storefront", line: "Every agent can read your products, prices and terms", profiles: [], goals: ["sales", "channel", "reach"],
    reads: "Products, prices, stock, delivery and returns", recommends: "Fixes for products agents can't choose", drafts: "Missing descriptions and categories, for your review", does: "Publishes your signed terms to every agent", measured: "Agent-ready products, asks, orders",
    backend: "built", skill: "catalogue_check", needs: [products, ready, terms], screen: "products" }),
  M({ id: "guarded_orders", title: "Orders on your terms", line: "Agents order; anything outside your terms waits for your yes", profiles: [], goals: ["sales", "channel", "margin"],
    reads: "Your terms and each order", recommends: "Accept or decline, with the rule that applies", drafts: "Nothing", does: "Holds orders outside your terms in Approvals", measured: "Orders, held orders, win rate",
    backend: "built", needs: [products, ready, terms, launched], screen: "approvals" }),
  M({ id: "restock", title: "Stock and restock watch", line: "Know before a popular product runs out", profiles: ["retailer", "d2c_brand", "reseller", "wholesaler", "manufacturer", "local_merchant", "franchise"], goals: ["sales", "repeat"],
    reads: "Stock and demand from agents", recommends: "What to restock and how much", drafts: "A restock list", does: "Nothing on its own", measured: "Out-of-stock asks avoided",
    backend: "built", needs: [products], screen: "products" }),
  M({ id: "price_watch", title: "Price watch", line: "See when your price loses agent comparisons", profiles: ["retailer", "reseller", "marketplace_seller", "d2c_brand"], goals: ["sales", "margin"],
    reads: "Your prices and win rate when asked", recommends: "Where a change would win, never below your floor", drafts: "A price change for your approval", does: "Nothing on its own", measured: "Win rate when asked",
    backend: "built", needs: [products, launched], screen: "terms" }),
  M({ id: "service_replies", title: "Order help and replies", line: "First replies to shoppers' problems, drafted from your policies", profiles: [], goals: ["service"],
    reads: "Open cases, your terms and the order", recommends: "Refund, replace or explain", drafts: "The first reply", does: "Sends only after a person approves", measured: "Time to first reply, cases closed",
    backend: "built", skill: "case_first_reply", needs: [products, launched], screen: "exceptions" }),
  M({ id: "quotes", title: "Quotes and group deals", line: "Answer bulk and group requests inside your floor", profiles: ["wholesaler", "b2b", "manufacturer", "retailer", "d2c_brand"], goals: ["sales", "reach", "margin"],
    reads: "Pooled requests from partners", recommends: "A quote at or above your floor", drafts: "The quote", does: "Sends only after a person approves", measured: "Quotes won, margin per order",
    backend: "built", skill: "quote_reply", needs: [products, { say: "Join a partner's programme", ok: (f) => f.partners > 0, go: "partners" }], screen: "partners" }),
  M({ id: "partners", title: "Partners who bring customers", line: "Banks, communities and marketplaces send their members", profiles: [], goals: ["reach", "sales", "channel"],
    reads: "Invitations and what each partner brings", recommends: "Which invitations fit your terms", drafts: "Nothing", does: "Nothing: you accept or decline", measured: "Orders and new buyers by partner",
    backend: "built", needs: [products, launched], screen: "partners" }),
  M({ id: "social", title: "Posts in Discover", line: "Your social posts, matched to products, in shoppers' Discover", profiles: ["d2c_brand", "retailer", "local_merchant", "marketplace_seller"], goals: ["reach", "sales"],
    reads: "Post links you add", recommends: "Which product each post shows", drafts: "The match", does: "Nothing until you approve the post", measured: "Posts in Discover, orders from posts",
    backend: "built", needs: [products], screen: "social" }),
  M({ id: "weekly_report", title: "Weekly report", line: "What agents asked for, what sold, what to fix", profiles: [], goals: [],
    reads: "Orders, asks and readiness", recommends: "Three things to do this week", drafts: "The report", does: "Nothing on its own", measured: "—",
    backend: "built", needs: [products], screen: "today" }),
  M({ id: "bookings", title: "Bookings and slots", line: "Agents book your services into free slots", profiles: ["service", "restaurant", "personal_services", "care_services"], goals: ["sales", "service"],
    reads: "Free and busy times in your Google Calendar", recommends: "Free slots, inside your hours and rules", drafts: "Booking requests from shoppers and their agents, for your yes", does: "Nothing in your calendar: you confirm, then add it with one click", measured: "Requests, confirmed bookings",
    backend: "built", needs: [{ say: "Connect Google Calendar", ok: (f) => !!f.calendar, go: "settings/bookings" }, { say: "Set your services and opening hours", ok: (f) => !!f.bookingRules, go: "settings/bookings" }], screen: "settings/bookings" }),
  M({ id: "subscriptions", title: "Subscriptions", line: "Plans, pause and change, renewal reminders", profiles: ["subscription", "digital"], goals: ["repeat"],
    reads: "Plans and renewals", recommends: "When to remind", drafts: "Reminders", does: "Renews only inside each shopper's signed yes and limits; a new price waits for the shopper", measured: "Renewals, pauses",
    backend: "built", needs: [products, launched, { say: "Create a subscription plan", ok: (f) => (f.plans ?? 0) > 0, go: "subscriptions" }], screen: "subscriptions" }),
  M({ id: "b2b_accounts", title: "Business accounts and invoices", line: "Account prices, purchase orders and invoices to your books", profiles: ["b2b", "wholesaler", "manufacturer"], goals: ["sales", "margin"],
    reads: "Customers and items with prices in Xero or QuickBooks", recommends: "Account prices from the discount you set per customer", drafts: "Draft invoices in Xero, or estimates in QuickBooks", does: "Nothing on its own: you approve and send from your books", measured: "Invoices drafted, sent to your books",
    backend: "built", needs: [{ say: "Connect Xero or QuickBooks", ok: (f) => !!f.books, go: "settings/invoices" }], screen: "settings/invoices" }),
];

const live: Need<ProgrammeFacts> = { say: "Save the programme", ok: (f) => !!f.stage, go: "start" };
const stores: Need<ProgrammeFacts> = { say: "Invite at least one store and have it accept", ok: (f) => f.stores > 0, go: "merchants" };
export const PARTNER_USE_CASES: readonly UseCase<ProgrammeFacts>[] = [
  P({ id: "shelf", title: "Your branded shopping agent", line: "Your customers ask; the agent compares stores that joined you", profiles: [], goals: ["value", "engagement", "service"],
    reads: "Stores that joined, their products and terms", recommends: "Offers that fit each request, ranked the same for everyone", drafts: "Nothing", does: "Orders only inside each customer's own limits", measured: "Requests, orders, repeat use",
    backend: "built", needs: [live, stores], screen: "programme" }),
  P({ id: "merchant_invites", title: "Bring stores in", line: "Invite stores; they accept on their own terms", profiles: [], goals: ["merchants", "value", "revenue"],
    reads: "FOYU stores in your categories", recommends: "Which stores fit your customers", drafts: "The invitation", does: "Sends only after a person approves", measured: "Stores invited, accepted",
    backend: "built", needs: [live], screen: "merchants" }),
  P({ id: "perks", title: "Funded perks", line: "Perks your customers see at checkout, inside a budget cap", profiles: ["bank", "loyalty", "telco", "payments", "community"], goals: ["value", "engagement", "retention"],
    reads: "Your perk budget and the stores' contributions", recommends: "Where a perk would help", drafts: "A campaign", does: "Runs only inside the cap, after a person approves", measured: "Perk spend vs cap, orders with a perk",
    backend: "built", skill: "deal_closer", needs: [live, stores, { say: "Set a perk budget cap", ok: (f) => f.perkCapMinor > 0, go: "start/plan" }], screen: "campaigns" }),
  P({ id: "group_deals", title: "Group deals", line: "Pool members' demand; stores quote inside their floor", profiles: ["community", "institution", "procurement", "media"], goals: ["value", "revenue", "engagement"],
    reads: "Members' requests, in totals only", recommends: "When a pool is big enough to ask for a quote", drafts: "The request to stores", does: "Members confirm with their own limits", measured: "Deals closed, saving per member",
    backend: "built", skill: "deal_closer", needs: [live, stores], screen: "campaigns/group-deal" }),
  P({ id: "shared_cases", title: "Shared cases", line: "One case for you, the store and the customer", profiles: [], goals: ["service", "retention"],
    reads: "Cases on orders made through you", recommends: "Who should act", drafts: "The first reply", does: "Sends only after a person approves", measured: "Time to close",
    backend: "built", needs: [live], screen: "cases" }),
  P({ id: "discover_feed", title: "Discover in your app", line: "Posts from your stores, each with its source, no paid ranking", profiles: ["community", "media", "marketplace", "telco"], goals: ["engagement"],
    reads: "Posts stores approved", recommends: "Nothing: newest and most relevant first", drafts: "Nothing", does: "Shows the feed", measured: "Views, orders from posts",
    backend: "built", needs: [live, stores], screen: "discover" }),
  P({ id: "agent_checkout", title: "Governed checkout for your agents", line: "Your own agents buy through FOYU's policy engine", profiles: ["ai_provider", "merchant_software", "marketplace"], goals: ["service", "merchants"],
    reads: "Your agents' orders", recommends: "Nothing", drafts: "Nothing", does: "Every order passes Magister and FOYU Pay (test mode)", measured: "Orders, refusals by reason",
    backend: "built", needs: [live], screen: "programme" }),
  P({ id: "weekly_report", title: "Weekly report", line: "What your customers asked for and what worked", profiles: [], goals: [],
    reads: "Requests (totals only), orders and campaigns", recommends: "Three things to try", drafts: "The report", does: "Nothing on its own", measured: "—",
    backend: "built", skill: "weekly_report", needs: [live], screen: "home" }),
  P({ id: "card_linked", title: "Card-linked offers", line: "Offers that apply when customers pay with your card", profiles: ["bank", "payments", "loyalty"], goals: ["value", "engagement"],
    reads: "Card payments of members who said yes, at your partner stores only", recommends: "Nothing: you choose the offer", drafts: "Nothing", does: "Rewards a matching card payment inside the offer's budget, on a pretend card issuer (test mode)", measured: "Card spend of members with offers vs the holdout group",
    // Built 29 Nov 2026 on a pretend card issuer (surfaces/web/src/card-issuer-sim.ts). A real bank's cards need an
    // issuer contract and counsel's sign-off; nothing here is live with any bank or card network.
    backend: "built", needs: [live, stores, { say: "Set a perk budget cap", ok: (f) => f.perkCapMinor > 0, go: "start/plan" }], screen: "campaigns/card-offers" }),
  P({ id: "member_sso", title: "Sign in with your accounts", line: "Customers use their existing login with you", profiles: [], goals: ["engagement"],
    reads: "Your sign-in token for each customer (OIDC ID token or SAML assertion); FOYU keeps only a one-way id", recommends: "—", drafts: "—",
    does: "Signs your customers in to your shelf, in your web page and your iOS and Android apps", measured: "Sign-ins",
    backend: "built", needs: [live, { say: "Connect your sign-in (OIDC or SAML) in Programme", ok: (f) => f.sso === true, go: "programme" }], screen: "programme" }),
];

export type Status = "ready" | "needs" | "later";
export interface Evaluated { id: string; title: string; line: string; status: Status; fits: boolean; missing: { say: string; go?: string }[]; reads: string; recommends: string; drafts: string; does: string; measured: string; laterWhy?: string; skill?: string; screen: string }

/** Which use cases this organisation can switch on now, which need something first, and which FOYU hasn't built yet. */
export function evaluateUseCases<F>(cases: readonly UseCase<F>[], facts: F, profile: OrgProfile): Evaluated[] {
  const mine = new Set([profile.primary, ...profile.also, ...profile.verticals].filter(Boolean) as string[]);
  const goals = new Set(profile.goals);
  return cases.map((u) => {
    const fitsProfile = !u.profiles.length || u.profiles.some((p) => mine.has(p));
    const fitsGoal = !u.goals.length || !goals.size || u.goals.some((g) => goals.has(g));
    const missing = u.backend === "built" ? u.needs.filter((n) => !n.ok(facts)).map((n) => ({ say: n.say, ...(n.go ? { go: n.go } : {}) })) : [];
    const status: Status = u.backend === "later" ? "later" : missing.length ? "needs" : "ready";
    return { id: u.id, title: u.title, line: u.line, status, fits: fitsProfile && fitsGoal, missing, reads: u.reads, recommends: u.recommends, drafts: u.drafts, does: u.does, measured: u.measured, screen: u.screen,
      ...(u.laterWhy ? { laterWhy: u.laterWhy } : {}), ...(u.skill ? { skill: u.skill } : {}) };
  }).sort((a, b) => Number(b.fits) - Number(a.fits) || ["ready", "needs", "later"].indexOf(a.status) - ["ready", "needs", "later"].indexOf(b.status));
}

// ---------------------------------------------------------------- proposals from what the set-up agent read
export interface ProfileProposal { primary: string | null; also: string[]; verticals: string[]; why: string; source: string; confidence: "high" | "medium" | "low" }

/** A merchant's likely profile from its own catalogue. Deterministic; the merchant confirms or changes it. */
export function proposeMerchant(input: { platform: string; source: string; items: { title: string; category?: string; brand?: string }[] }): ProfileProposal {
  const text = input.items.map((i) => `${i.title} ${i.category ?? ""}`).join(" ").toLowerCase();
  const counts = VERTICALS.map(([id, , re]) => ({ id, n: (text.match(new RegExp(re.source, "g")) ?? []).length })).filter((v) => v.n > 0).sort((a, b) => b.n - a.n);
  const brands = new Set(input.items.map((i) => (i.brand ?? "").trim().toLowerCase()).filter(Boolean));
  const own = brands.size === 1;
  const primary = !input.items.length ? null : own ? "d2c_brand" : brands.size > 3 ? "retailer" : "retailer";
  const verticals = counts.slice(0, 2).map((v) => v.id);
  const label = (id: string) => VERTICALS.find((v) => v[0] === id)?.[1] ?? id;
  const why = !input.items.length ? "No products read yet"
    : `${input.items.length} product${input.items.length === 1 ? "" : "s"}${own ? `, one brand (${[...brands][0]})` : brands.size ? `, ${brands.size} brands` : ""}${verticals.length ? ` · mostly ${verticals.map(label).join(" and ")}` : ""}`;
  return { primary, also: [], verticals, why, source: input.source, confidence: !input.items.length ? "low" : brands.size ? "medium" : "low" };
}

/** A partner's likely family from its own website text. Deterministic; the partner confirms or changes it. */
export function proposePartner(input: { text: string; source: string }): ProfileProposal & { kind: string } {
  const t = input.text.toLowerCase();
  const scored = PARTNER_FAMILIES.map((f) => ({ f, n: (t.match(new RegExp(f.words.source, "g")) ?? []).length })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
  const top = scored[0];
  if (!top) return { primary: null, also: [], verticals: [], why: "Nothing on the page said what kind of organisation this is", source: input.source, confidence: "low", kind: "other" };
  const also = scored.slice(1, 3).filter((x) => x.n >= Math.max(2, top.n / 2)).map((x) => x.f.id);
  return { primary: top.f.id, also, verticals: [], why: `Your page mentions ${top.f.label.toLowerCase()} words ${top.n} time${top.n === 1 ? "" : "s"}`, source: input.source,
    confidence: top.n >= 5 ? "high" : top.n >= 2 ? "medium" : "low", kind: top.f.kind };
}

/** Cleans a profile sent by a browser: only known ids, at most a few of each. */
export function cleanProfile(side: Side, v: unknown): OrgProfile | undefined {
  if (!v || typeof v !== "object" || Array.isArray(v)) return undefined;
  const o = v as Record<string, unknown>;
  const models: readonly string[] = side === "merchant" ? MERCHANT_MODELS.map((m) => m.id) : PARTNER_FAMILIES.map((f) => f.id);
  const verts: readonly string[] = VERTICALS.map((x) => x[0]);
  const goals: readonly string[] = (side === "merchant" ? MERCHANT_GOALS : PARTNER_GOALS).map((g) => g[0]);
  const roles: readonly string[] = NETWORK_ROLES.map((r) => r[0]);
  const list = (x: unknown, ok: readonly string[], n: number) => (Array.isArray(x) ? [...new Set(x.filter((y): y is string => typeof y === "string" && ok.includes(y)))].slice(0, n) : []);
  const primary = typeof o.primary === "string" && models.includes(o.primary) ? o.primary : null;
  return { primary, also: list(o.also, models, 6).filter((x) => x !== primary), verticals: list(o.verticals, verts, 6), goals: list(o.goals, goals, 3), roles: list(o.roles, roles, 8) };
}

/** The labels a screen shows for a profile id. */
export function profileLabel(id: string): string {
  return (MERCHANT_MODELS.find((m) => m.id === id)?.label ?? PARTNER_FAMILIES.find((f) => f.id === id)?.label ?? VERTICALS.find((v) => v[0] === id)?.[1] ?? id);
}

/** Everything a browser needs to draw the pickers, as plain JSON (no regular expressions). */
export function taxonomy(side: Side) {
  const uc = (u: UseCase<unknown>) => ({ id: u.id, title: u.title, line: u.line, profiles: u.profiles, goals: u.goals, backend: u.backend });
  return side === "merchant"
    ? { side, models: MERCHANT_MODELS.map(({ id, label, hint }) => ({ id, label, hint })), verticals: VERTICALS.map(([id, label]) => ({ id, label })), goals: MERCHANT_GOALS.map(([id, label, hint]) => ({ id, label, hint })), useCases: MERCHANT_USE_CASES.map((u) => uc(u as UseCase<unknown>)) }
    : { side, models: PARTNER_FAMILIES.map(({ id, label, kind }) => ({ id, label, hint: "", kind })), roles: NETWORK_ROLES.map(([id, label]) => ({ id, label })), goals: PARTNER_GOALS.map(([id, label, hint]) => ({ id, label, hint })), useCases: PARTNER_USE_CASES.map((u) => uc(u as UseCase<unknown>)) };
}
