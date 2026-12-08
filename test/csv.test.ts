import assert from "node:assert/strict";
import { test } from "node:test";
import csvParser from "csv-parser";
import { Readable } from "node:stream";
import { entriesToCsv, htmlToPlainText } from "../src/lib/csv";
import type { AnyEntry } from "../src/lib/types";

async function parse(csv: string): Promise<Record<string, string>[]> {
  const rows: Record<string, string>[] = [];
  for await (const row of Readable.from([csv]).pipe(
    csvParser({ strict: true }),
  )) {
    rows.push(row);
  }
  return rows;
}

const entry = (fields: Partial<AnyEntry>) =>
  ({
    id: "e1",
    name: "Test",
    description: "",
    type: "exicon",
    ...fields,
  }) as AnyEntry;

test("quotes, commas and newlines stay inside their column", async () => {
  const rows = await parse(
    entriesToCsv([
      entry({
        name: 'The "Burpee", slow',
        description: '<p>"Get Lucky" by Daft Punk, twice</p><p>\\ done</p>',
        aliases: [{ name: "One" }, { name: "Two" }],
      }),
    ]),
  );

  assert.deepEqual(rows, [
    {
      ID: "e1",
      Name: 'The "Burpee", slow',
      Description: '"Get Lucky" by Daft Punk, twice\n\n\\ done',
      Aliases: "One; Two",
    },
  ]);
});

test("HTML becomes readable text", () => {
  assert.equal(
    htmlToPlainText("<p>Do 10 reps.</p><p>Then run 100 yards.</p>"),
    "Do 10 reps.\n\nThen run 100 yards.",
  );
  assert.equal(
    htmlToPlainText(
      "<ul><li><p>Squats &amp; merkins</p></li><li><p>Run</p></li></ul>",
    ),
    "• Squats & merkins\n• Run",
  );
  assert.equal(
    htmlToPlainText(
      '<p>See <span class="mention" data-entry-description="a > b">@Merkin</span>&nbsp;now</p>',
    ),
    "See @Merkin now",
  );
  assert.equal(
    htmlToPlainText("<table><tr><td>1</td><td>2</td></tr></table>"),
    "1 | 2",
  );
});

test("keeps plain text, including angle brackets that are not tags", () => {
  assert.equal(
    htmlToPlainText("Line one\nreps < 5 > 2 &lt;b&gt;"),
    "Line one\nreps < 5 > 2 <b>",
  );
});

test("formula-like values are neutralised", async () => {
  const [row] = await parse(entriesToCsv([entry({ name: "=1+1" })]));
  assert.equal(row.Name, "'=1+1");
});
