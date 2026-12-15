export const FEEDBACK_DRAFT_KEY = "axcira.feedback.draft";

export function readFeedbackDraft(): string {
  try {
    return localStorage.getItem(FEEDBACK_DRAFT_KEY) ?? "";
  } catch {
    return "";
  }
}

export function writeFeedbackDraft(text: string): void {
  try {
    if (text.length === 0) {
      localStorage.removeItem(FEEDBACK_DRAFT_KEY);
    } else {
      localStorage.setItem(FEEDBACK_DRAFT_KEY, text);
    }
  } catch {
    // Private mode and blocked storage should not stop the form.
  }
}
