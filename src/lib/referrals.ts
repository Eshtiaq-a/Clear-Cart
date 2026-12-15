/** Unambiguous alphabet, matching generate_referral_code() in migration 016. */
export const REFERRAL_CODE_PATTERN = /^[A-HJ-NP-Z2-9]{8}$/;

export function normalizeReferralCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const code = value.trim().toUpperCase();
  return REFERRAL_CODE_PATTERN.test(code) ? code : null;
}

export function referralSignupPath(code: string): string | null {
  const normalized = normalizeReferralCode(code);
  if (!normalized) return null;
  return `/signup?ref=${normalized}`;
}

export function canClaimReferral(input: {
  code: string | null;
  ownCode: string | null;
  alreadyClaimed: boolean;
}): { ok: true } | { ok: false; reason: "invalid" | "self" | "already" } {
  if (input.alreadyClaimed) return { ok: false, reason: "already" };
  if (!input.code) return { ok: false, reason: "invalid" };
  if (input.ownCode && input.code === input.ownCode) return { ok: false, reason: "self" };
  return { ok: true };
}
