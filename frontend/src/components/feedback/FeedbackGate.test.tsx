import { screen, waitFor } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";
import { server } from "@/test/msw";
import { renderWithProviders } from "@/test/render";
import { FeedbackGate } from "./FeedbackGate";

describe("FeedbackGate", () => {
  it("stays hidden while loading and when feedback is disabled", async () => {
    let release: (response: Response) => void = () => {};
    const pending = new Promise<Response>((resolve) => {
      release = resolve;
    });
    server.use(http.get("*/api/v1/feedback/status", () => pending));
    const view = renderWithProviders(<FeedbackGate />);
    expect(
      screen.queryByRole("button", { name: "気になる点をメモ" }),
    ).not.toBeInTheDocument();

    release(HttpResponse.json({ enabled: false }));
    await waitFor(() => expect(view.queryClient.isFetching()).toBe(0));
    expect(
      screen.queryByRole("button", { name: "気になる点をメモ" }),
    ).not.toBeInTheDocument();
    view.unmount();
  });

  it("shows the fab only after status says enabled", async () => {
    server.use(
      http.get("*/api/v1/feedback/status", () =>
        HttpResponse.json({ enabled: true }),
      ),
    );
    renderWithProviders(<FeedbackGate />);
    expect(
      await screen.findByRole("button", { name: "気になる点をメモ" }),
    ).toBeInTheDocument();
  });
});
