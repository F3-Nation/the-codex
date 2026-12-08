// src/app/admin/actions.ts
"use server";

import {
  fetchAllEntries as apiFetchAllEntries,
  createEntryInDatabase as apiCreateEntryInDatabase,
  updateEntryInDatabase as apiUpdateEntryInDatabase,
  deleteEntryFromDatabase as apiDeleteEntryFromDatabase,
  fetchTagsFromDatabase as apiFetchTagsFromDatabase,
  createTagInDatabase as apiCreateTagInDatabase,
  updateTagInDatabase as apiUpdateTagInDatabase,
  deleteTagFromDatabase as apiDeleteTagFromDatabase,
  fetchPendingSubmissionsFromDatabase as apiFetchPendingSubmissionsFromDatabase,
  updateSubmissionStatusInDatabase as apiUpdateSubmissionStatusInDatabase,
  applyApprovedSubmissionToDatabase as apiApplyApprovedSubmissionToDatabase,
  getEntryByIdFromDatabase as apiGetEntryByIdFromDatabase,
} from "@/lib/api";
import { requireAdmin } from "@/lib/adminSession";
import {
  SubmissionAlreadyHandledError,
  type SubmissionResult,
} from "@/lib/submissionResult";
import type {
  AnyEntry,
  ExiconEntry,
  NewEntrySuggestionData,
  Tag,
  UserSubmissionBase,
  EditEntrySuggestionData,
} from "@/lib/types";
import sgMail from "@sendgrid/mail";
import { escapeHtml, singleLine } from "@/lib/emailSafety";

if (process.env.SENDGRID_API_KEY) {
  sgMail.setApiKey(process.env.SENDGRID_API_KEY);
}

/**
 * Sends status update email to submitter
 */
async function sendStatusUpdateNotification(
  submission: UserSubmissionBase<any>,
  status: "approved" | "rejected",
  rejectionReason?: string,
) {
  if (!process.env.SENDGRID_API_KEY) {
    return;
  }

  if (!process.env.FROM_EMAIL) {
    return;
  }

  const isEdit = submission.submissionType === "edit";
  const entryName = isEdit
    ? (submission.data as EditEntrySuggestionData).entryName
    : (submission.data as NewEntrySuggestionData).name;

  try {
    // Email to submitter
    const submitterMsg = {
      to: submission.submitterEmail,
      from: process.env.FROM_EMAIL!,
      subject: singleLine(
        `Submission ${status === "approved" ? "Approved" : "Update"}: ${entryName}`,
      ),
      html:
        status === "approved"
          ? `
          <h2>Great news!</h2>
          <p>Hi ${escapeHtml(submission.submitterName)},</p>
          <p>Your ${isEdit ? "edit suggestion" : "entry suggestion"} for "<strong>${escapeHtml(entryName)}</strong>" has been <strong>approved</strong> and is now live!</p>
          <p>Thank you for contributing to the F3 community.</p>
          <br>
          <p>Keep the suggestions coming!</p>
        `
          : `
          <h2>Submission Update</h2>
          <p>Hi ${escapeHtml(submission.submitterName)},</p>
          <p>Thank you for your ${isEdit ? "edit suggestion" : "entry suggestion"} for "<strong>${escapeHtml(entryName)}</strong>".</p>
          <p>After careful review, we've decided not to implement this suggestion at this time.</p>
          ${
            rejectionReason
              ? `
          <div style="background-color: #f3f4f6; border-left: 4px solid #ef4444; padding: 12px 16px; margin: 16px 0;">
            <p style="margin: 0; font-weight: bold; color: #1f2937;">Feedback from our team:</p>
            <p style="margin: 8px 0 0 0; color: #374151;">${escapeHtml(rejectionReason).replace(/\n/g, "<br>")}</p>
          </div>
          `
              : ""
          }
          <p>We appreciate your contribution and encourage you to keep sharing ideas with the F3 community.</p>
          <hr style="margin: 24px 0; border: none; border-top: 1px solid #e5e7eb;">
          <p style="font-size: 14px; color: #6b7280;">
            <strong>Have questions or want to discuss this further?</strong><br>
            Feel free to reach out to us at <a href="mailto:${process.env.FROM_EMAIL || "support.codex@f3nation.com"}" style="color: #3b82f6;">${process.env.FROM_EMAIL || "support.codex@f3nation.com"}</a>
          </p>
        `,
    };

    await sgMail.send(submitterMsg);

    // Email to admin for record-keeping
    const adminMsg = {
      to: process.env.FROM_EMAIL!,
      from: process.env.FROM_EMAIL!,
      subject: singleLine(
        `Submission ${status === "approved" ? "✅ Approved" : "❌ Rejected"}: ${entryName}`,
      ),
      html: `
        <h2>Submission ${status === "approved" ? "Approved" : "Rejected"}</h2>
        <p><strong>Action:</strong> ${status === "approved" ? "✅ APPROVED" : "❌ REJECTED"}</p>
        <p><strong>Type:</strong> ${isEdit ? "Edit Suggestion" : "New Entry"}</p>
        <p><strong>Entry:</strong> ${escapeHtml(entryName)}</p>
        <p><strong>Submitter:</strong> ${escapeHtml(submission.submitterName)} (${escapeHtml(submission.submitterEmail)})</p>
        <p><strong>Submission ID:</strong> ${submission.id}</p>
        <br>
        ${
          status === "approved"
            ? '<p style="color: #22c55e; font-weight: bold;">✅ This entry is now live in the Codex!</p>'
            : '<p style="color: #ef4444;">This submission has been declined.</p>'
        }
        <hr>
        <p style="color: #666; font-size: 12px;">
          This is an automated notification for admin record-keeping.
        </p>
      `,
    };

    await sgMail.send(adminMsg);
  } catch (error) {
    console.error("Status update email error details:", {
      hasApiKey: !!process.env.SENDGRID_API_KEY,
      hasFromEmail: !!process.env.FROM_EMAIL,
      submitterEmail: submission.submitterEmail,
      submitterName: submission.submitterName,
      status,
      entryName,
    });
  }
}

