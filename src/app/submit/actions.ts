"use server";

import {
  createSubmissionInDatabase,
  fetchTagsFromDatabase as apiFetchTagsFromDatabase,
  getEntryByIdFromDatabase,
} from "@/lib/api";
import type {
  NewUserSubmission,
  NewEntrySuggestionData,
  EditEntrySuggestionData,
  Tag,
  EntryWithReferences,
} from "@/lib/types";
import { getClient } from "@/lib/db";
import { transformDbRowToEntry } from "@/lib/api";
import sgMail from "@sendgrid/mail";
import { createRateLimiter } from "@/lib/rateLimit";
import { receivedEmails } from "@/lib/submissionEmails";
import { checkSubmission, MAX_ENTRY_NAME } from "@/lib/submissionRules";
import type { SubmitResult } from "@/lib/submissionResult";

if (process.env.SENDGRID_API_KEY) {
  sgMail.setApiKey(process.env.SENDGRID_API_KEY);
}

/**
 * Sends email notification for new submissions
 */
async function sendSubmissionNotification(
  type: "new" | "edit",
  submissionData: NewEntrySuggestionData | EditEntrySuggestionData,
  submitterEmail: string,
  submitterName: string,
) {
  if (!process.env.SENDGRID_API_KEY) {
    console.warn(
      "SENDGRID_API_KEY not configured - skipping email notification",
    );
    return;
  }

  if (!process.env.FROM_EMAIL) {
    console.warn("FROM_EMAIL not configured - skipping email notification");
    return;
  }

  try {
    const isEdit = type === "edit";
    const entryName = isEdit
      ? (submissionData as EditEntrySuggestionData).entryName
      : (submissionData as NewEntrySuggestionData).name;

    for (const message of receivedEmails(process.env.FROM_EMAIL!, {
      isEdit,
      entryName,
      submitterName,
      submitterEmail,
      description: (submissionData as NewEntrySuggestionData).description,
    })) {
      await sgMail.send(message);
    }
  } catch (error) {
    console.error("Error sending email notification:", error);
    console.error("Email error details:", {
      hasApiKey: !!process.env.SENDGRID_API_KEY,
      hasFromEmail: !!process.env.FROM_EMAIL,
      submitterEmail,
      submitterName,
      entryName:
        type === "edit"
          ? (submissionData as EditEntrySuggestionData).entryName
          : (submissionData as NewEntrySuggestionData).name,
    });
  }
}

/**
 * Fetches a single entry by its ID.
 * @param id The ID of the entry to fetch.
 * @returns A promise that resolves to the matching entry or null if not found.
 */
export async function getEntryById(
  id: string | number,
): Promise<EntryWithReferences | null> {
  return getEntryByIdFromDatabase(String(id));
}

/**
 * Searches for entries by name or alias for autocomplete suggestions.
 * @param query The search string.
 * @returns A promise that resolves to an array of matching entries with references.
 */
