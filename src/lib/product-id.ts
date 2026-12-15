/** Product primary keys are UUIDs. Demo ids such as LC-001 are not. */
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isProductUuid(value: string): boolean {
  return UUID_PATTERN.test(value.trim());
}

/** Postgres rejects a non-uuid comparison against products.id with 22P02. */
export function isInvalidUuidError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  if (error.code === "22P02") return true;
  return /invalid input syntax for type uuid/i.test(error.message || "");
}
