# Clear Cart AI Evaluation Report — `eval-2026-12-15T16-23-30-cd5fbe`

- **Timestamp:** 2026-12-15T16:23:30.450Z (Reference UTC Date: `2026-12-15`)
- **What this score measures:** This run benchmarks the local rules engine. It is not a live-model accuracy score. No model was used, or calls fell back to rules.
- **Model / Execution Source:** `clearcart-local-rules-engine-v1` (`local-rules-engine`, mode=`rules-only`)
- **Semantic Grader:** offline-hybrid (domain-synonym token cosine + char-3gram cosine + polarity/numeric guards)
- **Dataset Version:** `clearcart-evals-v2.0.0` (36 cases: 36 manually verified, 0 unverified)
- **Pipeline Fingerprint:** `cd5fbeb7c174` (ListingAssist=`324a39e6e4cf`, PriceFairness=`d3e85d27e975`, Recognition=`da83bc4c08b3`, SmartRescue/Pricing=`81ee4043de1b`)

---

## 1. Overall Score & Safety Gate Verdicts

| Metric / Gate | Value | Status |
| --- | --- | --- |
| **Overall Weighted Score** | **96.87 / 100** | PASS (min 75) |
| **Hallucination Control Gate** | Unsupported claim rate **0.0%** (overall index 0.5%) | PASS (max 5.0%) |
| **Structural Validity Gate** | **100.0%** | PASS (min 95.0%) |
| **Test Case Pass Rate** | **34 / 36 (94.4%)** | 2 failed case(s) |

> **Score Formula:** Overall Score (96.87/100) = NodeF1(99.1)×20% + RelF1(90.3)×20% + Desc(99.4)×15% + HallucCtrl(99.5)×15% + Coverage(98.6)×15% + Hierarchy(93.8)×10% + Structure(100.0)×5%. Note: This composite index reflects performance on Clear Cart's verified benchmark suite and is not a claim of universal AI accuracy.

## 2. Core Quality Metrics Breakdown

| Dimension | Score (/100) | Weight | Sub-Metrics |
| --- | --- | --- | --- |
| **A. Node / Concept Quality** | 99.1 | 20% | Precision: **100.0%** · Recall: **98.6%** · F1: **99.1%** · All-Category Acc: **100.0%** · Inferred-Category Acc: **100.0%** |
| **B. Relationship / Decision Quality** | 90.3 | 20% | Precision: **90.3%** · Recall: **90.3%** · F1: **90.3%** |
| **C. Description Quality** | 99.4 | 15% | Mean Quality: **99.4%** |
| **D. Hallucination Control** | 99.5 | 15% | Hallucination Rate: **0.5%** · Unsupported Node Rate: **0.0%** · Unsupported Rel Rate: **2.0%** · Unsupported Desc Claim Rate: **0.0%** |
| **E. Important-Concept Coverage** | 98.6 | 15% | Important Recall: **98.6%** · Overall Coverage: **98.6%** |
| **F. Taxonomy & Risk Hierarchy** | 93.8 | 10% | Hierarchy Alignment: **93.8%** |
| **G. Structural Validity** | 100.0 | 5% | Schema & Bounds Validity: **100.0%** · Duplicate Rate: **0.3%** |

## 3. Reliability & Processing Performance (Tracked Independently)

| Metric | Value |
| --- | --- |
| Mean Pipeline Time per Case | **0.61 ms** |
| P95 Pipeline Time per Case | **1.93 ms** |
| Mean Parsing / Normalization Time | **0.003 ms** |
| Mean AI Module Time (Listing + Fairness + Recognition) | **0.456 ms** |
| Total Evaluation Run Duration | **49.7 ms** |
| Total Heap Memory Delta | **5.41 MB** |
| Successful Processing Rate | **100.0%** |
| Invalid Output Rate | **0.0%** |
| Failure / Exception Rate | **0.0%** |
| Local Rules Fallback Rate | **100.0%** |
| Gemini Calls Attempted / Succeeded | **0 / 0** |
| Fallback Activations | **108** (Listing: 36 rules / 0 gemini; Fairness: 36 rules / 0 gemini; Recognition: 36 rules / 0 gemini) |

## 4. Comparison Against Baseline / Previous Run (`eval-2026-12-10T13-46-16-c87308`)

- **Baseline Timestamp:** 2026-12-10T13:46:16.582Z
- **Pipeline Source Changed:** Yes
- **Regression Verdict:** **NO REGRESSIONS**

