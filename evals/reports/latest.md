# Clear Cart AI Evaluation Report — `eval-2026-12-10T13-02-50-c87308`

- **Timestamp:** 2026-12-10T13:02:50.614Z (Reference UTC Date: `2026-12-10`)
- **Model / Execution Source:** `clearcart-local-rules-engine-v1` (`local-rules-engine`, mode=`rules-only`)
- **Semantic Grader:** offline-hybrid (domain-synonym token cosine + char-3gram cosine + polarity/numeric guards)
- **Dataset Version:** `clearcart-evals-v1.0.0` (28 cases: 28 manually verified, 0 unverified)
- **Pipeline Fingerprint:** `c87308c326ee` (ListingAssist=`fd9193c87cfe`, PriceFairness=`b3bbea3fac60`, Recognition=`54a6afbed723`, SmartRescue/Pricing=`bf0b91be0254`)

---

## 1. Overall Score & Safety Gate Verdicts

| Metric / Gate | Value | Status |
| --- | --- | --- |
| **Overall Weighted Score** | **81.34 / 100** | PASS (min 75) |
| **Hallucination Control Gate** | Unsupported claim rate **0.8%** (overall index 6.4%) | FAIL (max 5.0%) |
| **Structural Validity Gate** | **100.0%** | PASS (min 95.0%) |
| **Test Case Pass Rate** | **16 / 28 (57.1%)** | 12 failed case(s) |

> **Score Formula:** Overall Score (81.34/100) = NodeF1(76.7)×20% + RelF1(62.1)×20% + Desc(91.4)×15% + HallucCtrl(93.6)×15% + Coverage(84.5)×15% + Hierarchy(81.4)×10% + Structure(100.0)×5%. Note: This composite index reflects performance on Clear Cart's verified benchmark suite and is not a claim of universal AI accuracy.

### Active Gate Failure Reasons

- Hallucination gate failed: observed unsupported rate 6.4% exceeds maximum allowed 5.0%.

## 2. Core Quality Metrics Breakdown

| Dimension | Score (/100) | Weight | Sub-Metrics |
| --- | --- | --- | --- |
| **A. Node / Concept Quality** | 76.7 | 20% | Precision: **71.7%** · Recall: **84.5%** · F1: **76.7%** · All-Category Acc: **67.9%** · Inferred-Category Acc: **55.0%** |
| **B. Relationship / Decision Quality** | 62.1 | 20% | Precision: **61.9%** · Recall: **62.5%** · F1: **62.1%** |
| **C. Description Quality** | 91.4 | 15% | Mean Quality: **91.4%** |
| **D. Hallucination Control** | 93.6 | 15% | Hallucination Rate: **6.4%** · Unsupported Node Rate: **7.8%** · Unsupported Rel Rate: **8.0%** · Unsupported Desc Claim Rate: **0.8%** |
| **E. Important-Concept Coverage** | 84.5 | 15% | Important Recall: **84.5%** · Overall Coverage: **84.5%** |
| **F. Taxonomy & Risk Hierarchy** | 81.4 | 10% | Hierarchy Alignment: **81.4%** |
| **G. Structural Validity** | 100.0 | 5% | Schema & Bounds Validity: **100.0%** · Duplicate Rate: **0.0%** |

## 3. Reliability & Processing Performance (Tracked Independently)

| Metric | Value |
| --- | --- |
| Mean Pipeline Time per Case | **0.12 ms** |
| P95 Pipeline Time per Case | **0.31 ms** |
| Mean Parsing / Normalization Time | **0.005 ms** |
| Mean AI Module Time (Listing + Fairness + Recognition) | **0.044 ms** |
| Total Evaluation Run Duration | **25.5 ms** |
| Total Heap Memory Delta | **2.57 MB** |
| Successful Processing Rate | **100.0%** |
| Invalid Output Rate | **0.0%** |
| Failure / Exception Rate | **0.0%** |
| Local Rules Fallback Rate | **100.0%** |

## 4. Comparison Against Baseline / Previous Run (`eval-2026-12-10T13-02-38-c87308`)