export async function searchEntriesByName(
  query: string,
): Promise<EntryWithReferences[]> {
  const client = await getClient();
  try {
    if (!query || query.trim() === "") {
      return [];
    }

    const trimmedQuery = query.trim().toLowerCase();
    const searchQuery = `%${trimmedQuery}%`;

    const res = await client.query(
      `SELECT
            e.id,
            e.title,
            e.definition,
            e.type,
            e.aliases,
            e.video_link,
            e.mentioned_entries,
            ARRAY_AGG(DISTINCT t.id || '::' || t.name) FILTER (WHERE t.id IS NOT NULL) AS tags_array,
            -- More aggressive priority scoring
            CASE 
              -- Exact match on full title gets highest priority
              WHEN LOWER(e.title) = $2 THEN 1
              -- Title equals just the query (for single word titles)
              WHEN LOWER(e.title) = $2 THEN 1
              -- Exact match on individual words in title, prefer if it's the last word
              WHEN $2 = ANY(string_to_array(LOWER(e.title), ' ')) THEN 
                CASE WHEN LOWER(e.title) LIKE '%' || $2 THEN 2 ELSE 3 END
              -- Title starts with query gets fourth priority  
              WHEN LOWER(e.title) LIKE $3 THEN 4
              -- Exact match in aliases gets fifth priority
              WHEN EXISTS (
                SELECT 1 FROM jsonb_array_elements_text(e.aliases::jsonb) AS alias_elem
                WHERE LOWER(alias_elem) = $2
              ) THEN 5
              -- Exact match on words in aliases, prefer if it ends with the query
              WHEN EXISTS (
                SELECT 1 FROM jsonb_array_elements_text(e.aliases::jsonb) AS alias_elem
                WHERE $2 = ANY(string_to_array(LOWER(alias_elem), ' '))
              ) THEN 
                CASE WHEN EXISTS (
                  SELECT 1 FROM jsonb_array_elements_text(e.aliases::jsonb) AS alias_elem
                  WHERE LOWER(alias_elem) LIKE '%' || $2
                ) THEN 6 ELSE 7 END
              -- Alias starts with query gets eighth priority
              WHEN EXISTS (
                SELECT 1 FROM jsonb_array_elements_text(e.aliases::jsonb) AS alias_elem  
                WHERE LOWER(alias_elem) LIKE $3
              ) THEN 8
              -- Title contains query gets ninth priority
              WHEN LOWER(e.title) LIKE $1 THEN 9
              -- Alias contains query gets lowest priority
              ELSE 10
            END as priority,
            -- Prefer shorter titles and titles ending with the search term
            LENGTH(e.title) as title_length,
            -- Boost score for titles ending with the search term
            CASE WHEN LOWER(e.title) LIKE '%' || $2 THEN 0 ELSE 1 END as ending_boost
         FROM
            entries e
         LEFT JOIN
            entry_tags et ON e.id = et.entry_id
         LEFT JOIN
            tags t ON et.tag_id = t.id
         WHERE
            LOWER(e.title) LIKE $1 
            OR EXISTS (
              SELECT 1 FROM jsonb_array_elements_text(e.aliases::jsonb) AS alias_elem
              WHERE LOWER(alias_elem) LIKE $1
            )
         GROUP BY
            e.id, e.title, e.definition, e.type, e.aliases, e.video_link, e.mentioned_entries
         ORDER BY
            priority ASC, ending_boost ASC, title_length ASC, e.title ASC
         LIMIT 10`,
      [searchQuery, trimmedQuery, `${trimmedQuery}%`],
    );

    return res.rows.map((row) =>
      transformDbRowToEntry(row),
    ) as EntryWithReferences[];
  } catch (error) {
    console.error("Failed to search entries by name:", error);
    throw new Error("Failed to search entries.");
  } finally {
    client.release();
  }
}

// Per server instance; see createRateLimiter. There is no per-sender limit
// because the caller's real address can't be told apart from proxy hops here.
const HOUR = 60 * 60 * 1000;
const perRecipient = createRateLimiter(5, HOUR);
const overall = createRateLimiter(100, HOUR);

function withinLimits(email: string): boolean {
  return perRecipient(email.trim().toLowerCase()) && overall("all");
}

async function acceptSubmission(
  type: "new" | "edit",
  submission: NewUserSubmission<
    NewEntrySuggestionData | EditEntrySuggestionData
  >,
  entryName: unknown,
): Promise<SubmitResult> {
  const { submitterName, submitterEmail, data } = submission;
  const error = checkSubmission({
    submitterName,
    submitterEmail,
    entryName,
    data,
  });
  if (error) return { ok: false, error };
  if (!withinLimits(submitterEmail)) {
    return {
      ok: false,
      error: "Too many submissions just now. Please try again in an hour.",
    };
  }

  await createSubmissionInDatabase({ ...submission, submissionType: type });

  // Send email notification after successful submission
  await sendSubmissionNotification(type, data, submitterEmail, submitterName);
  return { ok: true };
}

/**
 * Submits a new entry suggestion to the database.
 * @param submission The new user submission data.
 */
export async function submitNewEntrySuggestion(
  submission: NewUserSubmission<NewEntrySuggestionData>,
): Promise<SubmitResult> {
  return acceptSubmission("new", submission, submission.data?.name);
}

/**
 * Submits an edit suggestion for an existing entry to the database.
 * @param submission The edit user submission data.
 */
export async function submitEditEntrySuggestion(
  submission: NewUserSubmission<EditEntrySuggestionData>,
): Promise<SubmitResult> {
  // The emailed name comes from the database, never from the caller.
  const entry = await getEntryByIdFromDatabase(
    String(submission.data?.entryId),
  );
  if (!entry) return { ok: false, error: "That entry no longer exists." };

  const newName = submission.data.changes?.name;
  if (newName !== undefined && String(newName).length > MAX_ENTRY_NAME) {
    return { ok: false, error: "Please shorten the new entry name." };
  }

  return acceptSubmission(
    "edit",
    { ...submission, data: { ...submission.data, entryName: entry.name } },
    // Existing names are trusted, so only their length and presence matter.
    "existing entry",
  );
}

/**
 * Fetches all available tags from the database.
 * @returns A promise that resolves to an array of Tag objects.
 */
export async function fetchAllTags(): Promise<Tag[]> {
  return apiFetchTagsFromDatabase();
}
