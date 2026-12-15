import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applyFairnessResult, beginFairnessRequest, type FairnessView } from "./seller-fairness-state.ts";

describe("seller fairness generation", () => {
  it("drops a response from an older price, date, or category", () => {
    let view: FairnessView<string> = { generation: 0, result: "Pricing blocked · expired" };
    view = beginFairnessRequest(view);
    assert.equal(view.generation, 1);
    assert.equal(view.result, null);

    const stale = applyFairnessResult(view, 0, "Pricing blocked · expired");
    assert.equal(stale, view);
    assert.equal(stale.result, null);

    view = beginFairnessRequest(view);
    const cleared = applyFairnessResult(view, 1, "Pricing blocked · expired");
    assert.equal(cleared.result, null);

    const current = applyFairnessResult(view, 2, "fair");
    assert.equal(current.generation, 2);
    assert.equal(current.result, "fair");
  });
});
