import { type Edge, MarkerType, type Node } from "@xyflow/react";
import { workflowEdgeStroke } from "./kinds";
import type {
  ResolvedWorkflowStep,
  WorkflowDefinition,
  WorkflowEdgeTone,
  WorkflowOrientation,
  WorkflowStep,
} from "./types";

export const WORKFLOW_NODE_WIDTH = 220;
export const WORKFLOW_NODE_HEIGHT = 96;
export const WORKFLOW_COL_GAP = 96;
export const WORKFLOW_ROW_GAP = 88;

export const HANDLE = {
  sourceTop: "source-top",
  sourceRight: "source-right",
  sourceBottom: "source-bottom",
  sourceLeft: "source-left",
  targetTop: "target-top",
  targetRight: "target-right",
  targetBottom: "target-bottom",
  targetLeft: "target-left",
  targetTopReturn: "target-top-return",
  targetBottomReturn: "target-bottom-return",
  targetRightReturn: "target-right-return",
  targetLeftReturn: "target-left-return",
  sourceTopReturn: "source-top-return",
  sourceBottomReturn: "source-bottom-return",
  sourceLeftReturn: "source-left-return",
  sourceRightReturn: "source-right-return",
} as const;

export type WorkflowNodeData = Record<string, unknown> & {
  displayId: string;
  title: string;
  summary: string;
  kind: ResolvedWorkflowStep["kind"];
  isActive: boolean;
  isDimmed: boolean;
  onActivate?: () => void;
};

export type WorkflowFlowNode = Node<WorkflowNodeData, "workflow">;

export type WorkflowEdgeData = Record<string, unknown> & {
  tone: WorkflowEdgeTone;
};

export type WorkflowFlowEdge = Edge<WorkflowEdgeData>;

export type WorkflowLayout = {
  nodes: WorkflowFlowNode[];
  edges: WorkflowFlowEdge[];
  stepsById: Record<string, ResolvedWorkflowStep>;
  orderedSteps: ResolvedWorkflowStep[];
};

export type LayoutWorkflowOptions = {
  orientation?: WorkflowOrientation;
};

type PlacedStep = ResolvedWorkflowStep & {
  source: WorkflowStep;
};

function toResolved(step: PlacedStep): ResolvedWorkflowStep {
  return {
    id: step.id,
    displayId: step.displayId,
    title: step.title,
    summary: step.summary,
    kind: step.kind,
    nextLabel: step.nextLabel,
    detail: step.detail,
    row: step.row,
    col: step.col,
    parentId: step.parentId,
    prevStepId: step.prevStepId,
    nextStepIds: step.nextStepIds,
  };
}

function cellKey(row: number, col: number): string {
  return `${row}:${col}`;
}

function nodePosition(
  row: number,
  col: number,
  orientation: WorkflowOrientation,
): { x: number; y: number } {
  if (orientation === "vertical") {
    return {
      x: row === 0 ? 0 : -row * (WORKFLOW_NODE_WIDTH + WORKFLOW_COL_GAP),
      y: col * (WORKFLOW_NODE_HEIGHT + WORKFLOW_ROW_GAP),
    };
  }
  return {
    x: col * (WORKFLOW_NODE_WIDTH + WORKFLOW_COL_GAP),
    y: row * (WORKFLOW_NODE_HEIGHT + WORKFLOW_ROW_GAP),
  };
}

function branchFits(
  occupied: Set<string>,
  row: number,
  startCol: number,
  length: number,
): boolean {
  for (let i = 0; i < length; i++) {
    if (occupied.has(cellKey(row, startCol + i))) return false;
  }
  return true;
}

function findBranchRow(
  occupied: Set<string>,
  parentRow: number,
  direction: "up" | "down",
  startCol: number,
  length: number,
): number {
  const sign = direction === "up" ? -1 : 1;
  for (let magnitude = 1; magnitude < 100; magnitude++) {
    const row = parentRow + sign * magnitude;
    if (row === 0) continue;
    if (branchFits(occupied, row, startCol, length)) return row;
  }
  throw new Error("Could not place workflow branch without overlapping nodes");
}

function collectIds(steps: WorkflowStep[], ids: Set<string>): void {
  for (const step of steps) {
    if (ids.has(step.id)) {
      throw new Error(`Duplicate workflow step id: ${step.id}`);
    }
    ids.add(step.id);
    for (const branch of step.branches ?? []) {
      collectIds(branch.steps, ids);
    }
  }
}

