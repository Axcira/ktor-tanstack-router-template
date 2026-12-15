/** 一覧画面の 1 ページあたり件数として URL から受け付ける上限。 */
export const MAX_PAGE_LIMIT = 100;

/**
 * URL の検索パラメータを 1 以上の整数に変換する。
 * 数値でない値、0 以下、小数は fallback に置き換え、max を超える値は max に丸める。
 * `?page=0` や `?page=abc` から負数や NaN の offset が API に送られるのを防ぐ。
 */
export function toPositiveInt(
  value: unknown,
  fallback: number,
  max: number = Number.MAX_SAFE_INTEGER,
): number {
  const parsed = typeof value === "string" ? Number(value.trim()) : value;
  if (typeof parsed !== "number" || !Number.isInteger(parsed) || parsed < 1) {
    return fallback;
  }
  return Math.min(parsed, max);
}

/** 一覧画面の page と limit を、API にそのまま渡せる値に正規化する。 */
export function parsePageSearch(
  search: { page?: unknown; limit?: unknown },
  defaults: { page: number; limit: number },
): { page: number; limit: number } {
  return {
    page: toPositiveInt(search.page, defaults.page),
    limit: toPositiveInt(search.limit, defaults.limit, MAX_PAGE_LIMIT),
  };
}