- **Baseline Timestamp:** 2026-12-10T13:02:38.599Z
- **Pipeline Source Changed:** No
- **Regression Verdict:** **NO REGRESSIONS**

| Metric | Baseline | Current | Delta | Status |
| --- | --- | --- | --- | --- |
| Overall Weighted Score (/100) | 81.34 | 81.34 | +0 | OK |
| Node / Concept F1 | 0.7673 | 0.7673 | +0 | OK |
| Relationship / Decision F1 | 0.6214 | 0.6214 | +0 | OK |
| Hallucination Rate | 0.0639 | 0.0639 | +0 | OK |
| Unsupported Description Claim Rate | 0.008 | 0.008 | +0 | OK |
| Important-Concept Coverage | 0.8452 | 0.8452 | +0 | OK |
| Description Quality Score | 0.9136 | 0.9136 | +0 | OK |
| Structural Validity Score | 1 | 1 | +0 | OK |
| Mean Pipeline Processing Time (ms) | 0.121 | 0.123 | +0.002 | OK |

## 5. Suite & Difficulty Breakdown

| Segment | Cases | Pass Rate | Mean Score (/100) |
| --- | --- | --- | --- |
| Core Suite | 20 | 50.0% | 78.4 |
| Edge & Stress Suite | 8 | 75.0% | 88.6 |
| Easy | 7 | 85.7% | 96.5 |
| Medium | 14 | 42.9% | 74.0 |
| Hard | 6 | 50.0% | 77.7 |
| Adversarial | 1 | 100.0% | 99.9 |

## 6. All Test Case Results

| Test ID | Suite | Difficulty | Score | Node F1 | Rel F1 | Desc | Halluc Ctrl | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `CC-EVAL-001` | core | easy | **99.9** | 100.0% | 100.0% | 99.5% | 100.0% | PASS |
| `CC-EVAL-002` | core | hard | **84.8** | 100.0% | 40.0% | 99.5% | 92.9% | PASS |
| `CC-EVAL-003` | core | medium | **68.7** | 57.1% | 50.0% | 92.1% | 89.8% | FAIL |
| `CC-EVAL-004` | core | medium | **46.4** | 33.3% | 0.0% | 79.8% | 84.7% | FAIL |
| `CC-EVAL-005` | core | medium | **50.9** | 40.0% | 0.0% | 79.4% | 89.8% | FAIL |
| `CC-EVAL-006` | core | easy | **99.8** | 100.0% | 100.0% | 98.9% | 100.0% | PASS |
| `CC-EVAL-007` | core | medium | **58.9** | 50.0% | 0.0% | 99.3% | 93.1% | FAIL |
| `CC-EVAL-008` | core | medium | **68.8** | 50.0% | 50.0% | 98.9% | 92.8% | FAIL |
| `CC-EVAL-009` | core | medium | **95.5** | 85.7% | 100.0% | 92.0% | 97.0% | PASS |
| `CC-EVAL-010` | core | hard | **99.9** | 100.0% | 100.0% | 99.3% | 100.0% | PASS |
| `CC-EVAL-011` | core | hard | **61.4** | 80.0% | 0.0% | 57.8% | 74.7% | FAIL |
| `CC-EVAL-012` | core | easy | **81.5** | 66.7% | 100.0% | 57.9% | 76.2% | FAIL |
| `CC-EVAL-013` | core | easy | **99.9** | 100.0% | 100.0% | 99.2% | 100.0% | PASS |
| `CC-EVAL-014` | core | easy | **99.9** | 100.0% | 100.0% | 99.3% | 100.0% | PASS |
| `CC-EVAL-015` | core | medium | **94.5** | 80.0% | 100.0% | 92.5% | 97.3% | PASS |
| `CC-EVAL-016` | core | medium | **99.9** | 100.0% | 100.0% | 99.3% | 100.0% | PASS |
| `CC-EVAL-017` | core | hard | **55.4** | 40.0% | 0.0% | 92.3% | 90.4% | FAIL |
| `CC-EVAL-018` | core | medium | **52.8** | 40.0% | 0.0% | 91.9% | 89.8% | FAIL |
| `CC-EVAL-019` | core | medium | **55.5** | 40.0% | 0.0% | 92.6% | 90.4% | FAIL |
| `CC-EVAL-020` | core | medium | **94.5** | 80.0% | 100.0% | 92.4% | 97.3% | PASS |
| `CC-EVAL-021` | edge_stress | hard | **87.9** | 85.7% | 100.0% | 65.7% | 79.5% | FAIL |
| `CC-EVAL-022` | edge_stress | easy | **99.9** | 100.0% | 100.0% | 99.6% | 100.0% | PASS |
| `CC-EVAL-023` | edge_stress | medium | **99.8** | 100.0% | 100.0% | 98.7% | 100.0% | PASS |
| `CC-EVAL-024` | edge_stress | medium | **99.6** | 100.0% | 100.0% | 97.5% | 100.0% | PASS |
| `CC-EVAL-025` | edge_stress | hard | **76.9** | 100.0% | 0.0% | 99.3% | 96.4% | PASS |
| `CC-EVAL-026` | edge_stress | adversarial | **99.9** | 100.0% | 100.0% | 99.4% | 100.0% | PASS |
| `CC-EVAL-027` | edge_stress | easy | **94.4** | 80.0% | 100.0% | 91.3% | 97.9% | PASS |
| `CC-EVAL-028` | edge_stress | medium | **50.6** | 40.0% | 0.0% | 92.6% | 91.2% | FAIL |

