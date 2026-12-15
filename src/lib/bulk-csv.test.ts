import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseBulkSurplusCsv } from "./bulk-csv.ts";

describe("B2B bulk surplus CSV parser", () => {
  it("parses valid grocery and non-food rows and auto-prices blank clearance prices", () => {
    const nextWeek = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
    const csv = [
      "name,category,original_price,discounted_price,stock,stock_unit,expiry_date,date_type,description",
      `Miniket Rice 5kg,Groceries & Food,450,,12,piece,${nextWeek},best_before,Fresh surplus rice bag`,
      "Cotton Polo Shirt,Fashion & Clothing,800,480,15,piece,,,Overstock retail batch",
    ].join("\n");

    const rows = parseBulkSurplusCsv(csv);
    assert.equal(rows.length, 2);
    assert.equal(rows[0]?.valid, true);
    assert.ok((rows[0]?.discounted_price ?? 0) > 0 && (rows[0]?.discounted_price ?? 0) < 450);
    assert.equal(rows[1]?.valid, true);
    assert.equal(rows[1]?.discounted_price, 480);
  });

  it("blocks expired food rows safely during CSV preview", () => {
    const csv = "Expired Milk 1L,Groceries & Food,120,60,5,piece,2020-01-01,use_by,Old batch";
    const rows = parseBulkSurplusCsv(csv);
    assert.equal(rows.length, 1);
    assert.equal(rows[0]?.valid, false);
    assert.ok(rows[0]?.error);
  });
});
