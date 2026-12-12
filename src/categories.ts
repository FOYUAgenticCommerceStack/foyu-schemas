// FOYU's product categories for native Mini-Store set-up (7 Dec 2026).
//
// A merchant with no shop system picks a category from this list, or types their own. The names follow the top
// levels of the public Google product taxonomy, so shopper agents and feeds that already know that taxonomy read
// them without a mapping. A category is data for search and the product card; it never feeds ranking (G5).

export interface CategoryGroup {
  /** The top-level name, e.g. "Food, Beverages & Tobacco". */
  name: string;
  /** Common second-level names inside it. The merchant may still type another. */
  children: string[];
}

export const CATEGORY_TREE: readonly CategoryGroup[] = [
  { name: "Apparel & Accessories", children: ["Clothing", "Shoes", "Bags", "Jewellery", "Watches", "Hats", "Belts", "Sunglasses"] },
  { name: "Health & Beauty", children: ["Skin care", "Hair care", "Make-up", "Fragrance", "Personal care", "Vitamins & supplements", "Medical supplies"] },
  { name: "Food, Beverages & Tobacco", children: ["Coffee", "Tea", "Snacks", "Pantry", "Oils & vinegars", "Fresh produce", "Bakery", "Drinks", "Alcoholic drinks"] },
  { name: "Home & Garden", children: ["Kitchen & dining", "Furniture", "Decor", "Bedding & bath", "Household supplies", "Garden", "Lighting"] },
  { name: "Electronics", children: ["Phones & accessories", "Computers", "Audio", "Cameras", "Smart home", "Cables & chargers"] },
  { name: "Baby & Toddler", children: ["Feeding", "Nappies", "Baby clothing", "Toys for babies", "Strollers & car seats"] },
  { name: "Toys & Games", children: ["Toys", "Board games", "Puzzles", "Outdoor play"] },
  { name: "Sporting Goods", children: ["Fitness", "Outdoor & camping", "Cycling", "Water sports", "Team sports"] },
  { name: "Animals & Pet Supplies", children: ["Dog", "Cat", "Fish", "Small animals", "Pet food"] },
  { name: "Arts & Entertainment", children: ["Craft supplies", "Musical instruments", "Party supplies", "Collectibles"] },
  { name: "Media", children: ["Books", "Music", "Films", "Magazines"] },
  { name: "Office Supplies", children: ["Stationery", "Paper", "Office furniture", "Printing"] },
  { name: "Hardware", children: ["Tools", "Building materials", "Plumbing", "Electrical"] },
  { name: "Vehicles & Parts", children: ["Car parts", "Car care", "Motorcycle parts", "Bicycle parts"] },
  { name: "Luggage & Bags", children: ["Suitcases", "Backpacks", "Travel accessories"] },
  { name: "Business & Industrial", children: ["Packaging", "Food service", "Safety", "Retail supplies"] },
  { name: "Services", children: ["Classes", "Repairs", "Gift cards", "Bookings"] },
];

/** Every category as "Top > Child", plus each top level on its own. */
export const CATEGORY_PATHS: readonly string[] = CATEGORY_TREE.flatMap((g) => [g.name, ...g.children.map((c) => `${g.name} > ${c}`)]);

/** True when a category is one of FOYU's, written exactly as in CATEGORY_PATHS. */
export const isFoyuCategory = (c: string): boolean => CATEGORY_PATHS.includes(c);