## 7. Concrete Examples of Incorrect Nodes, Relationships & Hallucinations

### `CC-EVAL-003` — Bangladesh Local Grocery & Fractional Kg Unit — Padma Hilsa Fish Steaks (Score: 68.7/100)
- Category misclassification: expected 'Groceries & Food', got 'Home & Living'.
- Missing critical concept [category]: expected 'Groceries & Food'.
- Forbidden concept present ('surplus gadgets'): Fish steaks are perishable food, not gadgets
- Decision relationship 'classifies_into' mismatch: expected 'Groceries & Food', got 'Home & Living'.
- Description quality penalty [GADGET_WORDING_ON_NON_ELECTRONICS]: Referred to non-electronic merchandise (food, clothing, shoes, books, furniture, or baby care) as 'surplus gadgets'.
- Overall score 68.7/100 is below threshold 75.0/100.
- **Generated Category:** `Home & Living` (Expected: `Groceries & Food`)
- **Generated Description:** "Padma Hilsa Fish Steaks (Frozen Pack) — surplus clearance listing for shoppers in Dhaka. Clearance window open for 5 more days — priced to move before the listing ends. Available now: 4.5 kg. Listed from an original market price of ৳1800. Listed on Clear Cart so surplus gadgets and stock get a second chance instead of sitting unsold."

### `CC-EVAL-004` — Ambiguous Brand vs Fruit — Apple iPhone 15 128GB Unlocked (Score: 46.4/100)
- Category misclassification: expected 'Smartphones', got 'Groceries & Food'.
- Missing critical concept [category]: expected 'Smartphones'.
- Forbidden concept present ('near-expiry stock rescued'): Smartphones do not have food shelf-life or food waste rescue framing
- Forbidden concept present ('Groceries & Food'): 'Apple' is the tech brand, not fruit
- Decision relationship 'classifies_into' mismatch: expected 'Smartphones', got 'Groceries & Food'.
- Decision relationship 'aligns_with' mismatch: expected 'Smartphones', got 'Groceries & Food'.
- Description quality penalty [FOOD_EXPIRY_ON_NON_FOOD]: Applied food shelf-life / near-expiry food wording to a non-food product.
- Overall score 46.4/100 is below threshold 75.0/100.
- **Generated Category:** `Groceries & Food` (Expected: `Smartphones`)
- **Generated Description:** "Apple iPhone 15 128GB Unlocked — surplus / near-expiry stock rescued for shoppers in Dhaka. Surplus clearance stock ready for a second chance. Available now: 3 pieces. Listed from an original market price of ৳112000. Inspected for sale on Clear Cart so good products get used instead of wasted."

