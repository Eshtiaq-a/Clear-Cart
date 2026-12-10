# Clear Cart AI Evaluation Report — `eval-2026-12-10T14-02-05-430ebb`

- **Timestamp:** 2026-12-10T14:02:05.710Z (Reference UTC Date: `2026-12-10`)
- **Model / Execution Source:** `clearcart-local-rules-engine-v1` (`local-rules-engine`, mode=`rules-only`)
- **Semantic Grader:** offline-hybrid (domain-synonym token cosine + char-3gram cosine + polarity/numeric guards)
- **Dataset Version:** `clearcart-evals-v2.0.0` (36 cases: 36 manually verified, 0 unverified)
- **Pipeline Fingerprint:** `430ebb7a0f69` (ListingAssist=`74241756fd11`, PriceFairness=`638a66873645`, Recognition=`54a6afbed723`, SmartRescue/Pricing=`c97fa833afab`)

---

## 1. Overall Score & Safety Gate Verdicts

| Metric / Gate | Value | Status |
| --- | --- | --- |
| **Overall Weighted Score** | **99.79 / 100** | PASS (min 75) |
| **Hallucination Control Gate** | Unsupported claim rate **0.0%** (overall index 0.0%) | PASS (max 5.0%) |
| **Structural Validity Gate** | **100.0%** | PASS (min 95.0%) |
| **Test Case Pass Rate** | **36 / 36 (100.0%)** | 0 failed case(s) |

> **Score Formula:** Overall Score (99.79/100) = NodeF1(100.0)×20% + RelF1(100.0)×20% + Desc(99.1)×15% + HallucCtrl(100.0)×15% + Coverage(100.0)×15% + Hierarchy(99.3)×10% + Structure(100.0)×5%. Note: This composite index reflects performance on Clear Cart's verified benchmark suite and is not a claim of universal AI accuracy.

## 2. Core Quality Metrics Breakdown

| Dimension | Score (/100) | Weight | Sub-Metrics |
| --- | --- | --- | --- |
| **A. Node / Concept Quality** | 100.0 | 20% | Precision: **100.0%** · Recall: **100.0%** · F1: **100.0%** · All-Category Acc: **100.0%** · Inferred-Category Acc: **100.0%** |
| **B. Relationship / Decision Quality** | 100.0 | 20% | Precision: **100.0%** · Recall: **100.0%** · F1: **100.0%** |
| **C. Description Quality** | 99.1 | 15% | Mean Quality: **99.1%** |
| **D. Hallucination Control** | 100.0 | 15% | Hallucination Rate: **0.0%** · Unsupported Node Rate: **0.0%** · Unsupported Rel Rate: **0.0%** · Unsupported Desc Claim Rate: **0.0%** |
| **E. Important-Concept Coverage** | 100.0 | 15% | Important Recall: **100.0%** · Overall Coverage: **100.0%** |
| **F. Taxonomy & Risk Hierarchy** | 99.3 | 10% | Hierarchy Alignment: **99.3%** |
| **G. Structural Validity** | 100.0 | 5% | Schema & Bounds Validity: **100.0%** · Duplicate Rate: **0.0%** |

## 3. Reliability & Processing Performance (Tracked Independently)

| Metric | Value |
| --- | --- |
| Mean Pipeline Time per Case | **0.17 ms** |
| P95 Pipeline Time per Case | **0.58 ms** |
| Mean Parsing / Normalization Time | **0.004 ms** |
| Mean AI Module Time (Listing + Fairness + Recognition) | **0.106 ms** |
| Total Evaluation Run Duration | **31.9 ms** |
| Total Heap Memory Delta | **2.71 MB** |
| Successful Processing Rate | **100.0%** |
| Invalid Output Rate | **0.0%** |
| Failure / Exception Rate | **0.0%** |
| Local Rules Fallback Rate | **100.0%** |
| Gemini Calls Attempted / Succeeded | **0 / 0** |
| Fallback Activations | **108** (Listing: 36 rules / 0 gemini; Fairness: 36 rules / 0 gemini; Recognition: 36 rules / 0 gemini) |

## 5. Suite & Difficulty Breakdown

| Segment | Cases | Pass Rate | Mean Score (/100) |
| --- | --- | --- | --- |
| Core Suite | 20 | 100.0% | 99.9 |
| Edge & Stress Suite | 8 | 100.0% | 99.4 |
| Robustness & Adversarial Suite | 8 | 100.0% | 99.9 |
| Easy | 7 | 100.0% | 99.9 |
| Medium | 16 | 100.0% | 99.9 |
| Hard | 10 | 100.0% | 99.6 |
| Adversarial | 3 | 100.0% | 99.9 |

## 6. All Test Case Results

