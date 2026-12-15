import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { server } from "@/test/msw";
import { renderWithProviders } from "@/test/render";
import { FEEDBACK_DRAFT_KEY } from "./draft";
import FeedbackWidget from "./FeedbackWidget";

vi.mock("./compressImage", async () => {
  const actual =
    await vi.importActual<typeof import("./compressImage")>("./compressImage");
  return {
    ...actual,
    compressImage: vi.fn(async (file: Blob) => file),
  };
});

describe("FeedbackWidget", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("keeps send disabled until there is text and restores a draft", async () => {
    localStorage.setItem(FEEDBACK_DRAFT_KEY, "下書きメモ");
    const user = userEvent.setup();
    renderWithProviders(<FeedbackWidget />);

    await user.click(screen.getByRole("button", { name: "気になる点をメモ" }));
    const memo = await screen.findByRole("textbox");
    expect(memo).toHaveValue("下書きメモ");
    expect(screen.getByRole("button", { name: "送信" })).toBeEnabled();

    await user.clear(memo);
    expect(screen.getByRole("button", { name: "送信" })).toBeDisabled();
    await user.type(memo, "   ");
    expect(screen.getByRole("button", { name: "送信" })).toBeDisabled();
  });

  it("sends text and images, then clears the draft and confirms", async () => {
    server.use(
      http.post(
        "*/api/v1/feedback",
        () => new HttpResponse(null, { status: 204 }),
      ),
    );
    // Reading the multipart body inside the MSW handler never settles in CI.
    // The FormData is still on the fetch call customFetch makes.
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    try {
      const user = userEvent.setup();
      renderWithProviders(<FeedbackWidget />);
      await user.click(
        screen.getByRole("button", { name: "気になる点をメモ" }),
      );
      await user.type(await screen.findByRole("textbox"), "タイトルが切れます");

      const input = document.querySelector(
        'input[type="file"]',
      ) as HTMLInputElement;
      const image = new File([new Uint8Array([1, 2, 3])], "shot.png", {
        type: "image/png",
      });
      await user.upload(input, image);
      await screen.findByRole("img", { name: "添付画像 1" });
      await user.click(screen.getByRole("button", { name: "送信" }));

      await screen.findByRole("status");
      expect(screen.getByRole("status")).toHaveTextContent(
        "送信しました。ありがとうございます！",
      );
      expect(localStorage.getItem(FEEDBACK_DRAFT_KEY)).toBeNull();

      const feedbackCall = fetchSpy.mock.calls.find(([input, init]) => {
        const url = input instanceof Request ? input.url : String(input);
        const method = (
          init?.method ?? (input instanceof Request ? input.method : "GET")
        ).toUpperCase();
        return url.includes("/api/v1/feedback") && method === "POST";
      });
      expect(feedbackCall).toBeDefined();
      const sent = feedbackCall?.[1]?.body;
      expect(sent).toBeInstanceOf(FormData);
      const form = sent as FormData;
      const metadata = JSON.parse(String(form.get("metadata")));
      expect(metadata.text).toBe("タイトルが切れます");
      expect(metadata.pageUrl).toContain("http");
      expect(metadata.viewport.width).toEqual(expect.any(Number));
      expect(metadata.scroll).toEqual(
        expect.objectContaining({
          x: expect.any(Number),
          y: expect.any(Number),
        }),
      );
      expect(typeof metadata.userAgent).toBe("string");
      expect(form.getAll("images")).toHaveLength(1);
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it("disables the memo while a send is in flight", async () => {
    let release: (response: Response) => void = () => {};
    const pending = new Promise<Response>((resolve) => {
      release = resolve;
    });
    server.use(http.post("*/api/v1/feedback", () => pending));
    const user = userEvent.setup();
    renderWithProviders(<FeedbackWidget />);
    await user.click(screen.getByRole("button", { name: "気になる点をメモ" }));
    await user.type(await screen.findByRole("textbox"), "送信中のメモ");
    await user.click(screen.getByRole("button", { name: "送信" }));

    await waitFor(() => expect(screen.getByRole("textbox")).toBeDisabled());
    release(new HttpResponse(null, { status: 204 }));
    await screen.findByRole("status");
    expect(localStorage.getItem(FEEDBACK_DRAFT_KEY)).toBeNull();
  });

  it("shows a rate-limit error and keeps the draft", async () => {
    server.use(
      http.post("*/api/v1/feedback", () =>
        HttpResponse.json(
          {
            message:
              "送信回数の上限に達しました。しばらくしてからもう一度お試しください。",
          },
          { status: 429 },
        ),
      ),
    );
    const user = userEvent.setup();
    renderWithProviders(<FeedbackWidget />);
    await user.click(screen.getByRole("button", { name: "気になる点をメモ" }));
    await user.type(await screen.findByRole("textbox"), "もう一回");
    await user.click(screen.getByRole("button", { name: "送信" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("上限");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(localStorage.getItem(FEEDBACK_DRAFT_KEY)).toBe("もう一回");
  });

  it("accepts at most four images, including a pasted one", async () => {
    const user = userEvent.setup();
    renderWithProviders(<FeedbackWidget />);
    await user.click(screen.getByRole("button", { name: "気になる点をメモ" }));
    const input = document.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement;
    const files = [0, 1, 2, 3, 4].map(
      (index) =>
        new File([new Uint8Array([index])], `shot-${index}.png`, {
          type: "image/png",
        }),
    );
    await user.upload(input, files);
    await waitFor(() => {
      expect(screen.getAllByRole("img")).toHaveLength(4);
    });
    expect(screen.getByRole("alert")).toHaveTextContent("4枚");

    const form = screen.getByRole("form", { name: "気になる点をメモ" });
    const pasted = new File([new Uint8Array([9])], "pasted.png", {
      type: "image/png",
    });
    const event = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "clipboardData", {
      value: {
        items: [
          {
            kind: "file",
            type: "image/png",
            getAsFile: () => pasted,
          },
        ],
      },
    });
    form.dispatchEvent(event);
    expect(screen.getAllByRole("img")).toHaveLength(4);
  });
});