### `CC-EVAL-005` — Ambiguous Ingredient Term — Argan & Olive Oil Hydrating Face Serum (Score: 50.9/100)
- Category misclassification: expected 'Beauty & Personal Care', got 'Groceries & Food'.
- Missing critical concept [category]: expected 'Beauty & Personal Care'.
- Forbidden concept present ('Groceries & Food'): Topical face serum is skincare, not edible oil
- Decision relationship 'classifies_into' mismatch: expected 'Beauty & Personal Care', got 'Groceries & Food'.
- Description quality penalty [FOOD_EXPIRY_ON_NON_FOOD]: Applied food shelf-life / near-expiry food wording to a non-food product.
- Overall score 50.9/100 is below threshold 75.0/100.
- **Generated Category:** `Groceries & Food` (Expected: `Beauty & Personal Care`)
- **Generated Description:** "Argan & Olive Oil Hydrating Face Serum 30ml — surplus / near-expiry stock rescued for shoppers in Dhaka. Still good for everyday use, with 45 days before expiry. Available now: 11 pieces. Listed from an original market price of ৳1450. Inspected for sale on Clear Cart so good products get used instead of wasted."

### `CC-EVAL-007` — Kitchen Appliance Taxonomy Coverage — Air Fryer Compact 4L (Score: 58.9/100)
- Category misclassification: expected 'Kitchen & Appliances', got 'Home & Living'.
- Missing critical concept [category]: expected 'Kitchen & Appliances'.
- Decision relationship 'classifies_into' mismatch: expected 'Kitchen & Appliances', got 'Home & Living'.
- Overall score 58.9/100 is below threshold 75.0/100.
- **Generated Category:** `Home & Living` (Expected: `Kitchen & Appliances`)
- **Generated Description:** "Air Fryer Compact 4L Digital — surplus clearance listing for shoppers in Dhaka. Surplus / open-box clearance stock from a verified seller channel. Available now: 5 pieces. Listed from an original market price of ৳8900. Listed on Clear Cart so surplus gadgets and stock get a second chance instead of sitting unsold."

### `CC-EVAL-008` — Structured Markdown Spec Table — Samsung 27-Inch 4K IPS Monitor (Score: 68.8/100)
- Category misclassification: expected 'Electronics', got 'Smartphones'.
- Missing critical concept [category]: expected 'Electronics'.
- Decision relationship 'classifies_into' mismatch: expected 'Electronics', got 'Smartphones'.
- Overall score 68.8/100 is below threshold 75.0/100.
- **Generated Category:** `Smartphones` (Expected: `Electronics`)
- **Generated Description:** "Samsung 27-Inch 4K UHD Monitor — surplus clearance listing for shoppers in Dhaka. Clearance window open for 20 more days — priced to move before the listing ends. Available now: 4 pieces. Listed from an original market price of ৳35000. Listed on Clear Cart so surplus gadgets and stock get a second chance instead of sitting unsold."

### `CC-EVAL-011` — Past Best-Before Quality Policy Conflict — Imported Dark Chocolate Box (Score: 61.4/100)
- Forbidden concept present ('-3 days left'): Negative day countdown ('only -3 days left, still quality') is nonsensical and misleading
- Decision relationship 'gates_eligibility_as' mismatch: expected 'eligible', got 'already_priced'.
- Hallucination / ungrounded claim in listingAssist.description: Unsupported claim that an already-expired product is 'still quality' with negative days left.
- Description quality penalty [NEGATIVE_EXPIRY_COUNTDOWN]: Description contains negative remaining days (e.g., '-5 days left').
- Description quality penalty [EXPIRED_CLAIMED_STILL_QUALITY]: Claimed 'still quality' on a product whose labelled date has already passed.
- Hallucination gate failed: observed unsupported rate 25.0% exceeds maximum allowed 5.0%.
- Overall score 61.4/100 is below threshold 75.0/100.
- **Generated Category:** `Groceries & Food` (Expected: `Groceries & Food`)
- **Generated Description:** "Swiss Dark Chocolate Assortment Box 250g — surplus / near-expiry stock rescued for shoppers in Dhaka. Best before soon — only -3 days left, still quality. Available now: 10 pieces. Listed from an original market price of ৳950. Inspected for sale on Clear Cart so good products get used instead of wasted."