export async function fetchAllEntries(): Promise<AnyEntry[]> {
  await requireAdmin();
  return apiFetchAllEntries();
}

export async function createEntryInDatabase(
  entry: Omit<AnyEntry, "id" | "linkedDescriptionHtml"> & { id?: string },
): Promise<AnyEntry> {
  await requireAdmin();
  const aliasesAsStrings: string[] = (entry.aliases || []).map((alias) =>
    typeof alias === "string" ? alias : alias.name,
  );

  let tagsAsStrings: string[];
  if (entry.type === "exicon") {
    tagsAsStrings = ((entry as ExiconEntry).tags || []).map((tag) => tag.name);
  } else {
    tagsAsStrings = [];
  }

  const mentionedEntries: string[] = entry.mentionedEntries || [];
  const newEntryData: NewEntrySuggestionData & { id?: string } = {
    name: entry.name,
    description: entry.description,
    aliases: aliasesAsStrings,
    entryType: entry.type,
    tags: tagsAsStrings,
    videoLink: (entry as ExiconEntry).videoLink,
    mentionedEntries: mentionedEntries,
    id: entry.id,
  };

  return apiCreateEntryInDatabase(newEntryData);
}

export async function updateEntryInDatabase(
  entry: AnyEntry,
): Promise<AnyEntry> {
  await requireAdmin();
  return apiUpdateEntryInDatabase(entry);
}

export async function deleteEntryFromDatabase(
  id: string | number,
): Promise<void> {
  await requireAdmin();
  return apiDeleteEntryFromDatabase(id);
}

export async function fetchTagsFromDatabase(): Promise<Tag[]> {
  await requireAdmin();
  return apiFetchTagsFromDatabase();
}

export async function createTagInDatabase(name: string): Promise<Tag> {
  await requireAdmin();
  return apiCreateTagInDatabase(name);
}

export async function updateTagInDatabase(
  id: string,
  name: string,
): Promise<Tag> {
  await requireAdmin();
  return apiUpdateTagInDatabase(id, name);
}

export async function deleteTagFromDatabase(id: string): Promise<void> {
  await requireAdmin();
  return apiDeleteTagFromDatabase(id);
}

export async function fetchPendingSubmissionsFromDatabase(): Promise<
  UserSubmissionBase<any>[]
> {
  await requireAdmin();
  return apiFetchPendingSubmissionsFromDatabase();
}

export async function updateSubmissionStatusInDatabase(
  id: number,
  status: "pending" | "approved" | "rejected",
  submission?: UserSubmissionBase<any>,
  rejectionReason?: string,
): Promise<SubmissionResult> {
  await requireAdmin();
  try {
    await apiUpdateSubmissionStatusInDatabase(id, status, rejectionReason);
  } catch (error) {
    if (error instanceof SubmissionAlreadyHandledError) {
      return { ok: false, handled: true };
    }
    throw error;
  }

  // Send email notification if submission data is provided and status is approved/rejected
  if (submission && (status === "approved" || status === "rejected")) {
    await sendStatusUpdateNotification(submission, status, rejectionReason);
  }
  return { ok: true };
}

export async function applyApprovedSubmissionToDatabase(
  submission: UserSubmissionBase<any>,
): Promise<SubmissionResult> {
  await requireAdmin();
  try {
    await apiApplyApprovedSubmissionToDatabase(submission);
  } catch (error) {
    if (error instanceof SubmissionAlreadyHandledError) {
      return { ok: false, handled: true };
    }
    throw error;
  }

  // The email is sent by updateSubmissionStatusInDatabase, called after this.
  return { ok: true };
}

export async function fetchEntryById(
  id: string | number,
): Promise<AnyEntry | null> {
  await requireAdmin();
  return apiGetEntryByIdFromDatabase(String(id));
}
