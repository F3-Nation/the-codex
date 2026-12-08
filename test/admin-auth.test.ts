import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import {
  ADMIN_SESSION_TTL_SECONDS,
  createSessionToken,
  resolveAdminEmail,
  verifySessionToken,
} from "../src/lib/adminSessionToken";
import { normalizeAdminEmail } from "../src/lib/adminEmail";

const secret = "test-secret";
const email = "admin@example.com";

test("accepts a token it signed", () => {
  const token = createSessionToken(email, secret);
  assert.equal(verifySessionToken(token, secret), email);
});

test("rejects missing, forged and tampered tokens", () => {
  const token = createSessionToken(email, secret);
  const [, signature] = token.split(".");
  const forged = Buffer.from(
    JSON.stringify({ email: "intruder@example.com", exp: Date.now() + 60000 }),
  ).toString("base64url");

  for (const bad of [
    undefined,
    "",
    "nonsense",
    `${token}.extra`,
    forged,
    `${forged}.${signature}`,
    createSessionToken(email, "other-secret"),
  ]) {
    assert.equal(verifySessionToken(bad, secret), null, String(bad));
  }
  assert.equal(verifySessionToken(token, ""), null);
});

test("rejects an expired token", () => {
  const issued = Date.now() - ADMIN_SESSION_TTL_SECONDS * 1000 - 1;
  const token = createSessionToken(email, secret, issued);
  assert.equal(verifySessionToken(token, secret), null);
});

test("will not sign without a secret", () => {
  assert.throws(() => createSessionToken(email, ""));
});

test("a removed admin loses access with a still-valid token", async () => {
  const token = createSessionToken(email, secret);
  assert.equal(await resolveAdminEmail(token, secret, async () => true), email);
  assert.equal(await resolveAdminEmail(token, secret, async () => false), null);
});

test("every admin server action checks the session first", () => {
  const files = readdirSync("src/app/admin", { recursive: true })
    .map(String)
    .filter((name) => name.endsWith("actions.ts"))
    .map((name) => `src/app/admin/${name}`);
  assert.ok(files.length >= 2);

  for (const file of files) {
    const source = readFileSync(file, "utf8");
    const bodies = source.split(/^export (?!type )/m).slice(1);
    assert.ok(bodies.length > 0);

    for (const body of bodies) {
      assert.match(
        body,
        /^async function \w+\([\s\S]*?\{\n {2}(?:const \w+ = )?await requireAdmin\(\);\n/,
        `unguarded export in ${file}: ${body.split("\n")[0]}`,
      );
    }
  }
});

test("admin emails are normalised and validated", () => {
  assert.equal(normalizeAdminEmail("  New.Admin@F3.com "), "new.admin@f3.com");
  for (const bad of ["", "name", "a@b", "a b@c.com", "a@b.com,c@d.com", 7]) {
    assert.equal(normalizeAdminEmail(bad), null, String(bad));
  }
});
