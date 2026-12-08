import { describe, expect, it } from "vitest";
import { ApiError } from "@/api/client";
import { fitWithin, MAX_IMAGE_EDGE } from "./compressImage";
import { pageLabel, readPageContext } from "./context";
import { feedbackErrorText } from "./feedbackError";

describe("fitWithin", () => {
  it("leaves small images alone and scales the long edge down", () => {
    expect(fitWithin(800, 600, MAX_IMAGE_EDGE)).toEqual({
      width: 800,
      height: 600,
    });
    expect(fitWithin(3840, 2160, MAX_IMAGE_EDGE)).toEqual({
      width: 1920,
      height: 1080,
    });
  });
});

describe("readPageContext", () => {
  it("reads the app scroller, viewport, and page url", () => {
    document.body.innerHTML = '<div data-app-scroll id="scroller"></div>';
    const scroller = document.getElementById("scroller");
    if (!(scroller instanceof HTMLElement)) throw new Error("missing scroller");
    Object.defineProperty(scroller, "scrollTop", {
      value: 240,
      configurable: true,
    });
    Object.defineProperty(scroller, "scrollLeft", {
      value: 12,
      configurable: true,
    });
    Object.defineProperty(scroller, "scrollHeight", {
      value: 2000,
      configurable: true,
    });
    Object.defineProperty(scroller, "clientHeight", {
      value: 800,
      configurable: true,
    });
    Object.defineProperty(window, "innerWidth", {
      value: 1440,
      configurable: true,
    });
    Object.defineProperty(window, "innerHeight", {
      value: 900,
      configurable: true,
    });

    const context = readPageContext();
    expect(context.pageUrl).toContain("http");
    expect(context.viewport).toEqual({ width: 1440, height: 900 });
    expect(context.scroll).toEqual({ x: 12, y: 240 });
    expect(context.userAgent.length).toBeGreaterThan(0);
    expect(pageLabel(context.pageUrl).startsWith("/")).toBe(true);
    document.body.innerHTML = "";
  });

  it("uses the window when the app scroller is not scrolling", () => {
    document.body.innerHTML = '<div data-app-scroll id="scroller"></div>';
    const scroller = document.getElementById("scroller");
    if (!(scroller instanceof HTMLElement)) throw new Error("missing scroller");
    Object.defineProperty(scroller, "scrollTop", {
      value: 0,
      configurable: true,
    });
    Object.defineProperty(scroller, "scrollHeight", {
      value: 800,
      configurable: true,
    });
    Object.defineProperty(scroller, "clientHeight", {
      value: 800,
      configurable: true,
    });
    Object.defineProperty(window, "scrollY", {
      value: 480,
      configurable: true,
    });
    Object.defineProperty(window, "scrollX", { value: 0, configurable: true });

    expect(readPageContext().scroll.y).toBe(480);
    document.body.innerHTML = "";
  });
});

describe("feedbackErrorText", () => {
  it("shows validation reasons, the server message, and a rate-limit fallback", () => {
    expect(
      feedbackErrorText(
        new ApiError(
          400,
          { reasons: ["メモを入力してください"] },
          new Headers(),
        ),
      ),
    ).toBe("メモを入力してください");
    expect(
      feedbackErrorText(
        new ApiError(
          429,
          {
            message:
              "送信回数の上限に達しました。しばらくしてからもう一度お試しください。",
          },
          new Headers(),
        ),
      ),
    ).toContain("上限");
    expect(feedbackErrorText(new ApiError(429, {}, new Headers()))).toContain(
      "上限",
    );
    expect(
      feedbackErrorText(
        new ApiError(502, { message: "送信に失敗しました。" }, new Headers()),
      ),
    ).toBe("送信に失敗しました。");
    expect(feedbackErrorText(new Error("network"))).toContain("失敗");
  });
});
