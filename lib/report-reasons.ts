export const REPORT_REASONS = [
  "Spam",
  "Harassment",
  "Hate speech",
  "Misinformation",
  "Inappropriate content",
  "Copyright violation",
  "Violence",
  "Other",
] as const;

/**
 * Why a whole account is reported (as opposed to one post or comment it wrote). Fake and
 * impersonating accounts come first: on a professional network they're the most common.
 * The app and the website show friendlier labels for these values.
 */
export const PERSON_REPORT_REASONS = [
  "Fake account",
  "Impersonation",
  "Spam or scam",
  "Harassment",
  "Hate speech",
  "Inappropriate profile",
  "Other",
] as const;

export type PersonReportReason = (typeof PERSON_REPORT_REASONS)[number];

/** What people see for each value, with a short second line (the website dialog and the admin). */
export const PERSON_REPORT_LABELS: Record<PersonReportReason, { label: string; hint?: string }> = {
  "Fake account": { label: "Fake account", hint: "Not a real person or company" },
  Impersonation: { label: "Pretending to be someone", hint: "Uses someone else's name or photo" },
  "Spam or scam": { label: "Spam or scam", hint: "Mass messages, fake offers, asking for money" },
  Harassment: { label: "Harassment or bullying", hint: "Targets me or someone else" },
  "Hate speech": { label: "Hate speech", hint: "Attacks people for who they are" },
  "Inappropriate profile": { label: "Inappropriate profile", hint: "Photo, name, headline or bio" },
  Other: { label: "Something else" },
};
