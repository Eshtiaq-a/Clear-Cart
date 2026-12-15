import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildLeaderboardFromOrders, maskDisplayAlias } from "./leaderboard.ts";

describe("Community Rescue Leaderboard & Privacy Masking", () => {
  it("masks shopper names to first name + initial with zero PII exposure", () => {
    assert.equal(maskDisplayAlias("Eshtiaq Ahmad", "abcd"), "Eshtiaq A.");
    assert.equal(maskDisplayAlias("Rahim", "abcd"), "Rahim");
    assert.equal(maskDisplayAlias("", "9f8e7d"), "Dhaka Rescuer #9F8E");
  });

  it("ranks completed orders by XP and excludes pending/cancelled orders", () => {
    const board = buildLeaderboardFromOrders([
      {
        id: "o1",
        user_id: "u1",
        delivery_name: "Nadia Rahman",
        status: "delivered",
        order_items: [
          {
            quantity: 6,
            products: { name: "Miniket Rice 5kg", category: "Groceries & Food", stock_unit: "piece" },
          },
        ],
      },
      {
        id: "o2",
        user_id: "u2",
        delivery_name: "Tanvir Hasan",
        status: "confirmed",
        order_items: [
          {
            quantity: 2,
            products: { name: "Greek Yogurt", category: "Groceries & Food", stock_unit: "piece" },
          },
        ],
      },
      {
        id: "o3",
        user_id: "u3",
        delivery_name: "Pending Buyer",
        status: "pending",
        order_items: [
          {
            quantity: 20,
            products: { name: "Bread", category: "Groceries & Food", stock_unit: "piece" },
          },
        ],
      },
    ]);

    assert.equal(board.length, 2);
    assert.equal(board[0]?.rankPosition, 1);
    assert.equal(board[0]?.alias, "Nadia R.");
    assert.ok((board[0]?.xp ?? 0) > (board[1]?.xp ?? 0));
  });
});
