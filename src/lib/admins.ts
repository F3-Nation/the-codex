import "server-only";
import type { PoolClient } from "pg";
import { getClient } from "./db";

export interface Admin {
  email: string;
  addedAt: Date | null;
  // Undefined while the column has not been added to the database; null when
  // there is nothing recorded for this admin.
  addedBy?: string | null;
  name?: string | null;
  lastSignInAt?: Date | null;
}

export async function listAdmins(): Promise<Admin[]> {
  const client = await getClient();
  try {
    // "*" so the list still loads before db/admin-details.sql is applied.
    const result = await client.query(
      "SELECT * FROM codex.admins ORDER BY LOWER(email)",
    );
    return result.rows.map((row) => ({
      email: row.email,
      addedAt: row.created_at ?? null,
      addedBy: row.added_by,
      name: row.f3_name,
      lastSignInAt: row.last_sign_in_at,
    }));
  } finally {
    client.release();
  }
}

async function adminColumns(client: PoolClient): Promise<Set<string>> {
  const result = await client.query(
    "SELECT column_name FROM information_schema.columns WHERE table_schema = 'codex' AND table_name = 'admins'",
  );
  return new Set(result.rows.map((row) => row.column_name));
}

/** Records the name F3 sent and the time. Never blocks a sign-in. */
export async function recordAdminSignIn(
  email: string,
  name: string | undefined,
): Promise<void> {
  try {
    const client = await getClient();
    try {
      const columns = await adminColumns(client);
      if (columns.has("last_sign_in_at")) {
        await client.query(
          "UPDATE codex.admins SET last_sign_in_at = NOW() WHERE LOWER(email) = LOWER($1)",
          [email],
        );
      }
      if (columns.has("f3_name") && name) {
        await client.query(
          "UPDATE codex.admins SET f3_name = $2 WHERE LOWER(email) = LOWER($1)",
          [email, name],
        );
      }
    } finally {
      client.release();
    }
  } catch (error) {
    console.error("Failed to record admin sign-in:", error);
  }
}

// Changes are serialised so checks and writes cannot interleave.
async function withAdminLock<T>(
  work: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await getClient();
  try {
    await client.query("BEGIN");
    await client.query("LOCK TABLE codex.admins IN SHARE ROW EXCLUSIVE MODE");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function isListed(client: PoolClient, email: string): Promise<boolean> {
  const result = await client.query(
    "SELECT 1 FROM codex.admins WHERE LOWER(email) = LOWER($1) LIMIT 1",
    [email],
  );
  return (result.rowCount ?? 0) > 0;
}

export async function addAdmin(
  email: string,
  actor: string,
): Promise<"added" | "exists"> {
  return withAdminLock(async (client) => {
    if (await isListed(client, email)) return "exists";
    await client.query(
      "INSERT INTO codex.admins (email, created_at, updated_at) VALUES ($1, NOW(), NOW())",
      [email],
    );
    if ((await adminColumns(client)).has("added_by")) {
      await client.query(
        "UPDATE codex.admins SET added_by = $2 WHERE LOWER(email) = LOWER($1)",
        [email, actor],
      );
    }
    return "added";
  });
}

/**
 * Removes `email` on behalf of `actor`. Because the actor must still be an
 * admin and cannot remove themselves, at least one admin always remains.
 */
export async function removeAdmin(
  email: string,
  actor: string,
): Promise<"removed" | "missing" | "self" | "not-admin"> {
  if (email.toLowerCase() === actor.toLowerCase()) return "self";
  return withAdminLock(async (client) => {
    if (!(await isListed(client, actor))) return "not-admin";
    const result = await client.query(
      "DELETE FROM codex.admins WHERE LOWER(email) = LOWER($1)",
      [email],
    );
    return (result.rowCount ?? 0) > 0 ? "removed" : "missing";
  });
}
