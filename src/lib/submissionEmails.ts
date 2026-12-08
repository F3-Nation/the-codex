import { htmlToPlainText } from "./csv";
import { escapeHtml, singleLine } from "./emailSafety";

interface Received {
  isEdit: boolean;
  entryName: string;
  submitterName: string;
  submitterEmail: string;
  description?: string;
}

/** The confirmation to the submitter and the notice to the support inbox. */
export function receivedEmails(from: string, s: Received) {
  const kind = s.isEdit ? "edit suggestion" : "new entry suggestion";
  const entry = escapeHtml(s.entryName);
  const description = s.isEdit
    ? "Edit to existing entry"
    : `${htmlToPlainText(s.description || "").slice(0, 200)}...`;

  return [
    {
      to: s.submitterEmail,
      from,
      subject: singleLine(`Submission Received: ${s.entryName}`),
      html: `
        <h2>Thank you for your submission!</h2>
        <p>Hi ${escapeHtml(s.submitterName)},</p>
        <p>We've received your ${kind} for "<strong>${entry}</strong>".</p>
        <p>Our team will review it and get back to you soon.</p>
        <br>
        <p>Thanks for contributing to the F3 community!</p>
      `,
    },
    {
      to: from,
      from,
      subject: singleLine(
        `New ${s.isEdit ? "Edit" : "Entry"} Submission: ${s.entryName}`,
      ),
      html: `
        <h2>New Submission Received</h2>
        <p><strong>Type:</strong> ${s.isEdit ? "Edit Suggestion" : "New Entry"}</p>
        <p><strong>Entry:</strong> ${entry}</p>
        <p><strong>Submitter:</strong> ${escapeHtml(s.submitterName)} (${escapeHtml(s.submitterEmail)})</p>
        <p><strong>Description:</strong> ${escapeHtml(description)}</p>
        <br>
        <p>Please review this submission in the admin panel.</p>
      `,
    },
  ];
}
