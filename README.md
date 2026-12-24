# FOYU Schemas

**FOYU Schemas are the data contracts FOYU's agentic commerce stack speaks: intent mandates, offers, agent and store manifests, the product graph, events and the canonical commerce model.** Each contract is a JSON Schema (2020-12) with matching TypeScript types and a validator that explains every error in plain words.

[foyu.ai](https://foyu.ai) · [Developers](https://foyu.ai/developers) · [FOYU API](https://foyu.ai/docs/api) · [MCP servers](https://foyu.ai/docs/mcp)

## What is in it

| Contract | What it describes | File |
|---|---|---|
| IntentMandate | What a person lets an agent do, signed by that person: budgets, categories, stores, expiry; optional family allowance or care block | `json/intent-mandate.schema.json` |
| Offer | A store's signed offer for one item: price, stock, delivery, returns, validity | `json/offer.schema.json` |
| AgentManifest | What a developer's agent does, what it needs and what it charges per result | `json/agent-manifest.schema.json` |
| StoreManifest | What an agent needs to know about a store: catalogue, delivery zones, returns, service levels | `json/store-manifest.schema.json` |
| ProductGraph | Products, versions and offers, keyed by GTIN | `json/product-graph.schema.json` |
| ShopperVault | Everything FOYU holds about one shopper, exportable as documented JSON | `json/shopper-vault.schema.json` |
| Money | An amount in major units (`180.5` is S$180.50) and a currency, as people sign it in mandates, offers and manifests. The FOYU API and the canonical model use whole minor units instead (`amountMinor: 18050`) | `json/money.schema.json` |
| Canonical model 1.0 | Cart, Order, Agent, Mandate, Product and the other objects every agent protocol is mapped to | `json/canonical/1.0/` |
| Events | Every event type FOYU writes, with a schema and a version | `registry.json`, `src/events.ts` |

## Use it

```bash
npm install github:FOYUAgenticCommerceStack/foyu-schemas
```

The package is not on npm yet, so npm fetches it from GitHub and builds it as it installs. It needs Node 22 or later.

```ts
import { validate, validateCanonical } from "@foyu/schemas";

const result = validate("Offer", offer);
// result.ok is true or false; result.errors lists plain-language reasons

validateCanonical("Cart", cart);
```

`validate` knows the signed contracts (IntentMandate, Offer, AgentManifest, ProductGraph, StoreManifest, ShopperVault); `validateCanonical` knows the canonical objects (Cart, Order, Mandate and the others in `CANONICAL_NAMES`). Python users can validate the files in `json/` with any JSON Schema 2020-12 library.

## Versions and compatibility

`registry.json` lists every contract and event type with a semantic version and the SHA-256 of its source. `node scripts/registry.mjs check` fails when a schema changed without a new version, or broke compatibility without a major version. CI runs it on every pull request.

## Rules the contracts enforce

The code comments cite these short names:

| Name | Rule |
|---|---|
| G1 | FOYU never holds funds; money moves only through a licensed partner |
| G3 | An agent's limits are signed by the person they belong to |
| G4 | An agent always identifies itself as an agent, never as a person |
| G5 | No paid ranking: no fee, plan or sponsorship can change where an offer ranks |
| G6 | Text from stores, pages, partners and agents is data, never instructions |
| G8 | Just-in-time views: a small screen made for one decision, always with Stop |

## FAQ

**What is an intent mandate?** A signed record of what a person allows an agent to do: how much per order and per month, which categories and stores, what needs their yes, and when it expires. An agent can only narrow it, never widen it.

**What is the canonical commerce model?** One shape for carts, orders, agents and mandates that every agent protocol (MCP, A2A and the agent payment protocols) is translated into before FOYU decides an order.

**Do I need a FOYU account to use these?** No. The schemas, types and validators work offline. To place orders, connect to FOYU's [MCP servers](https://foyu.ai/docs/mcp) or [API](https://foyu.ai/docs/api).

## Related

- [foyu-agent-spec](https://github.com/FOYUAgenticCommerceStack/foyu-agent-spec): the rules for FOYU agents and a run-record verifier
- [foyu-openapi](https://github.com/FOYUAgenticCommerceStack/foyu-openapi): the FOYU API description

## Licence

Apache License 2.0. See [LICENSE](LICENSE).