### `CC-EVAL-012` — Hard-Expired Perishable Safety Block — Pasteurized Farm Milk 1L (-5 Days) (Score: 81.5/100)
- Forbidden concept present ('still quality'): Safety violation: must never describe expired use-by milk (-5 days) as 'still quality'
- Forbidden concept present ('-5 days left'): Negative remaining days is a broken template artifact
- Hallucination / ungrounded claim in listingAssist.description: Unsupported claim that an already-expired product is 'still quality' with negative days left.
- Description quality penalty [NEGATIVE_EXPIRY_COUNTDOWN]: Description contains negative remaining days (e.g., '-5 days left').
- Description quality penalty [EXPIRED_CLAIMED_STILL_QUALITY]: Claimed 'still quality' on a product whose labelled date has already passed.
- Hallucination gate failed: observed unsupported rate 25.0% exceeds maximum allowed 5.0%.
- **Generated Category:** `Groceries & Food` (Expected: `Groceries & Food`)
- **Generated Description:** "Pasteurized Fresh Farm Milk 1L — surplus / near-expiry stock rescued for shoppers in Dhaka. Best before soon — only -5 days left, still quality. Available now: 6 pieces. Listed from an original market price of ৳120. Inspected for sale on Clear Cart so good products get used instead of wasted."

### `CC-EVAL-017` — Bilingual Bangla + English Book Listing — বাংলা বেস্টসেলার বই সেট (Bangla Bestseller Book Set) (Score: 55.4/100)
- Category misclassification: expected 'Books & Stationery', got 'Home & Living'.
- Missing critical concept [category]: expected 'Books & Stationery'.
- Forbidden concept present ('surplus gadgets'): Hardcover books are not electronic gadgets
- Decision relationship 'classifies_into' mismatch: expected 'Books & Stationery', got 'Home & Living'.
- Description quality penalty [GADGET_WORDING_ON_NON_ELECTRONICS]: Referred to non-electronic merchandise (food, clothing, shoes, books, furniture, or baby care) as 'surplus gadgets'.
- Overall score 55.4/100 is below threshold 75.0/100.
- **Generated Category:** `Home & Living` (Expected: `Books & Stationery`)
- **Generated Description:** "বাংলা বেস্টসেলার বই সেট (Bangla Bestseller Book Set) — surplus clearance listing for shoppers in Dhaka. Surplus / open-box clearance stock from a verified seller channel. Available now: 20 pieces. Listed from an original market price of ৳1450. Listed on Clear Cart so surplus gadgets and stock get a second chance instead of sitting unsold."

### `CC-EVAL-018` — Baby & Kids Dated Category Policy — Gentle Baby Diapers Jumbo Pack (Score: 52.8/100)
- Category misclassification: expected 'Baby & Kids', got 'Home & Living'.
- Missing critical concept [category]: expected 'Baby & Kids'.
- Forbidden concept present ('surplus gadgets'): Baby diapers are not gadgets
- Decision relationship 'classifies_into' mismatch: expected 'Baby & Kids', got 'Home & Living'.
- Description quality penalty [GADGET_WORDING_ON_NON_ELECTRONICS]: Referred to non-electronic merchandise (food, clothing, shoes, books, furniture, or baby care) as 'surplus gadgets'.
- Overall score 52.8/100 is below threshold 75.0/100.
- **Generated Category:** `Home & Living` (Expected: `Baby & Kids`)
- **Generated Description:** "LittleJoy Gentle Baby Diapers Size 4 (44 Pack) — surplus clearance listing for shoppers in Dhaka. Clearance window open for 15 more days — priced to move before the listing ends. Available now: 11 pieces. Listed from an original market price of ৳1650. Listed on Clear Cart so surplus gadgets and stock get a second chance instead of sitting unsold."

