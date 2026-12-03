import {
  assessExpiryTransparency,
  formatExpiryDisplayDate,
  type ExpiryDateType,
} from "@/lib/expiry-transparency";

export function ExpiryTransparencyPanel({
  category,
  expiryDate,
  dateType = null,
  storageInstructions = null,
  productCondition = null,
  manufacturingDate = null,
  batchCode = null,
}: {
  category?: string | null;
  expiryDate?: string | null;
  dateType?: ExpiryDateType | string | null;
  storageInstructions?: string | null;
  productCondition?: string | null;
  manufacturingDate?: string | null;
  batchCode?: string | null;
}) {
  const assessment = assessExpiryTransparency({
    category,
    expiry_date: expiryDate,
    date_type: dateType,
    storage_instructions: storageInstructions,
    product_condition: productCondition,
    manufacturing_date: manufacturingDate,
    batch_code: batchCode,
  });

  const labelledDate = formatExpiryDisplayDate(assessment.expiryDate);
  const madeOn = formatExpiryDisplayDate(assessment.manufacturingDate);

  return (
    <section
      className={`expiry-transparency-panel tone-${assessment.freshnessTone}`}
      aria-label="Expiry transparency"
    >
      <div className="expiry-transparency-head">
        <p className="eyebrow">Expiry transparency</p>
        <h2>Freshness & storage</h2>
        <p>{assessment.safetyNote}</p>
      </div>

      <dl className="expiry-transparency-grid">
        <div>
          <dt>Date type</dt>
          <dd>{assessment.dateTypeLabel}</dd>
        </div>
        <div>
          <dt>{assessment.dateType === "use_by" ? "Use by" : assessment.dateType === "best_before" ? "Best before" : "Labelled date"}</dt>
          <dd>{labelledDate ?? "Not provided"}</dd>
        </div>
        <div>
          <dt>Remaining shelf life</dt>
          <dd>{assessment.remainingShelfLifeLabel}</dd>
        </div>
        <div>
          <dt>Freshness status</dt>
          <dd>
            <span className={`expiry-status-badge tone-${assessment.freshnessTone}`}>
              {assessment.statusLabel}
            </span>
          </dd>
        </div>
        <div>
          <dt>Storage instructions</dt>
          <dd>{assessment.storageInstructions || "Not provided by seller"}</dd>
        </div>
        <div>
          <dt>Product condition</dt>
          <dd>{assessment.productConditionLabel || "Not provided"}</dd>
        </div>
        {madeOn ? (
          <div>
            <dt>Manufacturing date</dt>
            <dd>{madeOn}</dd>
          </div>
        ) : null}
        {assessment.batchCode ? (
          <div>
            <dt>Batch / lot</dt>
            <dd>{assessment.batchCode}</dd>
          </div>
        ) : null}
      </dl>
    </section>
  );
}
