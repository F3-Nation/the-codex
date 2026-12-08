import type { AnyEntry } from "./types";

// Quoted attribute values may contain ">", so they are matched as a whole.
const HTML_TAG = /<\/?[a-z][a-z0-9-]*(?:\s(?:"[^"]*"|'[^']*'|[^'">])*)?\/?>/gi;

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, body) => {
    if (body[0] !== "#") return NAMED_ENTITIES[body.toLowerCase()] ?? match;
    const hex = body[1].toLowerCase() === "x";
    const code = parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10);
    return code <= 0x10ffff ? String.fromCodePoint(code) : match;
  });
}

/** Turns a rich-text description into readable plain text. */
export function htmlToPlainText(html: string): string {
  const text = html
    .replace(/<li\b[^>]*>\s*(?:<p\b[^>]*>)?/gi, "\n• ")
    .replace(/(?:<\/p>\s*)?<\/li>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:td|th)>\s*(?=<(?:td|th)\b)/gi, " | ")
    .replace(/<\/(?:tr|ul|ol)>/gi, "\n")
    .replace(/<\/(?:p|h[1-6]|blockquote|pre|table)>/gi, "\n\n")
    .replace(HTML_TAG, "");

  return decodeEntities(text)
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function csvField(value: string): string {
  // Spreadsheets run a cell that starts with these as a formula.
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function entriesToCsv(entries: AnyEntry[]): string {
  const rows = entries.map((entry) => [
    entry.id,
    entry.name,
    htmlToPlainText(entry.description || ""),
    (entry.aliases || [])
      .map((alias) => (typeof alias === "string" ? alias : alias.name))
      .join("; "),
  ]);

  return [["ID", "Name", "Description", "Aliases"], ...rows]
    .map((row) => row.map((value) => csvField(String(value ?? ""))).join(","))
    .join("\r\n");
}

export function exportToCSV(entries: AnyEntry[], filename: string) {
  if (!entries || entries.length === 0) {
    return;
  }

  // The byte order mark makes Excel read the file as UTF-8.
  const blob = new Blob(["﻿", entriesToCsv(entries)], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.visibility = "hidden";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
