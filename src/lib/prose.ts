const GLUED_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ["available", "now"],
  ["before", "expiry"],
  ["base", "discount"],
  ["test", "product"],
  ["best", "before"],
  ["use", "by"],
  ["not", "for"],
  ["for", "sale"],
  ["price", "floor"],
  ["good", "deal"],
];

/** Repair missing spaces that show up when model text or templates glue words together. */
export function normalizeProse(text: string): string {
  let value = text.replace(/\s+/g, " ").trim();
  value = value.replace(/([.!?])([A-Za-z])/g, "$1 $2");
  value = value.replace(/([a-z])([A-Z])/g, "$1 $2");
  for (const [left, right] of GLUED_PAIRS) {
    const pattern = new RegExp(`\\b(${left})(${right})\\b`, "gi");
    value = value.replace(pattern, "$1 $2");
  }
  return value.replace(/[ \t]{2,}/g, " ").trim();
}

export function normalizeProseList(values: readonly string[], limit = 6): string[] {
  return values
    .map((value) => normalizeProse(String(value)))
    .filter(Boolean)
    .slice(0, limit);
}