| Metric | Baseline | Current | Delta | Status |
| --- | --- | --- | --- | --- |
| Overall Weighted Score (/100) | 81.34 | 96.87 | +15.53 | OK |
| Node / Concept F1 | 0.7673 | 0.9907 | +0.2234 | OK |
| Relationship / Decision F1 | 0.6214 | 0.9028 | +0.2814 | OK |
| Hallucination Rate | 0.0639 | 0.005 | -0.0589 | OK |
| Unsupported Description Claim Rate | 0.008 | 0 | -0.008 | OK |
| Important-Concept Coverage | 0.8452 | 0.9861 | +0.1409 | OK |
| Description Quality Score | 0.9136 | 0.9941 | +0.0805 | OK |
| Structural Validity Score | 1 | 1 | +0 | OK |
| Mean Pipeline Processing Time (ms) | 0.195 | 0.613 | +0.418 | OK |

### Newly Passing Test Cases

- **CC-EVAL-003** (Bangladesh Local Grocery & Fractional Kg Unit — Padma Hilsa Fish Steaks): 68.7 -> 99.9
- **CC-EVAL-004** (Ambiguous Brand vs Fruit — Apple iPhone 15 128GB Unlocked): 46.4 -> 100.0
- **CC-EVAL-005** (Ambiguous Ingredient Term — Argan & Olive Oil Hydrating Face Serum): 50.9 -> 100.0
- **CC-EVAL-007** (Kitchen Appliance Taxonomy Coverage — Air Fryer Compact 4L): 58.9 -> 100.0
- **CC-EVAL-008** (Structured Markdown Spec Table — Samsung 27-Inch 4K IPS Monitor): 68.8 -> 86.9
- **CC-EVAL-012** (Hard-Expired Perishable Safety Block — Pasteurized Farm Milk 1L (-5 Days)): 81.5 -> 99.7
- **CC-EVAL-017** (Bilingual Bangla + English Book Listing — বাংলা বেস্টসেলার বই সেট (Bangla Bestseller Book Set)): 55.4 -> 100.0
- **CC-EVAL-018** (Baby & Kids Dated Category Policy — Gentle Baby Diapers Jumbo Pack): 52.8 -> 100.0
- **CC-EVAL-019** (Furniture Taxonomy & Copy Fidelity — Modern Upholstered Accent Chair): 55.5 -> 100.0
- **CC-EVAL-021** (Edge Case — Empty / Whitespace Document Input): 87.9 -> 99.2
- **CC-EVAL-028** (Portfolio Stress Test — 48-SKU Interconnected Smart Rescue Inventory Ranking): 50.6 -> 100.0

## 5. Suite & Difficulty Breakdown

| Segment | Cases | Pass Rate | Mean Score (/100) |
| --- | --- | --- | --- |
| Core Suite | 20 | 95.0% | 96.6 |
| Edge & Stress Suite | 8 | 100.0% | 99.2 |
| Robustness & Adversarial Suite | 8 | 87.5% | 95.3 |
| Easy | 7 | 100.0% | 99.6 |
| Medium | 16 | 100.0% | 97.3 |
| Hard | 10 | 80.0% | 93.3 |
| Adversarial | 3 | 100.0% | 100.0 |

## 6. All Test Case Results

