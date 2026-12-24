import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { renderWithRouter } from "@/test/render";
import { defineWorkflow } from "./types";
import { WorkflowDiagram } from "./WorkflowDiagram";

const workflow = defineWorkflow({
  id: "diagram-test",
  title: "テストフロー",
  steps: [
    {
      id: "start",
      title: "開始",
      summary: "最初の操作",
      kind: "manual",
      nextLabel: "受付",
      detail: {
        description: "プレーンテキストの詳細です。\n2行目もあります。",
        links: [{ label: "ダッシュボード", to: "/dashboard" }],
      },
    },
    {
      id: "auto",
      title: "自動処理",
      summary: "システムが処理する",
      kind: "auto",
      detail: {
        description: (
          <ul>
            <li>React 要素の詳細</li>
          </ul>
        ),
      },
    },
    {
      id: "end",
      title: "完了",
      summary: "最後の工程",
      kind: "external",
    },
  ],
});

beforeAll(() => {
  class DOMMatrixReadOnlyStub {
    a = 1;
    b = 0;
    c = 0;
    d = 1;
    e = 0;
    f = 0;
    m22 = 1;
  }
  if (!("DOMMatrixReadOnly" in globalThis)) {
    Object.defineProperty(globalThis, "DOMMatrixReadOnly", {
      configurable: true,
      value: DOMMatrixReadOnlyStub,
    });
  }
  if (!("DOMMatrix" in globalThis)) {
    Object.defineProperty(globalThis, "DOMMatrix", {
      configurable: true,
      value: DOMMatrixReadOnlyStub,
    });
  }
});

