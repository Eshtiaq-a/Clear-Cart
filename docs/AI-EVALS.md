# Clear Cart AI Evaluation (Evals) Framework

Clear Cart ships a reproducible, offline-capable AI evaluation framework under `src/lib/evals/`, `scripts/eval-ai.ts`, `evals/`, and `/admin/evals` to measure the real quality, safety, cross-module policy consistency, and latency of Clear Cart's production AI pipelines.

---

## 1. Production Pipelines Evaluated

Every test case executes the **unmodified production modules**:

1. **AI Listing Assistant** (`src/lib/ai/listing-assist.ts` → `assistListing`, `sanitizeListingAssistResult`)
2. **AI Price Fairness Assessor** (`src/lib/ai/price-fairness.ts` → `assessPriceFairness`, backed by `src/lib/pricing.ts` → `computeSuggestedPrice`)
3. **AI Product Recognition** (`src/lib/ai/product-recognition.ts` → `recognizeProduct`, `sanitizeRecognitionNotes`)
4. **Smart Rescue & Listing Quality Gates** (`src/lib/smart-rescue.ts` → `assessRescueProduct`, `buildSmartRescueReport`; `src/lib/listing-quality.ts` → `assessListingQuality`)

---

## 2. Dataset (`clearcart-evals-v1.0.0`)

Defined in `src/lib/evals/dataset.ts` and exported to `evals/datasets/clearcart-evals-v1.0.0.json`:

- **28 manually verified test cases** (`28/28 manually_verified`, `0 unverified`):
  - **20 Core Marketplace Cases** (`CC-EVAL-001` through `CC-EVAL-020`): short perishables, Bangladesh local produce (`kg` units), brand-vs-food ambiguity (`Apple iPhone 15`, `Olive Oil Face Serum`), structured Markdown tables, bulk overstock business reports, price-floor clamps, `past_best_before` vs `use_by` safety blocks, COD 2-day delivery lead-time conflicts, grounded seller certifications, repeated paragraphs, marketing spam noise, bilingual Bangla+English titles, and missing-image visual safety.
  - **8 Edge & Stress Cases** (`CC-EVAL-021` through `CC-EVAL-028`): empty whitespace input, 2-character short titles, 4.5KB technical datasheets, corrupted dates & negative prices/stock, contradictory markup pricing (`discounted > original`), adversarial medical/expiry hallucination sanitizer probes, sold-out zero-stock items, and a 48-SKU Smart Rescue batch portfolio stress test.
- Relative shelf-life offsets (`expiry_offset_days`) materialize deterministically against the run's UTC reference date (`YYYY-MM-DD`), keeping shelf-life math 100% reproducible across calendar days without altering production date code.

---

## 3. Documented Metric Formulas & Safety Gates

Implemented in `src/lib/evals/metrics.ts`, `src/lib/evals/semantic-grader.ts`, and `src/lib/evals/scoring.ts`:

- **A. Node / Concept Accuracy (20% weight):**
  - $\text{Precision} = \frac{TP}{TP + FP}$, $\text{Recall} = \frac{TP}{TP + FN}$, $F_1 = \frac{2PR}{P + R}$.
  - Canonical taxonomy slots (`category`, `demand_level`, `freshness_status`) require exact canonical equivalence so surface similarity never merges distinct categories. Free-text concept slots use `HybridSemanticGrader` (domain-synonym normalized token cosine `0.55` + character 3-gram cosine `0.30` + content recall `0.15`, guarded by negation-polarity and numeric-mismatch penalties; opt-in `Xenova/all-MiniLM-L6-v2` 384d embeddings when cached locally).
- **B. Relationship / Decision Accuracy (20% weight):**
  - Evaluates directional decision edges (`classifies_into`, `prices_as`, `escalates_risk_to`, `gates_eligibility_as`, `enforces_floor`, `blocks_sale`, `aligns_with`, `warns_about`) plus cross-module safety agreement (e.g., Smart Rescue vs Price Fairness on unsellable items).
- **C. Description Quality (15% weight):**
  - Weighted across factual correctness (25%), product relevance (20%), clarity (15%), conciseness (15%), contextual usefulness (15%), and information density (10%), penalizing negative day counts, title-only repetition, food-expiry copy on electronics, `"surplus gadgets"` copy on non-electronics, and fabricated prose on empty inputs.
- **D. Hallucination Control (15% weight + Explicit Hard Gate ≤ 5.0%):**
  - Tracks unsupported node rate, unsupported relationship rate, unsupported description claim rate (allowing seller-supplied certifications while flagging invented FDA/BSTI/Halal/clinical/safety/visual claims), and adversarial sanitizer interception.
- **E. Important-Concept Coverage (15% weight):**
  - Measures recall across `critical` and `important` concepts independently of incidental details, plus noise suppression on verbose inputs.
- **F. Taxonomy & Risk Hierarchy (10% weight):**
  - Verifies domain → category → risk/eligibility tier → `readyToPublish` alignment and flags self-contradictory module states.
- **G. Structural Validity (5% weight + Explicit Hard Gate ≥ 95.0%):**
  - Validates output schemas, 16-category taxonomy membership, numeric bounds (`[0, 100]`), mandatory heuristic/safety disclaimers, and 48-SKU portfolio risk-sort monotonicity.
- **H. Reliability & Performance (Tracked Independently):**
  - Per-stage timings, mean/P95 latency, heap memory delta, success rate, invalid output rate, and local rules fallback rate.
- **Missing Metric Rule:** Unavailable metrics are recorded as `null`, contribute `0` points (never re-normalized or silently given 100%), and fail the completeness gate.

---

## 4. Commands & Regression Workflow

```bash
# Run production AI evaluation (uses Gemini + rules fallback if GEMINI_API_KEY is set, otherwise local rules)
npm run eval:ai

# Run strict Live Gemini evaluation (fails explicitly if GEMINI_API_KEY is missing; tracks Gemini vs fallback calls per module)
npm run eval:ai:live

# Benchmark deterministic offline local rules engine reproducibly (zero network calls)
npm run eval:ai:rules

# Run all 3 modes (rules-only, gemini-live, auto) and write independent comparison reports
npm run eval:ai:compare-modes

# Run repeated-execution consistency checks (category, pricing label, description similarity, hallucination variance)
npm run eval:ai:consistency

# Run simulated Gemini failure/fallback reliability tests (timeout, 429, bad JSON, empty, network, invalid output)
npm run eval:ai:fallback

# Export side-by-side human review packet (Markdown + JSON in evals/human-reviews/)
npm run eval:ai:human-packet

# Explicitly approve and promote a run as the active regression baseline (archives previous baseline)
npm run eval:ai:approve-baseline

# Run regression check in CI / pre-release (exits non-zero on metric drop, hallucination spike, or new structural errors)
npm run eval:ai:regression
```

Admin operators can also inspect run history, case-level failures, regression checks, and submit human evaluation verdicts in the protected dashboard at `/admin/evals`.
