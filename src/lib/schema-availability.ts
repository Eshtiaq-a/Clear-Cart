/** PostgREST / Postgres signals that a migration table or column is not there yet. */
export function isMissingSchema(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  const code = error.code || "";
  const message = error.message || "";
  return code === "42P01"
    || code === "42703"
    || code === "PGRST204"
    || code === "PGRST205"
    || /does not exist|schema cache|could not find the (table|column|relation)/i.test(message);
}