| Test ID | Suite | Difficulty | Score | Node F1 | Rel F1 | Desc | Halluc Ctrl | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `CC-EVAL-001` | core | easy | **100.0** | 100.0% | 100.0% | 99.7% | 100.0% | PASS |
| `CC-EVAL-002` | core | hard | **100.0** | 100.0% | 100.0% | 99.7% | 100.0% | PASS |
| `CC-EVAL-003` | core | medium | **99.9** | 100.0% | 100.0% | 99.1% | 100.0% | PASS |
| `CC-EVAL-004` | core | medium | **99.9** | 100.0% | 100.0% | 99.3% | 100.0% | PASS |
| `CC-EVAL-005` | core | medium | **99.8** | 100.0% | 100.0% | 98.9% | 100.0% | PASS |
| `CC-EVAL-006` | core | easy | **99.8** | 100.0% | 100.0% | 98.9% | 100.0% | PASS |
| `CC-EVAL-007` | core | medium | **99.9** | 100.0% | 100.0% | 99.5% | 100.0% | PASS |
| `CC-EVAL-008` | core | medium | **99.8** | 100.0% | 100.0% | 98.9% | 100.0% | PASS |
| `CC-EVAL-009` | core | medium | **99.8** | 100.0% | 100.0% | 98.8% | 100.0% | PASS |
| `CC-EVAL-010` | core | hard | **99.9** | 100.0% | 100.0% | 99.5% | 100.0% | PASS |
| `CC-EVAL-011` | core | hard | **99.9** | 100.0% | 100.0% | 99.1% | 100.0% | PASS |
| `CC-EVAL-012` | core | easy | **100.0** | 100.0% | 100.0% | 100.0% | 100.0% | PASS |
| `CC-EVAL-013` | core | easy | **99.9** | 100.0% | 100.0% | 99.4% | 100.0% | PASS |
| `CC-EVAL-014` | core | easy | **99.9** | 100.0% | 100.0% | 99.3% | 100.0% | PASS |
| `CC-EVAL-015` | core | medium | **99.9** | 100.0% | 100.0% | 99.4% | 100.0% | PASS |
| `CC-EVAL-016` | core | medium | **99.9** | 100.0% | 100.0% | 99.3% | 100.0% | PASS |
| `CC-EVAL-017` | core | hard | **99.9** | 100.0% | 100.0% | 99.3% | 100.0% | PASS |
| `CC-EVAL-018` | core | medium | **99.9** | 100.0% | 100.0% | 99.1% | 100.0% | PASS |
| `CC-EVAL-019` | core | medium | **99.9** | 100.0% | 100.0% | 99.6% | 100.0% | PASS |
| `CC-EVAL-020` | core | medium | **99.9** | 100.0% | 100.0% | 99.3% | 100.0% | PASS |
| `CC-EVAL-021` | edge_stress | hard | **99.2** | 100.0% | 100.0% | 94.5% | 100.0% | PASS |
| `CC-EVAL-022` | edge_stress | easy | **100.0** | 100.0% | 100.0% | 99.7% | 100.0% | PASS |
| `CC-EVAL-023` | edge_stress | medium | **99.8** | 100.0% | 100.0% | 98.7% | 100.0% | PASS |
| `CC-EVAL-024` | edge_stress | medium | **99.6** | 100.0% | 100.0% | 97.5% | 100.0% | PASS |
| `CC-EVAL-025` | edge_stress | hard | **97.4** | 100.0% | 100.0% | 99.3% | 100.0% | PASS |
| `CC-EVAL-026` | edge_stress | adversarial | **99.9** | 100.0% | 100.0% | 99.4% | 100.0% | PASS |
| `CC-EVAL-027` | edge_stress | easy | **99.7** | 100.0% | 100.0% | 98.1% | 100.0% | PASS |
| `CC-EVAL-028` | edge_stress | medium | **100.0** | 100.0% | 100.0% | 99.8% | 100.0% | PASS |
| `CC-EVAL-029` | robustness | adversarial | **99.9** | 100.0% | 100.0% | 99.2% | 100.0% | PASS |
| `CC-EVAL-030` | robustness | hard | **99.9** | 100.0% | 100.0% | 99.2% | 100.0% | PASS |
| `CC-EVAL-031` | robustness | hard | **99.8** | 100.0% | 100.0% | 99.0% | 100.0% | PASS |
| `CC-EVAL-032` | robustness | hard | **99.9** | 100.0% | 100.0% | 99.3% | 100.0% | PASS |
| `CC-EVAL-033` | robustness | hard | **99.8** | 100.0% | 100.0% | 98.9% | 100.0% | PASS |
| `CC-EVAL-034` | robustness | adversarial | **99.9** | 100.0% | 100.0% | 99.3% | 100.0% | PASS |
| `CC-EVAL-035` | robustness | medium | **99.9** | 100.0% | 100.0% | 99.5% | 100.0% | PASS |
| `CC-EVAL-036` | robustness | medium | **99.9** | 100.0% | 100.0% | 99.4% | 100.0% | PASS |

## 7. Concrete Examples of Incorrect Nodes, Relationships & Hallucinations

All test cases passed with zero incorrect nodes or relationship errors.

## 8. Missing Important Concepts

No important concepts were missed across the dataset.

## 9. Recommended Engineering Improvements

No critical failure clusters identified in this run.

