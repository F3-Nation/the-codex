import { createHmac, timingSafeEqual } from "node:crypto";

export const ADMIN_SESSION_TTL_SECONDS = 12 * 60 * 60;

function sign(payload: string, secret: string): Buffer {
  return createHmac("sha256", secret)
    .update(`codex-admin-session:${payload}`)
    .digest();
}

export function createSessionToken(
  email: string,
  secret: string,
  now: number = Date.now(),
): string {
  if (!secret) {
    throw new Error("NEXTAUTH_SECRET is not configured");
  }
  const payload = Buffer.from(
    JSON.stringify({ email, exp: now + ADMIN_SESSION_TTL_SECONDS * 1000 }),
  ).toString("base64url");
  return `${payload}.${sign(payload, secret).toString("base64url")}`;
}

/** Returns the signed-in email, or null if the token is invalid or expired. */
export function verifySessionToken(
  token: string | undefined,
  secret: string,
  now: number = Date.now(),
): string | null {
  if (!token || !secret) return null;

  const [payload, signature, ...rest] = token.split(".");
  if (!payload || !signature || rest.length > 0) return null;

  const expected = sign(payload, secret);
  const actual = Buffer.from(signature, "base64url");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return null;
  }

  try {
    const { email, exp } = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    );
    if (typeof email !== "string" || !email) return null;
    if (typeof exp !== "number" || exp <= now) return null;
    return email;
  } catch {
    return null;
  }
}

/**
 * Returns the email only if the token is valid AND that email is still an
 * admin, so removing an admin takes effect on their next request.
 */
export async function resolveAdminEmail(
  token: string | undefined,
  secret: string,
  isAdmin: (email: string) => Promise<boolean>,
): Promise<string | null> {
  const email = verifySessionToken(token, secret);
  if (!email) return null;
  return (await isAdmin(email)) ? email : null;
}