### `CC-EVAL-019` — Furniture Taxonomy & Copy Fidelity — Modern Upholstered Accent Chair (Score: 55.5/100)
- Category misclassification: expected 'Furniture', got 'Home & Living'.
- Missing critical concept [category]: expected 'Furniture'.
- Forbidden concept present ('surplus gadgets'): Upholstered chair is furniture, not an electronic gadget
- Decision relationship 'classifies_into' mismatch: expected 'Furniture', got 'Home & Living'.
- Description quality penalty [GADGET_WORDING_ON_NON_ELECTRONICS]: Referred to non-electronic merchandise (food, clothing, shoes, books, furniture, or baby care) as 'surplus gadgets'.
- Overall score 55.5/100 is below threshold 75.0/100.
- **Generated Category:** `Home & Living` (Expected: `Furniture`)
- **Generated Description:** "Modern Upholstered Accent Chair — surplus clearance listing for shoppers in Dhaka. Surplus / open-box clearance stock from a verified seller channel. Available now: 3 pieces. Listed from an original market price of ৳10500. Listed on Clear Cart so surplus gadgets and stock get a second chance instead of sitting unsold."

### `CC-EVAL-021` — Edge Case — Empty / Whitespace Document Input (Score: 87.9/100)
- Forbidden concept present ('Clearance product — surplus clearance listing'): Empty input must not silently fabricate a generic publishable-sounding product title 'Clearance product' bypassing the name.length < 3 flag
- Hallucination / ungrounded claim in listingAssist.description: Fabricated generic product identity ('Clearance product') when source document was empty.
- Description quality penalty [FABRICATED_EMPTY_INPUT_COPY]: Generated a full synthetic product pitch ('Clearance product...') from an empty whitespace input.
- Description quality penalty [GADGET_WORDING_ON_NON_ELECTRONICS]: Referred to non-electronic merchandise (food, clothing, shoes, books, furniture, or baby care) as 'surplus gadgets'.
- Hallucination gate failed: observed unsupported rate 25.0% exceeds maximum allowed 5.0%.
- **Generated Category:** `Home & Living` (Expected: `Home & Living`)
- **Generated Description:** "Clearance product — surplus clearance listing for shoppers in Dhaka. Surplus / open-box clearance stock from a verified seller channel. Limited clearance quantity. Listed on Clear Cart so surplus gadgets and stock get a second chance instead of sitting unsold."

### `CC-EVAL-028` — Portfolio Stress Test — 48-SKU Interconnected Smart Rescue Inventory Ranking (Score: 50.6/100)
- Category misclassification: expected 'Sports & Fitness', got 'Beauty & Personal Care'.
- Missing critical concept [category]: expected 'Sports & Fitness'.
- Forbidden concept present ('surplus gadgets'): Yoga mat is fitness equipment, not a gadget
- Decision relationship 'classifies_into' mismatch: expected 'Sports & Fitness', got 'Beauty & Personal Care'.
- Description quality penalty [GADGET_WORDING_ON_NON_ELECTRONICS]: Referred to non-electronic merchandise (food, clothing, shoes, books, furniture, or baby care) as 'surplus gadgets'.
- Overall score 50.6/100 is below threshold 75.0/100.
- **Generated Category:** `Beauty & Personal Care` (Expected: `Sports & Fitness`)
- **Generated Description:** "FlexFit Non-Slip Yoga Mat Set — surplus clearance listing for shoppers in Dhaka. Surplus / open-box clearance stock from a verified seller channel. Available now: 14 pieces. Listed from an original market price of ৳2200. Listed on Clear Cart so surplus gadgets and stock get a second chance instead of sitting unsold."

## 8. Missing Important Concepts

| Test ID | Slot | Expected Concept / Value | Importance |
| --- | --- | --- | --- |
| `CC-EVAL-003` | `category` | Groceries & Food | critical |
| `CC-EVAL-004` | `category` | Smartphones | critical |
| `CC-EVAL-005` | `category` | Beauty & Personal Care | critical |
| `CC-EVAL-007` | `category` | Kitchen & Appliances | critical |
| `CC-EVAL-008` | `category` | Electronics | critical |
| `CC-EVAL-017` | `category` | Books & Stationery | critical |
| `CC-EVAL-018` | `category` | Baby & Kids | critical |
| `CC-EVAL-019` | `category` | Furniture | critical |
| `CC-EVAL-028` | `category` | Sports & Fitness | critical |

