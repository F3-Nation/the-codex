"use server";

import { requireAdmin } from "@/lib/adminSession";
import { normalizeAdminEmail } from "@/lib/adminEmail";
import { addAdmin, listAdmins, removeAdmin, type Admin } from "@/lib/admins";

// Expected failures are returned, since thrown messages are hidden in
// production.
export type AdminChange = { ok: true } | { ok: false; error: string };

export async function fetchAdmins(): Promise<{
  admins: Admin[];
  you: string;
}> {
  const you = await requireAdmin();
  return { admins: await listAdmins(), you };
}

export async function createAdmin(input: string): Promise<AdminChange> {
  const actor = await requireAdmin();
  const email = normalizeAdminEmail(input);
  if (!email) return { ok: false, error: "Enter a valid email address." };
  return (await addAdmin(email, actor)) === "added"
    ? { ok: true }
    : { ok: false, error: "That email is already an admin." };
}

export async function deleteAdmin(email: string): Promise<AdminChange> {
  const actor = await requireAdmin();
  const result = await removeAdmin(String(email), actor);
  if (result === "removed") return { ok: true };
  const error = {
    self: "You can't remove yourself. Ask another admin to do it.",
    missing: "That email is no longer an admin.",
    "not-admin": "You are no longer an admin.",
  }[result];
  return { ok: false, error };
}