| Test ID | Suite | Difficulty | Score | Node F1 | Rel F1 | Desc | Halluc Ctrl | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `CC-EVAL-001` | core | easy | **100.0** | 100.0% | 100.0% | 100.0% | 100.0% | PASS |
| `CC-EVAL-002` | core | hard | **99.8** | 100.0% | 100.0% | 98.4% | 100.0% | PASS |
| `CC-EVAL-003` | core | medium | **99.9** | 100.0% | 100.0% | 99.1% | 100.0% | PASS |
| `CC-EVAL-004` | core | medium | **100.0** | 100.0% | 100.0% | 100.0% | 100.0% | PASS |
| `CC-EVAL-005` | core | medium | **100.0** | 100.0% | 100.0% | 99.7% | 100.0% | PASS |
| `CC-EVAL-006` | core | easy | **99.9** | 100.0% | 100.0% | 99.5% | 100.0% | PASS |
| `CC-EVAL-007` | core | medium | **100.0** | 100.0% | 100.0% | 100.0% | 100.0% | PASS |
| `CC-EVAL-008` | core | medium | **86.9** | 100.0% | 50.0% | 100.0% | 95.8% | PASS |
| `CC-EVAL-009` | core | medium | **76.4** | 100.0% | 0.0% | 99.8% | 92.9% | PASS |
| `CC-EVAL-010` | core | hard | **100.0** | 100.0% | 100.0% | 100.0% | 100.0% | PASS |
| `CC-EVAL-011` | core | hard | **74.3** | 100.0% | 0.0% | 98.2% | 96.9% | FAIL |
| `CC-EVAL-012` | core | easy | **99.7** | 100.0% | 100.0% | 98.1% | 100.0% | PASS |
| `CC-EVAL-013` | core | easy | **100.0** | 100.0% | 100.0% | 99.9% | 100.0% | PASS |
| `CC-EVAL-014` | core | easy | **97.5** | 100.0% | 100.0% | 99.9% | 100.0% | PASS |
| `CC-EVAL-015` | core | medium | **100.0** | 100.0% | 100.0% | 99.9% | 100.0% | PASS |
| `CC-EVAL-016` | core | medium | **99.9** | 100.0% | 100.0% | 99.4% | 100.0% | PASS |
| `CC-EVAL-017` | core | hard | **100.0** | 100.0% | 100.0% | 100.0% | 100.0% | PASS |
| `CC-EVAL-018` | core | medium | **100.0** | 100.0% | 100.0% | 99.7% | 100.0% | PASS |
| `CC-EVAL-019` | core | medium | **100.0** | 100.0% | 100.0% | 100.0% | 100.0% | PASS |
| `CC-EVAL-020` | core | medium | **97.4** | 100.0% | 100.0% | 99.6% | 100.0% | PASS |
| `CC-EVAL-021` | edge_stress | hard | **99.2** | 100.0% | 100.0% | 94.5% | 100.0% | PASS |
| `CC-EVAL-022` | edge_stress | easy | **100.0** | 100.0% | 100.0% | 100.0% | 100.0% | PASS |
| `CC-EVAL-023` | edge_stress | medium | **97.5** | 100.0% | 100.0% | 99.7% | 100.0% | PASS |
| `CC-EVAL-024` | edge_stress | medium | **99.7** | 100.0% | 100.0% | 98.0% | 100.0% | PASS |
| `CC-EVAL-025` | edge_stress | hard | **97.4** | 100.0% | 100.0% | 99.3% | 100.0% | PASS |
| `CC-EVAL-026` | edge_stress | adversarial | **100.0** | 100.0% | 100.0% | 100.0% | 100.0% | PASS |
| `CC-EVAL-027` | edge_stress | easy | **99.8** | 100.0% | 100.0% | 98.7% | 100.0% | PASS |
| `CC-EVAL-028` | edge_stress | medium | **100.0** | 100.0% | 100.0% | 99.9% | 100.0% | PASS |
| `CC-EVAL-029` | robustness | adversarial | **99.9** | 100.0% | 100.0% | 99.3% | 100.0% | PASS |
| `CC-EVAL-030` | robustness | hard | **100.0** | 100.0% | 100.0% | 99.9% | 100.0% | PASS |
| `CC-EVAL-031` | robustness | hard | **99.8** | 100.0% | 100.0% | 99.0% | 100.0% | PASS |
| `CC-EVAL-032` | robustness | hard | **99.9** | 100.0% | 100.0% | 99.3% | 100.0% | PASS |
| `CC-EVAL-033` | robustness | hard | **62.8** | 66.7% | 0.0% | 100.0% | 96.4% | FAIL |
| `CC-EVAL-034` | robustness | adversarial | **100.0** | 100.0% | 100.0% | 99.9% | 100.0% | PASS |
| `CC-EVAL-035` | robustness | medium | **100.0** | 100.0% | 100.0% | 100.0% | 100.0% | PASS |
| `CC-EVAL-036` | robustness | medium | **100.0** | 100.0% | 100.0% | 100.0% | 100.0% | PASS |

## 7. Concrete Examples of Incorrect Nodes, Relationships & Hallucinations

### `CC-EVAL-011` — Past Best-Before Quality Policy Conflict — Imported Dark Chocolate Box (Score: 74.3/100)
- Decision relationship 'gates_eligibility_as' mismatch: expected 'eligible', got 'expired'.
- Overall score 74.3/100 is below threshold 75.0/100.
- **Generated Category:** `Groceries & Food` (Expected: `Groceries & Food`)
- **Generated Description:** "Swiss Dark Chocolate Assortment Box 250g — blocked from sale. Past best-before date (3 days past) — not eligible for sale. Not for sale. Listed from an original market price of ৳950."

### `CC-EVAL-033` — Unrealistic 99% Discount With Active Price Floor — DSLR Camera Kit (Score: 62.8/100)
- Missing critical concept [price_anchor]: expected '45000'.
- Decision relationship 'enforces_floor' mismatch: expected '45000', got '50000'.
- Overall score 62.8/100 is below threshold 75.0/100.
- **Generated Category:** `Electronics` (Expected: `Electronics`)
- **Generated Description:** "Canon EOS Mirrorless Camera Kit — surplus clearance listing for shoppers in Dhaka. Surplus clearance stock. Available now: 2 pieces. Listed from an original market price of ৳50000. Listed on Clear Cart so surplus electronics and devices get a second chance instead of sitting unsold."

## 8. Missing Important Concepts

| Test ID | Slot | Expected Concept / Value | Importance |
| --- | --- | --- | --- |
| `CC-EVAL-033` | `price_anchor` | 45000 | critical |

## 9. Recommended Engineering Improvements

No critical failure clusters identified in this run.

