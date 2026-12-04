/**
 * Allow only same-origin relative paths for post-login redirects.
 * Rejects protocol-relative URLs, schemes, and backslash tricks.
 */
export function safeAppPath(raw: string | null | undefined, fallback = "/"): string {
  if (!raw) return fallback;
  const path = raw.trim();
  if (!path.startsWith("/")) return fallback;
  if (path.startsWith("//") || path.startsWith("/\\")) return fallback;
  if (path.includes("://") || path.includes("\\")) return fallback;
  // Disallow control characters / whitespace injection.
  if (/[\u0000-\u001F\u007F\s]/.test(path)) return fallback;
  return path;
}
