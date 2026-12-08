import assert from "node:assert/strict";
import { test } from "node:test";
import { escapeHtml, singleLine } from "../src/lib/emailSafety";
import { createRateLimiter } from "../src/lib/rateLimit";
import { receivedEmails } from "../src/lib/submissionEmails";
import { checkSubmission } from "../src/lib/submissionRules";

const good = {
  submitterName: "Dr. O'Brien (F3 Boone)",
  submitterEmail: "pax@example.com",
  entryName: "Lt. Dans & Merkins",
  data: { description: "<p>10 reps</p>" },
};

test("typed text cannot add markup or break the subject", () => {
  const hostile = '<a href="https://evil.example">click</a>\r\nBcc: x';
  const emails = receivedEmails("support@f3.test", {
    isEdit: false,
    entryName: hostile,
    submitterName: hostile,
    submitterEmail: "pax@example.com",
    description: '<p>hi <img src="x" onerror="y"> there</p>',
  });

  assert.equal(emails.length, 2);
  for (const email of emails) {
    assert.doesNotMatch(email.html, /<a |<img|onerror/);
    assert.doesNotMatch(email.subject, /[\r\n]/);
  }
  assert.match(emails[0].html, /&lt;a href=&quot;/);
  assert.equal(escapeHtml(`&<>"'`), "&amp;&lt;&gt;&quot;&#39;");
  assert.equal(singleLine("a\n\tb"), "a b");
});

test("ordinary submissions pass", () => {
  assert.equal(checkSubmission(good), null);
});

test("links, bad emails, long and missing values are refused", () => {
  for (const bad of [
    { submitterName: "Verify at https://evil.test" },
    { submitterName: "go to www.evil" },
    { entryName: "Account locked, visit evil-site.com" },
    { entryName: "two\r\nlines" },
    { submitterName: "x".repeat(101) },
    { entryName: "x".repeat(151) },
    { entryName: "  " },
    { submitterName: 7 },
    { submitterEmail: "a@b.com, c@d.com" },
    { submitterEmail: "nope" },
    { data: { description: "x".repeat(100_001) } },
    { data: null },
  ]) {
    assert.notEqual(
      checkSubmission({ ...good, ...bad }),
      null,
      JSON.stringify(bad).slice(0, 80),
    );
  }
});

test("the limit applies per key and expires", () => {
  const allow = createRateLimiter(2, 1000);
  assert.deepEqual(
    [allow("a", 0), allow("a", 1), allow("a", 2), allow("b", 2)],
    [true, true, false, true],
  );
  assert.equal(allow("a", 1001), true);
});
