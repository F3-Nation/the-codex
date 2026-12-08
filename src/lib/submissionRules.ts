import { normalizeAdminEmail } from "./adminEmail";

export const MAX_PERSON_NAME = 100;
export const MAX_ENTRY_NAME = 150;
export const MAX_SUBMISSION_CHARS = 100_000;

// Mail clients turn bare addresses into links, so escaping alone is not enough
// for values that are emailed to an unverified address.
const LOOKS_LIKE_LINK =
  /:\/\/|\bwww\.|\b[a-z0-9-]+\.(?:com|net|org|io|co|ru|cn|info|biz|xyz|top|ly|me|app|link|click)\b/i;

function checkName(value: unknown, label: string, max: number): string | null {
  if (typeof value !== "string" || !value.trim()) {
    return `Please enter ${label}.`;
  }
  if (value.length > max) {
    return `Please keep ${label} under ${max} characters.`;
  }
  if (LOOKS_LIKE_LINK.test(value) || /[\u0000-\u001f\u007f]/.test(value)) {
    return `Please remove links and special characters from ${label}.`;
  }
  return null;
}

/** An error message for the submitter, or null if the submission is fine. */
export function checkSubmission(submission: {
  submitterName?: unknown;
  submitterEmail?: unknown;
  entryName?: unknown;
  data?: unknown;
}): string | null {
  const nameError =
    checkName(submission.submitterName, "your name", MAX_PERSON_NAME) ??
    checkName(submission.entryName, "the entry name", MAX_ENTRY_NAME);
  if (nameError) return nameError;
  if (!normalizeAdminEmail(submission.submitterEmail)) {
    return "Please enter a valid email address.";
  }
  if (
    !submission.data ||
    typeof submission.data !== "object" ||
    JSON.stringify(submission.data).length > MAX_SUBMISSION_CHARS
  ) {
    return "That submission is too large. Please shorten it.";
  }
  return null;
}
