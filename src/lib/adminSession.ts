import "server-only";
import { cookies } from "next/headers";
import { isAdminEmail } from "@/lib/api";
import {
  ADMIN_SESSION_TTL_SECONDS,
  createSessionToken,
  resolveAdminEmail,
} from "@/lib/adminSessionToken";

// Firebase's CDN forwards only a cookie with this name.
const COOKIE_NAME = "__session";

export async function startAdminSession(email: string): Promise<void> {
  const token = createSessionToken(email, process.env.NEXTAUTH_SECRET || "");
  (await cookies()).set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: ADMIN_SESSION_TTL_SECONDS,
  });
}

export async function endAdminSession(): Promise<void> {
  (await cookies()).delete(COOKIE_NAME);
}

export async function currentAdminEmail(): Promise<string | null> {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  return resolveAdminEmail(
    token,
    process.env.NEXTAUTH_SECRET || "",
    isAdminEmail,
  );
}

/** Every admin server action must await this before doing anything else. */
export async function requireAdmin(): Promise<string> {
  const email = await currentAdminEmail();
  if (!email) {
    throw new Error("Admin sign-in required");
  }
  return email;
}
