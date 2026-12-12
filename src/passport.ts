
/**
 * The store passport on a Mini-Store card: facts FOYU checked, each one plain. Nothing in it is a score a store
 * can buy (G5); empty facts say so rather than guess.
 */
export interface StorePassport {
  /** The owner proved they control the website (file or meta tag). */
  websiteProven: boolean;
  /** Delivery and returns terms signed by the owner. */
  termsSigned: boolean;
  /** FOYU Verify on up to 20 products: how many had enough price history, and how many are above the store's usual price. Null when none could be checked. */
  prices: { checked: number; aboveUsual: number } | null;
  /** FOYU Promise: keep rate once at least five promises settled; null before that. */
  promise: { keepRate: number | null; settled: number };
  /** The store's A2A agent card is signed with FOYU's card key. */
  signedAgent: boolean;
  /** The store's agent can bargain: terms signed, agent orders on and a discount cap above zero. */
  bargains: boolean;
  /** Fact sheet completeness out of five (facts.ts) and what is still missing. */
  facts?: { score: number; of: 5; missing: string[] };
  /** Shoppers' one-tap answers after delivery, last 90 days: how many answered, how many said it arrived as described. */
  arrivals?: { answered: number; arrived: number };
}