function handlesForRelative(
  from: ResolvedWorkflowStep,
  to: ResolvedWorkflowStep,
  orientation: WorkflowOrientation,
): { sourceHandle: string; targetHandle: string } {
  const dRow = to.row - from.row;
  const dCol = to.col - from.col;
  if (orientation === "vertical") {
    if (dCol === 0 && dRow !== 0) {
      return {
        sourceHandle: HANDLE.sourceBottom,
        targetHandle: HANDLE.targetBottom,
      };
    }
    if (dRow === 0 && Math.abs(dCol) > 1) {
      return {
        sourceHandle: HANDLE.sourceRight,
        targetHandle: HANDLE.targetRight,
      };
    }
    if (dCol > 0 && dRow > 0) {
      return {
        sourceHandle: HANDLE.sourceBottom,
        targetHandle: HANDLE.targetRight,
      };
    }
    if (dCol > 0 && dRow < 0) {
      return {
        sourceHandle: HANDLE.sourceBottom,
        targetHandle: HANDLE.targetLeft,
      };
    }
    if (dRow > 0) {
      return {
        sourceHandle: HANDLE.sourceLeft,
        targetHandle: HANDLE.targetRight,
      };
    }
    if (dRow < 0) {
      return {
        sourceHandle: HANDLE.sourceRight,
        targetHandle: HANDLE.targetLeft,
      };
    }
    if (dCol >= 0) {
      return {
        sourceHandle: HANDLE.sourceBottom,
        targetHandle: HANDLE.targetTop,
      };
    }
    return {
      sourceHandle: HANDLE.sourceTop,
      targetHandle: HANDLE.targetBottom,
    };
  }

  if (dCol === 0 && dRow !== 0) {
    return {
      sourceHandle: HANDLE.sourceRight,
      targetHandle: HANDLE.targetRight,
    };
  }
  if (dRow === 0 && Math.abs(dCol) > 1) {
    return {
      sourceHandle: HANDLE.sourceBottom,
      targetHandle: HANDLE.targetBottom,
    };
  }
  if (dCol > 0 && dRow > 0) {
    return {
      sourceHandle: HANDLE.sourceRight,
      targetHandle: HANDLE.targetTop,
    };
  }
  if (dCol > 0 && dRow < 0) {
    return {
      sourceHandle: HANDLE.sourceRight,
      targetHandle: HANDLE.targetBottom,
    };
  }
  if (dRow > 0) {
    return {
      sourceHandle: HANDLE.sourceBottom,
      targetHandle: HANDLE.targetTop,
    };
  }
  if (dRow < 0) {
    return {
      sourceHandle: HANDLE.sourceTop,
      targetHandle: HANDLE.targetBottom,
    };
  }
  if (dCol >= 0) {
    return {
      sourceHandle: HANDLE.sourceRight,
      targetHandle: HANDLE.targetLeft,
    };
  }
  return { sourceHandle: HANDLE.sourceLeft, targetHandle: HANDLE.targetRight };
}

function handlesForReturn(
  from: ResolvedWorkflowStep,
  to: ResolvedWorkflowStep,
  orientation: WorkflowOrientation,
): { sourceHandle: string; targetHandle: string } {
  const dRow = to.row - from.row;
  const dCol = to.col - from.col;
  if (dRow > 0 && dCol < 0) {
    if (orientation === "vertical") {
      return {
        sourceHandle: HANDLE.sourceLeft,
        targetHandle: HANDLE.targetRightReturn,
      };
    }
    return {
      sourceHandle: HANDLE.sourceBottom,
      targetHandle: HANDLE.targetTopReturn,
    };
  }
  if (dRow < 0 && dCol < 0) {
    if (orientation === "vertical") {
      return {
        sourceHandle: HANDLE.sourceRight,
        targetHandle: HANDLE.targetLeftReturn,
      };
    }
    return {
      sourceHandle: HANDLE.sourceTop,
      targetHandle: HANDLE.targetBottomReturn,
    };
  }
  if (dCol === 0 && dRow > 0) {
    if (orientation === "vertical") {
      return {
        sourceHandle: HANDLE.sourceLeftReturn,
        targetHandle: HANDLE.targetRightReturn,
      };
    }
    return {
      sourceHandle: HANDLE.sourceBottomReturn,
      targetHandle: HANDLE.targetTopReturn,
    };
  }
  if (dCol === 0 && dRow < 0) {
    if (orientation === "vertical") {
      return {
        sourceHandle: HANDLE.sourceRightReturn,
        targetHandle: HANDLE.targetLeftReturn,
      };
    }
    return {
      sourceHandle: HANDLE.sourceTopReturn,
      targetHandle: HANDLE.targetBottomReturn,
    };
  }
  return handlesForRelative(from, to, orientation);
}

