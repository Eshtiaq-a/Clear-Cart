const TAGS = /<\/?[^>]+>/g;

export function sanitizeReviewBody(input: unknown): { ok: true; body: string } | { ok: false; error: string } {
  if (typeof input !== "string") {
    return { ok: false, error: "Write a short review." };
  }
  if (/[<>]/.test(input)) {
    return { ok: false, error: "Reviews are plain text. Remove < and >." };
  }
  const stripped = input.replace(TAGS, " ").replace(/\s+/g, " ").trim();
  if (stripped.length < 8) {
    return { ok: false, error: "Review must be at least 8 characters." };
  }
  if (stripped.length > 800) {
    return { ok: false, error: "Review must be 800 characters or fewer." };
  }
  return { ok: true, body: stripped };
}

export function normalizeRating(value: unknown): number | null {
  const rating = Number(value);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return null;
  return rating;
}

export function reviewAverage(ratings: readonly number[]): { average: number | null; count: number } {
  const valid = ratings.filter((rating) => normalizeRating(rating) !== null);
  if (valid.length === 0) return { average: null, count: 0 };
  const average = Math.round((valid.reduce((sum, rating) => sum + rating, 0) / valid.length) * 10) / 10;
  return { average, count: valid.length };
}
