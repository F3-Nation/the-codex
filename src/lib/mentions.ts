// Quoted attribute values may contain ">", so they are matched as a whole.
const SPAN_TAG = /<span\b(?:"[^"]*"|'[^']*'|[^'">])*>/gi;

/** IDs of the entries linked by mention spans in a rich-text description. */
export function mentionIdsFromHtml(html: string): string[] {
  const ids = new Set<string>();
  for (const [tag] of (html || "").matchAll(SPAN_TAG)) {
    if (!/\sclass="(?:[^"]*\s)?mention(?:\s[^"]*)?"/.test(tag)) continue;
    const id = tag.match(/\sdata-id="([^"]+)"/)?.[1];
    if (id) ids.add(id.replace(/&amp;/g, "&"));
  }
  return [...ids];
}

/**
 * Every entry an entry links to. The saved list can be missing links that are
 * in the description, so both are looked up.
 */
export function linkedEntryIds(entry: {
  mentionedEntries?: string[];
  description: string;
}): string[] {
  return [
    ...new Set([
      ...(entry.mentionedEntries || []),
      ...mentionIdsFromHtml(entry.description),
    ]),
  ];
}

/**
 * The section a linked entry lives in. A mention span's data-type is always
 * "mention", so it says nothing about the target.
 */
export function mentionEntryType(
  knownType: string | undefined,
  id: string,
): "exicon" | "lexicon" {
  if (knownType === "exicon" || knownType === "lexicon") return knownType;
  // The entry page redirects to the right section if this guess is wrong.
  return id.startsWith("lexicon-") ? "lexicon" : "exicon";
}