function nextStepHandles(orientation: WorkflowOrientation): {
  sourceHandle: string;
  targetHandle: string;
} {
  if (orientation === "vertical") {
    return {
      sourceHandle: HANDLE.sourceBottom,
      targetHandle: HANDLE.targetTop,
    };
  }
  return {
    sourceHandle: HANDLE.sourceRight,
    targetHandle: HANDLE.targetLeft,
  };
}

function branchHandles(
  goingUp: boolean,
  orientation: WorkflowOrientation,
): { sourceHandle: string; targetHandle: string } {
  if (orientation === "vertical") {
    return goingUp
      ? {
          sourceHandle: HANDLE.sourceRight,
          targetHandle: HANDLE.targetLeft,
        }
      : {
          sourceHandle: HANDLE.sourceLeft,
          targetHandle: HANDLE.targetRight,
        };
  }
  return goingUp
    ? {
        sourceHandle: HANDLE.sourceTop,
        targetHandle: HANDLE.targetBottom,
      }
    : {
        sourceHandle: HANDLE.sourceBottom,
        targetHandle: HANDLE.targetTop,
      };
}

function makeEdge(options: {
  id: string;
  from: string;
  to: string;
  sourceHandle: string;
  targetHandle: string;
  label?: string;
  tone: WorkflowEdgeTone;
  type?: string;
}): WorkflowFlowEdge {
  const stroke = workflowEdgeStroke(options.tone);
  return {
    id: options.id,
    source: options.from,
    target: options.to,
    sourceHandle: options.sourceHandle,
    targetHandle: options.targetHandle,
    type: options.type ?? "smoothstep",
    label: options.label,
    data: { tone: options.tone },
    markerEnd: {
      type: MarkerType.ArrowClosed,
      color: stroke,
    },
    style: {
      stroke,
      strokeWidth: 1.75,
      strokeDasharray: options.tone === "return" ? "6 4" : undefined,
    },
    labelStyle: { fill: "var(--foreground)", fontSize: 11 },
    labelBgStyle: { fill: "var(--card)", fillOpacity: 0.92 },
    labelBgPadding: [4, 6],
    labelBgBorderRadius: 4,
  };
}

function placeStep(
  step: WorkflowStep,
  displayId: string,
  row: number,
  col: number,
  occupied: Set<string>,
  placed: Map<string, PlacedStep>,
  ordered: PlacedStep[],
  parentId?: string,
  prevStepId?: string,
): PlacedStep {
  const resolved: PlacedStep = {
    id: step.id,
    displayId,
    title: step.title,
    summary: step.summary,
    kind: step.kind,
    nextLabel: step.nextLabel,
    detail: step.detail,
    row,
    col,
    parentId,
    prevStepId,
    nextStepIds: [],
    source: step,
  };
  occupied.add(cellKey(row, col));
  placed.set(step.id, resolved);
  ordered.push(resolved);
  return resolved;
}

function preferredBranchDirection(
  branch: NonNullable<WorkflowStep["branches"]>[number],
  branchIndex: number,
): "up" | "down" {
  return branch.direction ?? (branchIndex % 2 === 0 ? "up" : "down");
}

function chooseBranchDirection(
  branch: NonNullable<WorkflowStep["branches"]>[number],
  branchIndex: number,
  parentRow: number,
  startCol: number,
  occupied: Set<string>,
): "up" | "down" {
  const preferred = preferredBranchDirection(branch, branchIndex);
  if (branch.direction) return preferred;
  const length = branch.steps.length;
  const preferredRow = parentRow + (preferred === "up" ? -1 : 1);
  if (branchFits(occupied, preferredRow, startCol, length)) return preferred;
  const opposite = preferred === "up" ? "down" : "up";
  const oppositeRow = parentRow + (opposite === "up" ? -1 : 1);
  if (branchFits(occupied, oppositeRow, startCol, length)) return opposite;
  return preferred;
}

