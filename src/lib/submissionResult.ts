/** Another admin already approved or rejected the submission. */
export class SubmissionAlreadyHandledError extends Error {
  constructor(id: number) {
    super(`Submission with ID ${id} is no longer pending.`);
    this.name = "SubmissionAlreadyHandledError";
  }
}

// Returned rather than thrown, since thrown messages are hidden in production.
export type SubmissionResult = { ok: true } | { ok: false; handled: true };

export type SubmitResult = { ok: true } | { ok: false; error: string };
