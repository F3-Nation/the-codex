import "server-only";
import type { PoolClient } from "pg";
import { getClient } from "./db";

export interface Admin {
  email: string;
}

export async function listAdmins(): Promise<Admin[]> {
  const client = await getClient();
  try {
    const result = await client.query(
      "SELECT email FROM codex.admins ORDER BY LOWER(email)",
    );
    return result.rows;
  } finally {
    client.release();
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

export async function addAdmin(email: string): Promise<"added" | "exists"> {
  return withAdminLock(async (client) => {
    if (await isListed(client, email)) return "exists";
    await client.query(
      "INSERT INTO codex.admins (email, created_at, updated_at) VALUES ($1, NOW(), NOW())",
      [email],
    );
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
