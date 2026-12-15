import { describe, expect, it } from "vitest";
import { MAX_PAGE_LIMIT, parsePageSearch, toPositiveInt } from "./search";

describe("toPositiveInt", () => {
  it("1 以上の整数はそのまま返す", () => {
    expect(toPositiveInt(3, 1)).toBe(3);
    expect(toPositiveInt("4", 1)).toBe(4);
  });

  it("0 以下、数値でない値、小数、空は既定値にする", () => {
    for (const value of [
      0,
      -2,
      "0",
      "-1",
      "abc",
      "",
      1.5,
      Number.NaN,
      null,
      undefined,
      {},
    ]) {
      expect(toPositiveInt(value, 7)).toBe(7);
    }
  });

  it("上限を超える値は上限に丸める", () => {
    expect(toPositiveInt(500, 10, 100)).toBe(100);
  });
});

describe("parsePageSearch", () => {
  const defaults = { page: 1, limit: 10 };

  it("不正な page と limit から負数や NaN を作らない", () => {
    expect(parsePageSearch({ page: "0", limit: "abc" }, defaults)).toEqual(
      defaults,
    );
    expect(parsePageSearch({ page: -3, limit: -1 }, defaults)).toEqual(
      defaults,
    );
  });

  it("limit は上限で丸める", () => {
    expect(parsePageSearch({ page: 2, limit: 10_000 }, defaults)).toEqual({
      page: 2,
      limit: MAX_PAGE_LIMIT,
    });
  });
});
