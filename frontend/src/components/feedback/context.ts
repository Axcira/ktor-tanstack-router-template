import type { FeedbackMetadata } from "@/api/generated/schemas/feedbackMetadata";

export type FeedbackPageContext = Omit<FeedbackMetadata, "text">;

/** Page facts attached to a submission. Scroll prefers the app's main scroller. */
export function readPageContext(): FeedbackPageContext {
  const scrollEl = document.querySelector("[data-app-scroll]");
  const x =
    scrollEl instanceof HTMLElement ? scrollEl.scrollLeft : window.scrollX;
  const y =
    scrollEl instanceof HTMLElement ? scrollEl.scrollTop : window.scrollY;
  return {
    pageUrl: window.location.href,
    viewport: {
      width: Math.round(window.innerWidth || 0),
      height: Math.round(window.innerHeight || 0),
    },
    scroll: {
      x: Math.round(x),
      y: Math.round(y),
    },
    userAgent: navigator.userAgent,
  };
}

export function pageLabel(href: string): string {
  try {
    const url = new URL(href);
    const path = `${url.pathname}${url.search}${url.hash}`;
    return path.length > 0 ? path : "/";
  } catch {
    return href;
  }
}
