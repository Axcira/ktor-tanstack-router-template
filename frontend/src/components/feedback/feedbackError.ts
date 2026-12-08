import { ApiError } from "@/api/client";

const FALLBACK = "送信に失敗しました。しばらくしてからもう一度お試しください。";
const RATE_LIMIT =
  "送信回数の上限に達しました。しばらくしてからもう一度お試しください。";

export function feedbackErrorText(error: unknown): string {
  if (
    !(error instanceof ApiError) ||
    !error.data ||
    typeof error.data !== "object"
  ) {
    return error instanceof ApiError && error.status === 429
      ? RATE_LIMIT
      : FALLBACK;
  }
  const body = error.data as { message?: unknown; reasons?: unknown };
  if (Array.isArray(body.reasons)) {
    const reasons = body.reasons.filter(
      (reason): reason is string =>
        typeof reason === "string" && reason.trim().length > 0,
    );
    if (reasons.length > 0) return reasons.join("\n");
  }
  if (typeof body.message === "string" && body.message.trim().length > 0) {
    return body.message;
  }
  if (error.status === 429) return RATE_LIMIT;
  return FALLBACK;
}