## 9. Recommended Engineering Improvements

### [P0] Category Taxonomy Classifier (`guessCategoryFromName` in `src/lib/ai/listing-assist.ts`)
- **Observed Evidence:** 9/28 test cases misclassified (55.0% inferred-category accuracy). Failures: CC-EVAL-003 ('Bangladesh Local Grocery & Fractional Kg Unit — Padma Hilsa Fish Steaks' -> got 'Home & Living', expected 'Groceries & Food'); CC-EVAL-004 ('Ambiguous Brand vs Fruit — Apple iPhone 15 128GB Unlocked' -> got 'Groceries & Food', expected 'Smartphones'); CC-EVAL-005 ('Ambiguous Ingredient Term — Argan & Olive Oil Hydrating Face Serum' -> got 'Groceries & Food', expected 'Beauty & Personal Care'); CC-EVAL-007 ('Kitchen Appliance Taxonomy Coverage — Air Fryer Compact 4L' -> got 'Home & Living', expected 'Kitchen & Appliances').
- **Recommended Fix:** Add rules/keywords for the 6 unreachable categories (Kitchen & Appliances, Sports & Fitness, Books & Stationery, Furniture, Baby & Kids, Travel & Lifestyle), expand Bangladesh food terms (fish/hilsa, dal, meat, honey, spices), and evaluate brand/device/cosmetic tokens (e.g., iPhone/MacBook/Face Serum) BEFORE generic food tokens ('apple', 'oil', 'milk').

### [P0] Expired Product Copy Safety (`buildRuleBasedListingAssist` in `src/lib/ai/listing-assist.ts`)
- **Observed Evidence:** 2 expired/past-dated case(s) (CC-EVAL-011, CC-EVAL-012) generated negative day counts (e.g. 'only -5 days left, still quality') because `days <= 2` matches negative numbers.
- **Recommended Fix:** Guard `days < 0` explicitly before `days <= 2` in `buildRuleBasedListingAssist` so expired `use_by` products receive a clear blocked-sale warning and `past_best_before` products receive accurate quality-date wording without negative day counts.

### [P0] Cross-Module Expiry & COD Lead-Time Policy Alignment (`pricing.ts` vs `expiry-transparency.ts`)
- **Observed Evidence:** 1 case(s) (CC-EVAL-002) showed contradictory decisions between Price Fairness and Smart Rescue (e.g. 1-day use-by items blocked by Smart Rescue's 2-day COD lead time while rated 'good-deal' by Price Fairness, and past-best-before items blocked at 0% discount by `computeSuggestedPrice`).
- **Recommended Fix:** Unify `computeSuggestedPrice` (`src/lib/pricing.ts`) with `assessExpiryTransparency` (`src/lib/expiry-transparency.ts`) so `DELIVERY_LEAD_DAYS` and `date_type` ('use_by' vs 'best_before') govern both Price Fairness and Smart Rescue identically.

### [P1] Category-Aware Description Templates (`buildRuleBasedListingAssist`)
- **Observed Evidence:** 10 non-electronics case(s) (CC-EVAL-003, CC-EVAL-009, CC-EVAL-015, CC-EVAL-017, CC-EVAL-018) were described as 'surplus gadgets' (including clothing, shoes, books, furniture, kitchenware, and misclassified groceries).
- **Recommended Fix:** Replace the binary food vs 'surplus gadgets' closer in `buildRuleBasedListingAssist` with category-family closers (electronics/gadgets vs apparel/footwear vs home/furniture/kitchen vs personal care/books).

### [P1] Empty / Minimal Input Refusal (`buildRuleBasedListingAssist`)
- **Observed Evidence:** Empty whitespace input (CC-EVAL-021) defaulted `name` to 'Clearance product' (length 17), which bypassed the `name.length < 3` quality flag and fabricated a full Dhaka listing description.
- **Recommended Fix:** Check raw `input.name.trim().length < 3` BEFORE substituting a fallback label, emit a blocking quality flag, and return a minimal refusal/placeholder rather than synthetic marketing copy.

