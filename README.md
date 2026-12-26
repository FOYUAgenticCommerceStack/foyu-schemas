# FOYU Schemas

**FOYU Schemas are the data contracts FOYU's agentic commerce stack speaks: intent mandates, offers, agent and store manifests, the product graph, events and the canonical commerce model.** Each contract is a JSON Schema (2020-12) with matching TypeScript types and a validator that explains every error in plain words.

[foyu.ai](https://foyu.ai) · [Developers](https://foyu.ai/developers) · [FOYU API](https://foyu.ai/docs/api) · [MCP servers](https://foyu.ai/docs/mcp)

## What is in it

| Contract | What it describes | File |
|---|---|---|
| IntentMandate | What a person lets an agent do, signed by that person: budgets, categories, stores, expiry; optional family allowance or care block | `json/intent-mandate.schema.json` |
| Offer | A store's signed offer for one item: price, stock, delivery, returns, validity | `json/offer.schema.json` |
| AgentManifest | The one format that describes an agent to FOYU: what it does, which data it asks for, what it returns and what it charges per result. The live manifest check and the submit route run this schema | `json/agent-manifest.schema.json` |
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

const manifest = validate("AgentManifest", { name: "price-watcher", actions: ["watch_price"], result: { type: "alert" } });
console.log(manifest.ok); // true

const cart = validateCanonical("Cart", { id: "cart_1" });
console.log(cart.ok, cart.errors); // false, and what is missing, in plain words
```

`validate` knows the signed contracts (IntentMandate, Offer, AgentManifest, ProductGraph, StoreManifest, ShopperVault); `validateCanonical` knows the canonical objects (Cart, Order, Mandate and the others in `CANONICAL_NAMES`).

In Python, any JSON Schema 2020-12 library reads the files in `json/`. Some contracts point to `money.schema.json`, so
register that file first:

```python
# git clone https://github.com/FOYUAgenticCommerceStack/foyu-schemas && cd foyu-schemas
# pip install jsonschema
import json
from pathlib import Path

from jsonschema import Draft202012Validator
from referencing import Registry, Resource

load = lambda name: json.loads(Path("json", name).read_text(encoding="utf-8"))
money = load("money.schema.json")
registry = Registry().with_resource(money["$id"], Resource.from_contents(money))

manifest = json.loads(Path("examples/agent-manifest.json").read_text(encoding="utf-8"))
validator = Draft202012Validator(load("agent-manifest.schema.json"), registry=registry)
print([error.message for error in validator.iter_errors(manifest)])  # []
```

For an agent manifest, `agentManifestProblems` says what to write in each field that is wrong, in the words the live check uses:

```ts
import { agentManifestProblems } from "@foyu/schemas";

agentManifestProblems({ name: "price-watcher", actions: ["watch_price"], result: { type: "alert" } });
// []

agentManifestProblems({ name: "price-watcher", actions: ["place_order"], result: { type: "Order" } });
// ["requires_limits: must be true for an agent with the place_order action, so a person's limits are checked at run time"]
```

Examples of both kinds of agent are in `examples/agent-manifest.json` (runs on FOYU's skills) and `examples/agent-manifest-own.json` (a developer's own agent).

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

- [foyu-agent-spec](https://github.com/FOYUAgenticCommerceStack/foyu-agent-spec): the rules for FOYU agents, the setup an agent runs with, and a run-record verifier
- [foyu-openapi](https://github.com/FOYUAgenticCommerceStack/foyu-openapi): the FOYU API description

## Licence

Apache License 2.0. See [LICENSE](LICENSE).
