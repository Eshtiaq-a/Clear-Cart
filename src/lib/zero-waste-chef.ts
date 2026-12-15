export type ChefIngredient = { name: string; category?: string | null };

export type ChefRecipe = {
  id: string;
  title: string;
  minutes: number;
  uses: string[];
  steps: string[];
  tip: string;
};

type RecipeTemplate = {
  id: string;
  title: string;
  minutes: number;
  needs: readonly string[][];
  steps: string[];
  tip: string;
};

const TEMPLATES: readonly RecipeTemplate[] = [
  {
    id: "yogurt-bread-parfait",
    title: "Yogurt & Toast Breakfast Parfait",
    minutes: 8,
    needs: [["yogurt", "doi", "dahi", "দই"], ["bread", "ruti", "রুটি"]],
    steps: [
      "Toast the bread slices until golden.",
      "Cube the toast and layer with chilled yogurt.",
      "Top with banana or honey if available.",
    ],
    tip: "Use the yogurt first; dairy has the shortest shelf life.",
  },
  {
    id: "egg-bread-toast",
    title: "Masala Egg French Toast",
    minutes: 12,
    needs: [["egg", "dim", "ডিম"], ["bread", "ruti", "রুটি"]],
    steps: [
      "Whisk eggs with salt, chili, and chopped onion.",
      "Dip bread slices and pan-fry on both sides.",
      "Serve hot with tea.",
    ],
    tip: "Day-old bread works best for soaking.",
  },
  {
    id: "rice-dal-khichuri",
    title: "One-Pot Rescue Khichuri",
    minutes: 30,
    needs: [["rice", "chal", "চাল"], ["dal", "lentil", "ডাল"]],
    steps: [
      "Rinse rice and lentils together.",
      "Cook with turmeric, salt, and a splash of oil.",
      "Finish with fried onion and a boiled egg.",
    ],
    tip: "Add any near-expiry vegetables to the pot.",
  },
  {
    id: "chicken-rice-bowl",
    title: "Spiced Chicken Rice Bowl",
    minutes: 35,
    needs: [["chicken", "murgi", "মুরগি"], ["rice", "chal", "চাল"]],
    steps: [
      "Marinate chicken with yogurt, ginger, and chili.",
      "Pan-cook until done, then serve over steamed rice.",
    ],
    tip: "Cook chicken the same day it is delivered.",
  },
  {
    id: "milk-tea-pudding",
    title: "Quick Milk Pudding",
    minutes: 20,
    needs: [["milk", "dudh", "দুধ"]],
    steps: [
      "Simmer milk with sugar and a pinch of cardamom.",
      "Thicken with a little flour or cornstarch, then chill.",
    ],
    tip: "Boil milk before use and consume within 24 hours.",
  },
  {
    id: "fruit-smoothie",
    title: "Rescue Fruit Smoothie",
    minutes: 5,
    needs: [["banana", "mango", "strawberr", "apple", "fruit", "ফল", "আম", "কলা"]],
    steps: [
      "Blend ripe fruit with milk or yogurt and ice.",
      "Sweeten lightly and serve immediately.",
    ],
    tip: "Overripe fruit is perfect for smoothies.",
  },
];

function matches(item: string, aliases: readonly string[]): boolean {
  const lower = item.toLowerCase();
  return aliases.some((a) => lower.includes(a.toLowerCase()));
}

/** Deterministic, zero-token recipe suggestions grounded in the shopper's cart. */
export function suggestZeroWasteRecipes(
  items: readonly ChefIngredient[],
  limit = 3,
): ChefRecipe[] {
  const foodNames = items
    .filter((i) => !i.category || i.category === "Groceries & Food")
    .map((i) => i.name);
  if (foodNames.length === 0) return [];

  const results: ChefRecipe[] = [];
  for (const tpl of TEMPLATES) {
    const used: string[] = [];
    let ok = true;
    for (const group of tpl.needs) {
      const hit = foodNames.find((n) => matches(n, group));
      if (!hit) {
        ok = false;
        break;
      }
      used.push(hit);
    }
    if (ok) {
      results.push({
        id: tpl.id,
        title: tpl.title,
        minutes: tpl.minutes,
        uses: used,
        steps: tpl.steps,
        tip: tpl.tip,
      });
    }
  }
  return results.slice(0, Math.max(1, limit));
}