function occupyBranchCells(
  occupied: Set<string>,
  row: number,
  startCol: number,
  length: number,
): void {
  for (let i = 0; i < length; i++) {
    occupied.add(cellKey(row, startCol + i));
  }
}

function directBranchesFitAdjacent(
  step: WorkflowStep,
  col: number,
  occupied: Set<string>,
): boolean {
  const simulated = new Set(occupied);
  const branches = step.branches ?? [];
  for (let branchIndex = 0; branchIndex < branches.length; branchIndex++) {
    const branch = branches[branchIndex];
    if (!branch || branch.steps.length === 0) continue;
    const direction = chooseBranchDirection(
      branch,
      branchIndex,
      0,
      col,
      simulated,
    );
    const row = direction === "up" ? -1 : 1;
    if (!branchFits(simulated, row, col, branch.steps.length)) return false;
    occupyBranchCells(simulated, row, col, branch.steps.length);
  }
  return true;
}

function layoutBranches(
  parent: PlacedStep,
  occupied: Set<string>,
  placed: Map<string, PlacedStep>,
  ordered: PlacedStep[],
): void {
  let branchSeq = 1;
  const branches = parent.source.branches ?? [];
  branches.forEach((branch, branchIndex) => {
    if (branch.steps.length === 0) return;
    const direction = chooseBranchDirection(
      branch,
      branchIndex,
      parent.row,
      parent.col,
      occupied,
    );
    const row = findBranchRow(
      occupied,
      parent.row,
      direction,
      parent.col,
      branch.steps.length,
    );
    let prevId = parent.id;
    branch.steps.forEach((step, stepIndex) => {
      const displayId = step.displayId ?? `${parent.displayId}-${branchSeq}`;
      branchSeq += 1;
      const placedStep = placeStep(
        step,
        displayId,
        row,
        parent.col + stepIndex,
        occupied,
        placed,
        ordered,
        parent.id,
        prevId,
      );
      prevId = placedStep.id;
      layoutBranches(placedStep, occupied, placed, ordered);
    });
  });
}

function addNext(
  stepsById: Record<string, ResolvedWorkflowStep>,
  from: string,
  to: string,
  tone: WorkflowEdgeTone,
  label?: string,
): void {
  const source = stepsById[from];
  if (!source) return;
  source.nextStepIds.push({ id: to, label, tone });
}

/**
 * Turn a declarative workflow into React Flow nodes/edges and resolved steps.
 */
