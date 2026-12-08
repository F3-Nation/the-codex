/** A trimmed, lower-cased email address, or null if it isn't one. */
export function normalizeAdminEmail(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const email = input.trim().toLowerCase();
  if (email.length > 255) return null;
  return /^[^\s@,;<>"']+@[^\s@,;<>"']+\.[^\s@,;<>"']+$/.test(email)
    ? email
    : null;
}
