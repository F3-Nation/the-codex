import assert from "node:assert/strict";
import { test } from "node:test";
import {
  linkedEntryIds,
  mentionEntryType,
  mentionIdsFromHtml,
} from "../src/lib/mentions";

const id = "exicon-1753308837185-peter-parker-(and-parker-peter)";
const span = `<span data-type="mention" class="mention" data-id="${id}" data-label="Old Name">@Old Name</span>`;

test("finds the entries linked in a description", () => {
  assert.deepEqual(mentionIdsFromHtml(`<p>Like ${span} and ${span}</p>`), [id]);
  assert.deepEqual(
    mentionIdsFromHtml(
      '<span data-entry-description="a > b" class="x mention" data-id="a&amp;b">@A</span>',
    ),
    ["a&b"],
  );
  assert.deepEqual(
    mentionIdsFromHtml(
      '<span class="entry-mention" data-id="nope">x</span><span data-id="no">y</span>',
    ),
    [],
  );
});

test("looks up links missing from the saved list", () => {
  assert.deepEqual(
    linkedEntryIds({ mentionedEntries: [], description: span }),
    [id],
  );
  assert.deepEqual(
    linkedEntryIds({ mentionedEntries: ["saved", id], description: span }),
    ["saved", id],
  );
  assert.deepEqual(linkedEntryIds({ description: "plain @text" }), []);
});

test("never builds a link to a section that does not exist", () => {
  assert.equal(mentionEntryType("lexicon", id), "lexicon");
  assert.equal(mentionEntryType(undefined, id), "exicon");
  assert.equal(mentionEntryType(undefined, "lexicon-1-term"), "lexicon");
  assert.equal(mentionEntryType("mention", "unknown"), "exicon");
});
