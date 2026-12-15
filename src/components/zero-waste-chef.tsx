"use client";

import { suggestZeroWasteRecipes } from "@/lib/zero-waste-chef";
import { useCart } from "./cart-provider";

export function ZeroWasteChef() {
  const { items } = useCart();
  const recipes = suggestZeroWasteRecipes(
    items.flatMap((item) =>
      item.product ? [{ name: item.product.name, category: item.product.category }] : [],
    ),
  );
  if (recipes.length === 0) return null;

  return (
    <section className="chef-card" aria-label="Zero-Waste Chef recipe ideas">
      <p className="eyebrow">Zero-Waste Chef</p>
      <h3>Cook what you rescued</h3>
      <div className="chef-grid">
        {recipes.map((r) => (
          <details key={r.id} className="chef-recipe">
            <summary>
              <strong>{r.title}</strong> · {r.minutes} min
            </summary>
            <p>
              <small>Uses: {r.uses.join(", ")}</small>
            </p>
            <ol>
              {r.steps.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
            <small>Tip: {r.tip}</small>
          </details>
        ))}
      </div>
    </section>
  );
}
