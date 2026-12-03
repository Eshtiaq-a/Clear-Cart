type QueryError = { message?: string; code?: string } | null | undefined;

/** Detect Postgres RLS infinite-recursion failures (42P17). */
export function isOrderRlsRecursionError(error: QueryError): boolean {
  if (!error) return false;
  return error.code === "42P17"
    || /infinite recursion detected in policy/i.test(error.message || "");
}