export function layoutWorkflow(
  definition: WorkflowDefinition,
  options?: LayoutWorkflowOptions,
): WorkflowLayout {
  const orientation = options?.orientation ?? "horizontal";
  const ids = new Set<string>();
  collectIds(definition.steps, ids);

  const occupied = new Set<string>();
  const placed = new Map<string, PlacedStep>();
  const ordered: PlacedStep[] = [];

  let currentCol = 0;
  definition.steps.forEach((step, index) => {
    const displayId = step.displayId ?? String(index + 1);
    const prevStepId = index > 0 ? definition.steps[index - 1]?.id : undefined;
    if ((step.branches ?? []).some((branch) => branch.steps.length > 0)) {
      let shifts = 0;
      while (
        !directBranchesFitAdjacent(step, currentCol, occupied) &&
        shifts < 1000
      ) {
        currentCol += 1;
        shifts += 1;
      }
      if (shifts >= 1000) {
        throw new Error(
          `Could not place workflow step "${step.id}" without overlapping branches`,
        );
      }
    }
    const placedStep = placeStep(
      step,
      displayId,
      0,
      currentCol,
      occupied,
      placed,
      ordered,
      undefined,
      prevStepId,
    );
    layoutBranches(placedStep, occupied, placed, ordered);
    currentCol = placedStep.col + 1;
  });

  const stepsById: Record<string, ResolvedWorkflowStep> = {};
  for (const step of ordered) {
    stepsById[step.id] = toResolved(step);
  }

  const edges: WorkflowFlowEdge[] = [];
  let edgeSeq = 0;
  const nextEdgeId = (from: string, to: string) =>
    `e-${from}-${to}-${edgeSeq++}`;
  const sequentialHandles = nextStepHandles(orientation);

  for (let i = 0; i < definition.steps.length - 1; i++) {
    const from = definition.steps[i];
    const to = definition.steps[i + 1];
    if (!from || !to) continue;
    edges.push(
      makeEdge({
        id: nextEdgeId(from.id, to.id),
        from: from.id,
        to: to.id,
        sourceHandle: sequentialHandles.sourceHandle,
        targetHandle: sequentialHandles.targetHandle,
        label: from.nextLabel,
        tone: "default",
      }),
    );
    addNext(stepsById, from.id, to.id, "default", from.nextLabel);
  }

  const walkBranches = (step: WorkflowStep) => {
    const parent = placed.get(step.id);
    if (!parent) return;
    for (const branch of step.branches ?? []) {
      if (branch.steps.length === 0) continue;
      const first = branch.steps[0];
      const last = branch.steps[branch.steps.length - 1];
      if (!first || !last) continue;
      const firstPlaced = placed.get(first.id);
      if (!firstPlaced) continue;
      const goingUp = firstPlaced.row < parent.row;
      const tone = branch.tone ?? "error";
      const handles = branchHandles(goingUp, orientation);
      edges.push(
        makeEdge({
          id: nextEdgeId(parent.id, first.id),
          from: parent.id,
          to: first.id,
          sourceHandle: handles.sourceHandle,
          targetHandle: handles.targetHandle,
          label: branch.label,
          tone,
        }),
      );
      addNext(stepsById, parent.id, first.id, tone, branch.label);

      for (let i = 0; i < branch.steps.length - 1; i++) {
        const from = branch.steps[i];
        const to = branch.steps[i + 1];
        if (!from || !to) continue;
        edges.push(
          makeEdge({
            id: nextEdgeId(from.id, to.id),
            from: from.id,
            to: to.id,
            sourceHandle: sequentialHandles.sourceHandle,
            targetHandle: sequentialHandles.targetHandle,
            label: from.nextLabel,
            tone: "default",
          }),
        );
        addNext(stepsById, from.id, to.id, "default", from.nextLabel);
      }

      if (branch.returnTo) {
        const target = placed.get(branch.returnTo);
        const lastPlaced = placed.get(last.id);
        if (!target || !lastPlaced) {
          throw new Error(
            `Unknown returnTo "${branch.returnTo}" from step "${last.id}"`,
          );
        }
        const returnHandles = handlesForReturn(lastPlaced, target, orientation);
        edges.push(
          makeEdge({
            id: nextEdgeId(last.id, target.id),
            from: last.id,
            to: target.id,
            sourceHandle: returnHandles.sourceHandle,
            targetHandle: returnHandles.targetHandle,
            label: branch.returnLabel,
            tone: "return",
            type: "smoothstep",
          }),
        );
        addNext(stepsById, last.id, target.id, "return", branch.returnLabel);
      }

      for (const child of branch.steps) {
        walkBranches(child);
      }
    }
  };

  for (const step of definition.steps) {
    walkBranches(step);
  }

  for (const extra of definition.extraEdges ?? []) {
    const from = placed.get(extra.from);
    const to = placed.get(extra.to);
    if (!from || !to) {
      throw new Error(
        `Unknown extraEdge ${extra.from} -> ${extra.to} in workflow "${definition.id}"`,
      );
    }
    const tone = extra.tone ?? "default";
    const handles = handlesForRelative(from, to, orientation);
    edges.push(
      makeEdge({
        id: nextEdgeId(extra.from, extra.to),
        from: extra.from,
        to: extra.to,
        sourceHandle: handles.sourceHandle,
        targetHandle: handles.targetHandle,
        label: extra.label,
        tone,
        type: "smoothstep",
      }),
    );
    addNext(stepsById, extra.from, extra.to, tone, extra.label);
  }

  const nodes: WorkflowFlowNode[] = ordered.map((step) => ({
    id: step.id,
    type: "workflow",
    position: nodePosition(step.row, step.col, orientation),
    data: {
      displayId: step.displayId,
      title: step.title,
      summary: step.summary,
      kind: step.kind,
      isActive: false,
      isDimmed: false,
    },
    draggable: false,
    connectable: false,
    selectable: true,
  }));

  return {
    nodes,
    edges,
    stepsById,
    orderedSteps: ordered.map(toResolved),
  };
}
