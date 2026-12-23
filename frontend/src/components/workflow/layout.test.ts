import { describe, expect, it } from "vitest";
import {
  HANDLE,
  layoutWorkflow,
  WORKFLOW_COL_GAP,
  WORKFLOW_NODE_HEIGHT,
  WORKFLOW_NODE_WIDTH,
  WORKFLOW_ROW_GAP,
} from "./layout";
import { defineWorkflow, type WorkflowDefinition } from "./types";

function step(
  id: string,
  extras: Partial<WorkflowDefinition["steps"][number]> = {},
): WorkflowDefinition["steps"][number] {
  return {
    id,
    title: id,
    summary: id,
    kind: "manual",
    ...extras,
  };
}

function nodeById(layout: ReturnType<typeof layoutWorkflow>, id: string) {
  const node = layout.nodes.find((item) => item.id === id);
  if (!node) throw new Error(`missing node ${id}`);
  return node;
}

describe("layoutWorkflow", () => {
  it("places the happy path on row 0 from left to right and auto-numbers main steps", () => {
    const layout = layoutWorkflow(
      defineWorkflow({
        id: "main",
        steps: [step("a"), step("b"), step("c")],
      }),
    );

    expect(layout.orderedSteps.map((item) => item.displayId)).toEqual([
      "1",
      "2",
      "3",
    ]);
    expect(layout.stepsById.a).toMatchObject({
      row: 0,
      col: 0,
      displayId: "1",
    });
    expect(layout.stepsById.b).toMatchObject({
      row: 0,
      col: 1,
      displayId: "2",
    });
    expect(layout.stepsById.c).toMatchObject({
      row: 0,
      col: 2,
      displayId: "3",
    });

    expect(nodeById(layout, "a").position).toEqual({ x: 0, y: 0 });
    expect(nodeById(layout, "b").position).toEqual({
      x: WORKFLOW_NODE_WIDTH + WORKFLOW_COL_GAP,
      y: 0,
    });
    expect(nodeById(layout, "c").position.y).toBe(0);
  });

  it("places an up branch above the parent starting at the same column", () => {
    const layout = layoutWorkflow(
      defineWorkflow({
        id: "branch",
        steps: [
          step("a"),
          step("b", {
            branches: [
              {
                direction: "up",
                label: "不足",
                steps: [step("b1"), step("b2"), step("b3")],
              },
            ],
          }),
          step("c"),
        ],
      }),
    );

    expect(layout.stepsById.b1).toMatchObject({
      row: -1,
      col: 1,
      displayId: "2-1",
    });
    expect(layout.stepsById.b2).toMatchObject({
      row: -1,
      col: 2,
      displayId: "2-2",
    });
    expect(layout.stepsById.b3).toMatchObject({
      row: -1,
      col: 3,
      displayId: "2-3",
    });
    expect(nodeById(layout, "b1").position.y).toBe(
      -(WORKFLOW_NODE_HEIGHT + WORKFLOW_ROW_GAP),
    );

    const branchEdge = layout.edges.find(
      (edge) => edge.source === "b" && edge.target === "b1",
    );
    expect(branchEdge).toMatchObject({
      sourceHandle: HANDLE.sourceTop,
      targetHandle: HANDLE.targetBottom,
      label: "不足",
    });
    expect(branchEdge?.data?.tone).toBe("error");
  });

  it("continues branch numbering across multiple branches of the same parent", () => {
    const layout = layoutWorkflow(
      defineWorkflow({
        id: "multi",
        steps: [
          step("a", {
            branches: [
              { steps: [step("up1"), step("up2")] },
              { steps: [step("down1")] },
            ],
          }),
        ],
      }),
    );

    expect(layout.stepsById.up1?.displayId).toBe("1-1");
    expect(layout.stepsById.up2?.displayId).toBe("1-2");
    expect(layout.stepsById.down1?.displayId).toBe("1-3");
    expect(layout.stepsById.up1?.row).toBe(-1);
    expect(layout.stepsById.down1?.row).toBe(1);
  });

  it("numbers nested branches from the parent display id", () => {
    const layout = layoutWorkflow(
      defineWorkflow({
        id: "nested",
        steps: [
          step("a", {
            branches: [
              {
                steps: [
                  step("child", {
                    branches: [{ steps: [step("grand")] }],
                  }),
                ],
              },
            ],
          }),
        ],
      }),
    );

    expect(layout.stepsById.child?.displayId).toBe("1-1");
    expect(layout.stepsById.grand?.displayId).toBe("1-1-1");
    expect(layout.stepsById.grand?.row).toBe(-2);
    expect(layout.stepsById.grand?.col).toBe(0);
  });

  it("shifts a main step right when an explicit up branch cannot sit on the adjacent lane", () => {
    const layout = layoutWorkflow(
      defineWorkflow({
        id: "collision",
        steps: [
          step("a"),
          step("b", {
            branches: [
              {
                direction: "up",
                steps: [step("long1"), step("long2"), step("long3")],
              },
            ],
          }),
          step("c"),
          step("d", {
            branches: [
              {
                direction: "up",
                steps: [step("later")],
              },
            ],
          }),
        ],
      }),
    );

    expect(layout.stepsById.long3).toMatchObject({ row: -1, col: 3 });
    expect(layout.stepsById.d).toMatchObject({ row: 0, col: 4 });
    expect(layout.stepsById.later).toMatchObject({ row: -1, col: 4 });
  });

  it("adds a dashed return edge and extraEdges", () => {
    const layout = layoutWorkflow(
      defineWorkflow({
        id: "return",
        steps: [
          step("allocate", {
            branches: [
              {
                direction: "up",
                returnTo: "allocate",
                returnLabel: "再引き当て",
                steps: [step("fix")],
              },
            ],
          }),
          step("done"),
        ],
        extraEdges: [
          {
            from: "done",
            to: "allocate",
            label: "やり直し",
            tone: "return",
          },
        ],
      }),
    );

    const loop = layout.edges.find(
      (edge) => edge.source === "fix" && edge.target === "allocate",
    );
    expect(loop?.type).toBe("smoothstep");
    expect(loop?.data?.tone).toBe("return");
    expect(loop?.style?.strokeDasharray).toBe("6 4");
    expect(loop?.label).toBe("再引き当て");
    expect(loop?.markerEnd).toMatchObject({ type: "arrowclosed" });

    const extra = layout.edges.find(
      (edge) => edge.source === "done" && edge.target === "allocate",
    );
    expect(extra?.label).toBe("やり直し");
    expect(extra?.data?.tone).toBe("return");
    expect(extra?.style?.strokeDasharray).toBe("6 4");
  });

  it("records previous and next navigation including branches", () => {
    const layout = layoutWorkflow(
      defineWorkflow({
        id: "nav",
        steps: [
          step("a", { nextLabel: "通常" }),
          step("b", {
            branches: [
              {
                label: "例外",
                returnTo: "b",
                returnLabel: "戻る",
                steps: [step("b1"), step("b2")],
              },
            ],
          }),
          step("c"),
        ],
      }),
    );

    expect(layout.stepsById.a?.prevStepId).toBeUndefined();
    expect(layout.stepsById.a?.nextStepIds).toEqual([
      { id: "b", label: "通常", tone: "default" },
    ]);
    expect(layout.stepsById.b?.prevStepId).toBe("a");
    expect(layout.stepsById.b?.nextStepIds).toEqual([
      { id: "c", label: undefined, tone: "default" },
      { id: "b1", label: "例外", tone: "error" },
    ]);
    expect(layout.stepsById.b1?.prevStepId).toBe("b");
    expect(layout.stepsById.b2?.nextStepIds).toEqual([
      { id: "b", label: "戻る", tone: "return" },
    ]);
  });

  it("keeps nested down-branches off the happy-path row", () => {
    const layout = layoutWorkflow(
      defineWorkflow({
        id: "nested-collision",
        steps: [
          step("a"),
          step("b", {
            branches: [
              {
                direction: "up",
                steps: [
                  step("b1"),
                  step("b2", {
                    branches: [
                      {
                        direction: "down",
                        steps: [step("nested")],
                      },
                    ],
                  }),
                ],
              },
            ],
          }),
          step("c"),
          step("d"),
        ],
      }),
    );

    expect(layout.stepsById.c).toMatchObject({ row: 0, col: 2 });
    expect(layout.stepsById.d).toMatchObject({ row: 0, col: 3 });
    expect(layout.stepsById.nested?.row).not.toBe(0);
    expect(layout.stepsById.nested).toMatchObject({ col: 2 });
  });

  it("routes a one-step return on offset handles parallel to the outbound branch", () => {
    const up = layoutWorkflow(
      defineWorkflow({
        id: "one-step-return",
        steps: [
          step("allocate", {
            branches: [
              {
                direction: "up",
                returnTo: "allocate",
                returnLabel: "再引き当て",
                steps: [step("fix")],
              },
            ],
          }),
        ],
      }),
    );

    expect(
      up.edges.find(
        (edge) => edge.source === "fix" && edge.target === "allocate",
      ),
    ).toMatchObject({
      sourceHandle: HANDLE.sourceBottomReturn,
      targetHandle: HANDLE.targetTopReturn,
    });

    const down = layoutWorkflow(
      defineWorkflow({
        id: "one-step-return-down",
        steps: [
          step("invoice", {
            branches: [
              {
                direction: "down",
                returnTo: "invoice",
                returnLabel: "再確認",
                steps: [step("reapprove")],
              },
            ],
          }),
        ],
      }),
    );
    expect(
      down.edges.find(
        (edge) => edge.source === "reapprove" && edge.target === "invoice",
      ),
    ).toMatchObject({
      sourceHandle: HANDLE.sourceTopReturn,
      targetHandle: HANDLE.targetBottomReturn,
    });

    const vertical = layoutWorkflow(
      defineWorkflow({
        id: "one-step-return-vertical",
        steps: [
          step("invoice", {
            branches: [
              {
                direction: "up",
                returnTo: "invoice",
                steps: [step("fix")],
              },
              {
                direction: "down",
                returnTo: "invoice",
                steps: [step("reapprove")],
              },
            ],
          }),
        ],
      }),
      { orientation: "vertical" },
    );
    expect(
      vertical.edges.find(
        (edge) => edge.source === "fix" && edge.target === "invoice",
      ),
    ).toMatchObject({
      sourceHandle: HANDLE.sourceLeftReturn,
      targetHandle: HANDLE.targetRightReturn,
    });
    expect(
      vertical.edges.find(
        (edge) => edge.source === "reapprove" && edge.target === "invoice",
      ),
    ).toMatchObject({
      sourceHandle: HANDLE.sourceRightReturn,
      targetHandle: HANDLE.targetLeftReturn,
    });
  });

  it("routes a forward diagonal merge from the side of the branch card", () => {
    const horizontal = layoutWorkflow(
      defineWorkflow({
        id: "diagonal-merge",
        steps: [
          step("deliver", {
            branches: [
              {
                direction: "up",
                returnTo: "ship",
                returnLabel: "手動引継",
                steps: [step("manual-slip")],
              },
            ],
          }),
          step("ship"),
        ],
      }),
    );
    expect(
      horizontal.edges.find(
        (edge) => edge.source === "manual-slip" && edge.target === "ship",
      ),
    ).toMatchObject({
      sourceHandle: HANDLE.sourceRight,
      targetHandle: HANDLE.targetTop,
    });

    const down = layoutWorkflow(
      defineWorkflow({
        id: "diagonal-merge-down",
        steps: [
          step("deliver", {
            branches: [
              {
                direction: "down",
                returnTo: "ship",
                steps: [step("manual-slip")],
              },
            ],
          }),
          step("ship"),
        ],
      }),
    );
    expect(
      down.edges.find(
        (edge) => edge.source === "manual-slip" && edge.target === "ship",
      ),
    ).toMatchObject({
      sourceHandle: HANDLE.sourceRight,
      targetHandle: HANDLE.targetBottom,
    });

    const vertical = layoutWorkflow(
      defineWorkflow({
        id: "diagonal-merge-vertical",
        steps: [
          step("deliver", {
            branches: [
              {
                direction: "up",
                returnTo: "ship",
                steps: [step("manual-slip")],
              },
              {
                direction: "down",
                returnTo: "ship",
                steps: [step("manual-left")],
              },
            ],
          }),
          step("ship"),
        ],
      }),
      { orientation: "vertical" },
    );
    expect(
      vertical.edges.find(
        (edge) => edge.source === "manual-slip" && edge.target === "ship",
      ),
    ).toMatchObject({
      sourceHandle: HANDLE.sourceBottom,
      targetHandle: HANDLE.targetRight,
    });
    expect(
      vertical.edges.find(
        (edge) => edge.source === "manual-left" && edge.target === "ship",
      ),
    ).toMatchObject({
      sourceHandle: HANDLE.sourceBottom,
      targetHandle: HANDLE.targetLeft,
    });
  });

  it("routes same-row extraEdges around intermediate cards", () => {
    const layout = layoutWorkflow(
      defineWorkflow({
        id: "skip-extra",
        steps: [step("a"), step("b"), step("c"), step("d")],
        extraEdges: [{ from: "a", to: "d", label: "飛ばす" }],
      }),
    );

    const extra = layout.edges.find(
      (edge) => edge.source === "a" && edge.target === "d",
    );
    expect(extra).toMatchObject({
      sourceHandle: HANDLE.sourceBottom,
      targetHandle: HANDLE.targetBottom,
    });
  });

  it("keeps explicit display ids", () => {
    const layout = layoutWorkflow(
      defineWorkflow({
        id: "explicit",
        steps: [step("a", { displayId: "A" }), step("b")],
      }),
    );
    expect(layout.stepsById.a?.displayId).toBe("A");
    expect(layout.stepsById.b?.displayId).toBe("2");
  });

  it("places a vertical happy path from top to bottom and sends up branches to the right", () => {
    const layout = layoutWorkflow(
      defineWorkflow({
        id: "vertical",
        steps: [
          step("a"),
          step("b", {
            branches: [
              {
                direction: "up",
                label: "不足",
                steps: [step("b1"), step("b2")],
              },
              {
                direction: "down",
                steps: [step("left1")],
              },
            ],
          }),
          step("c"),
        ],
      }),
      { orientation: "vertical" },
    );

    expect(nodeById(layout, "a").position).toEqual({ x: 0, y: 0 });
    expect(nodeById(layout, "b").position).toEqual({
      x: 0,
      y: WORKFLOW_NODE_HEIGHT + WORKFLOW_ROW_GAP,
    });
    expect(nodeById(layout, "c").position.x).toBe(0);
    expect(nodeById(layout, "b1").position).toEqual({
      x: WORKFLOW_NODE_WIDTH + WORKFLOW_COL_GAP,
      y: WORKFLOW_NODE_HEIGHT + WORKFLOW_ROW_GAP,
    });
    expect(nodeById(layout, "b2").position).toEqual({
      x: WORKFLOW_NODE_WIDTH + WORKFLOW_COL_GAP,
      y: 2 * (WORKFLOW_NODE_HEIGHT + WORKFLOW_ROW_GAP),
    });
    expect(nodeById(layout, "left1").position.x).toBe(
      -(WORKFLOW_NODE_WIDTH + WORKFLOW_COL_GAP),
    );

    expect(
      layout.edges.find((edge) => edge.source === "a" && edge.target === "b"),
    ).toMatchObject({
      sourceHandle: HANDLE.sourceBottom,
      targetHandle: HANDLE.targetTop,
    });
    expect(
      layout.edges.find((edge) => edge.source === "b" && edge.target === "b1"),
    ).toMatchObject({
      sourceHandle: HANDLE.sourceRight,
      targetHandle: HANDLE.targetLeft,
      label: "不足",
    });
    expect(
      layout.edges.find(
        (edge) => edge.source === "b" && edge.target === "left1",
      ),
    ).toMatchObject({
      sourceHandle: HANDLE.sourceLeft,
      targetHandle: HANDLE.targetRight,
    });
    expect(
      layout.edges.find((edge) => edge.source === "b1" && edge.target === "b2"),
    ).toMatchObject({
      sourceHandle: HANDLE.sourceBottom,
      targetHandle: HANDLE.targetTop,
    });
  });

  it("offsets return handles so a long loop misses the branch label", () => {
    const horizontal = layoutWorkflow(
      defineWorkflow({
        id: "return-offset",
        steps: [
          step("allocate", {
            branches: [
              {
                direction: "up",
                returnTo: "allocate",
                returnLabel: "再引き当て",
                steps: [step("shortage"), step("purchase"), step("stock-in")],
              },
            ],
          }),
        ],
      }),
    );
    expect(
      horizontal.edges.find(
        (edge) => edge.source === "stock-in" && edge.target === "allocate",
      ),
    ).toMatchObject({
      sourceHandle: HANDLE.sourceBottom,
      targetHandle: HANDLE.targetTopReturn,
    });

    const down = layoutWorkflow(
      defineWorkflow({
        id: "return-offset-down",
        steps: [
          step("allocate", {
            branches: [
              {
                direction: "down",
                returnTo: "allocate",
                steps: [step("fix1"), step("fix2")],
              },
            ],
          }),
        ],
      }),
    );
    expect(
      down.edges.find(
        (edge) => edge.source === "fix2" && edge.target === "allocate",
      ),
    ).toMatchObject({
      sourceHandle: HANDLE.sourceTop,
      targetHandle: HANDLE.targetBottomReturn,
    });

    const vertical = layoutWorkflow(
      defineWorkflow({
        id: "return-offset-vertical",
        steps: [
          step("allocate", {
            branches: [
              {
                direction: "up",
                returnTo: "allocate",
                steps: [step("shortage"), step("purchase"), step("stock-in")],
              },
              {
                direction: "down",
                returnTo: "allocate",
                steps: [step("left1"), step("left2")],
              },
            ],
          }),
        ],
      }),
      { orientation: "vertical" },
    );
    expect(
      vertical.edges.find(
        (edge) => edge.source === "stock-in" && edge.target === "allocate",
      ),
    ).toMatchObject({
      sourceHandle: HANDLE.sourceLeft,
      targetHandle: HANDLE.targetRightReturn,
    });
    expect(
      vertical.edges.find(
        (edge) => edge.source === "left2" && edge.target === "allocate",
      ),
    ).toMatchObject({
      sourceHandle: HANDLE.sourceRight,
      targetHandle: HANDLE.targetLeftReturn,
    });
  });

  it("places an unspecified branch on the free adjacent lane when the preferred lane is occupied", () => {
    const layout = layoutWorkflow(
      defineWorkflow({
        id: "auto-lane",
        steps: [
          step("a"),
          step("b", {
            branches: [
              {
                direction: "up",
                steps: [step("up1"), step("up2"), step("up3")],
              },
            ],
          }),
          step("c"),
          step("d", {
            branches: [
              {
                steps: [step("auto1"), step("auto2")],
              },
            ],
          }),
        ],
      }),
    );

    expect(layout.stepsById.up3).toMatchObject({ row: -1, col: 3 });
    expect(layout.stepsById.d).toMatchObject({ row: 0, col: 3 });
    expect(layout.stepsById.auto1).toMatchObject({ row: 1, col: 3 });
    expect(layout.stepsById.auto2).toMatchObject({ row: 1, col: 4 });
  });

  it("shifts a main step and keeps an explicit up branch on row -1 without spanning occupied cards", () => {
    const layout = layoutWorkflow(
      defineWorkflow({
        id: "explicit-up-shift",
        steps: [
          step("a"),
          step("b", {
            branches: [
              {
                direction: "up",
                steps: [step("up1"), step("up2"), step("up3")],
              },
            ],
          }),
          step("c"),
          step("d", {
            branches: [
              {
                direction: "up",
                steps: [step("shift1"), step("shift2")],
              },
            ],
          }),
          step("e"),
        ],
      }),
    );

    expect(layout.stepsById.d).toMatchObject({ row: 0, col: 4 });
    expect(layout.stepsById.shift1).toMatchObject({ row: -1, col: 4 });
    expect(layout.stepsById.shift2).toMatchObject({ row: -1, col: 5 });
    expect(layout.stepsById.e).toMatchObject({ row: 0, col: 5 });
    expect(layout.stepsById.up3).toMatchObject({ row: -1, col: 3 });
    expect(layout.stepsById.shift1?.col).toBeGreaterThan(
      layout.stepsById.up3?.col ?? 0,
    );
  });

  it("places a second up branch of the same step on an outer lane", () => {
    const layout = layoutWorkflow(
      defineWorkflow({
        id: "two-up",
        steps: [
          step("a", {
            branches: [
              { direction: "up", steps: [step("u1")] },
              { direction: "up", steps: [step("u2")] },
            ],
          }),
        ],
      }),
    );

    expect(layout.stepsById.u1).toMatchObject({ row: -1, col: 0 });
    expect(layout.stepsById.u2).toMatchObject({ row: -2, col: 0 });
  });

  it("places three non-empty branches of the same step without overlapping", () => {
    const layout = layoutWorkflow(
      defineWorkflow({
        id: "three-branches",
        steps: [
          step("a", {
            branches: [
              { steps: [step("first")] },
              { steps: [step("second")] },
              { steps: [step("third")] },
            ],
          }),
        ],
      }),
    );

    expect(layout.stepsById.first).toMatchObject({ row: -1, col: 0 });
    expect(layout.stepsById.second).toMatchObject({ row: 1, col: 0 });
    expect(layout.stepsById.third).toMatchObject({ row: -2, col: 0 });
    const positions = ["a", "first", "second", "third"].map((id) => {
      const placed = layout.stepsById[id];
      return `${placed?.row}:${placed?.col}`;
    });
    expect(new Set(positions).size).toBe(positions.length);
  });

  it("reserves sibling branch cells before placing nested descendants", () => {
    const layout = layoutWorkflow(
      defineWorkflow({
        id: "nested-reserve",
        steps: [
          step("a", {
            branches: [
              {
                direction: "up",
                steps: [
                  step("b", {
                    branches: [
                      {
                        direction: "up",
                        steps: [
                          step("d"),
                          step("e", {
                            branches: [
                              {
                                direction: "down",
                                steps: [step("f")],
                              },
                            ],
                          }),
                        ],
                      },
                    ],
                  }),
                  step("c"),
                ],
              },
            ],
          }),
        ],
      }),
    );

    expect(layout.stepsById.b).toMatchObject({ row: -1, col: 0 });
    expect(layout.stepsById.c).toMatchObject({ row: -1, col: 1 });
    expect(layout.stepsById.d).toMatchObject({ row: -2, col: 0 });
    expect(layout.stepsById.e).toMatchObject({ row: -2, col: 1 });
    expect(layout.stepsById.f).toBeDefined();
    expect(layout.stepsById.f?.row).not.toBe(0);
    expect(`${layout.stepsById.c?.row}:${layout.stepsById.c?.col}`).not.toBe(
      `${layout.stepsById.f?.row}:${layout.stepsById.f?.col}`,
    );
  });
});