describe("WorkflowDiagram", () => {
  it("renders nodes and opens string details from a card click", async () => {
    await renderWithRouter(<WorkflowDiagram workflow={workflow} />);

    expect(await screen.findByText("開始")).toBeInTheDocument();
    expect(screen.getByText("自動処理")).toBeInTheDocument();
    expect(screen.getByText("完了")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("workflow-node-1"));
    expect(await screen.findByText(/プレーンテキストの詳細です/)).toBeVisible();
    expect(screen.getByText(/2行目もあります/)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "ダッシュボード" }),
    ).toHaveAttribute("href", "/dashboard");
  });

  it("renders React node details", async () => {
    await renderWithRouter(<WorkflowDiagram workflow={workflow} />);

    fireEvent.click(await screen.findByTestId("workflow-node-2"));
    expect(await screen.findByText("React 要素の詳細")).toBeInTheDocument();
  });

  it("highlights only the selected legend kind", async () => {
    const user = userEvent.setup();
    await renderWithRouter(<WorkflowDiagram workflow={workflow} />);

    const startNode = await screen.findByTestId("workflow-node-1");
    const autoNode = screen.getByTestId("workflow-node-2");
    expect(startNode).toHaveAttribute("data-dimmed", "false");

    await user.click(screen.getByRole("button", { name: "ユーザー操作" }));
    await waitFor(() => {
      expect(screen.getByTestId("workflow-node-1")).toHaveAttribute(
        "data-dimmed",
        "false",
      );
      expect(screen.getByTestId("workflow-node-2")).toHaveAttribute(
        "data-dimmed",
        "true",
      );
    });

    await user.click(screen.getByRole("button", { name: "ユーザー操作" }));
    await waitFor(() => {
      expect(screen.getByTestId("workflow-node-2")).toHaveAttribute(
        "data-dimmed",
        "false",
      );
    });
    expect(autoNode).toBeInTheDocument();
  });

  it("marks the active node as the current location", async () => {
    await renderWithRouter(
      <WorkflowDiagram workflow={workflow} activeNodeId="auto" />,
    );

    const active = await screen.findByTestId("workflow-node-2");
    expect(active).toHaveAttribute("data-active", "true");
    expect(within(active).getByText("現在地")).toBeInTheDocument();
    expect(screen.getByTestId("workflow-node-1")).toHaveAttribute(
      "data-active",
      "false",
    );
  });

  it("moves to the next and previous steps from the detail panel", async () => {
    const user = userEvent.setup();
    await renderWithRouter(<WorkflowDiagram workflow={workflow} />);

    fireEvent.click(await screen.findByTestId("workflow-node-1"));
    expect(
      await screen.findByRole("button", { name: "前のステップ" }),
    ).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "次へ: 受付" }));
    expect(await screen.findByText("React 要素の詳細")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "自動処理" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "前のステップ" }));
    expect(
      await screen.findByText(/プレーンテキストの詳細です/),
    ).toBeInTheDocument();
  });

  it("opens the detail panel from the keyboard", async () => {
    await renderWithRouter(<WorkflowDiagram workflow={workflow} />);

    const start = await screen.findByTestId("workflow-node-1");
    start.focus();
    fireEvent.keyDown(start, { key: "Enter" });
    expect(await screen.findByText(/プレーンテキストの詳細です/)).toBeVisible();

    fireEvent.keyDown(start, { key: "Escape" });
    const auto = screen.getByTestId("workflow-node-2");
    auto.focus();
    fireEvent.keyDown(auto, { key: " " });
    expect(await screen.findByText("React 要素の詳細")).toBeInTheDocument();
  });

  it("calls onNodeSelect once when Enter is pressed on a node", async () => {
    const onNodeSelect = vi.fn();
    await renderWithRouter(
      <WorkflowDiagram workflow={workflow} onNodeSelect={onNodeSelect} />,
    );

    const start = await screen.findByTestId("workflow-node-1");
    start.focus();
    fireEvent.keyDown(start, { key: "Enter" });
    expect(await screen.findByText(/プレーンテキストの詳細です/)).toBeVisible();
    expect(onNodeSelect).toHaveBeenCalledTimes(1);
    expect(onNodeSelect).toHaveBeenCalledWith("start");
  });

  it("keeps the selection ring in sync with detail panel navigation", async () => {
    const user = userEvent.setup();
    await renderWithRouter(<WorkflowDiagram workflow={workflow} />);

    fireEvent.click(await screen.findByTestId("workflow-node-1"));
    await waitFor(() => {
      expect(screen.getByTestId("workflow-node-1")).toHaveAttribute(
        "data-selected",
        "true",
      );
    });
    expect(screen.getByTestId("workflow-node-2")).toHaveAttribute(
      "data-selected",
      "false",
    );

    await user.click(screen.getByRole("button", { name: "次へ: 受付" }));
    await waitFor(() => {
      expect(screen.getByTestId("workflow-node-2")).toHaveAttribute(
        "data-selected",
        "true",
      );
    });
    expect(screen.getByTestId("workflow-node-1")).toHaveAttribute(
      "data-selected",
      "false",
    );
  });

  it("renders a vertical orientation", async () => {
    await renderWithRouter(
      <WorkflowDiagram workflow={workflow} orientation="vertical" />,
    );

    expect(await screen.findByText("開始")).toBeInTheDocument();
    expect(screen.getByText("自動処理")).toBeInTheDocument();
    expect(screen.getByText("完了")).toBeInTheDocument();
  });

  it("opens the desktop sheet without an overlay and can switch cards", async () => {
    await renderWithRouter(<WorkflowDiagram workflow={workflow} />);

    fireEvent.click(await screen.findByTestId("workflow-node-1"));
    expect(await screen.findByText(/プレーンテキストの詳細です/)).toBeVisible();
    expect(document.querySelector('[data-slot="sheet-content"]')).toBeTruthy();
    expect(document.querySelector('[data-slot="sheet-overlay"]')).toBeNull();

    fireEvent.click(screen.getByTestId("workflow-node-2"));
    expect(await screen.findByText("React 要素の詳細")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "自動処理" }),
    ).toBeInTheDocument();
  });
});
