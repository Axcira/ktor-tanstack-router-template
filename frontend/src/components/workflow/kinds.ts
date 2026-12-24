import type { WorkflowEdgeTone, WorkflowNodeKind } from "./types";

export const WORKFLOW_KIND_LABEL: Record<WorkflowNodeKind, string> = {
  manual: "ユーザー操作",
  auto: "システム自動",
  integration: "外部連携",
  external: "システム外",
};

export const WORKFLOW_KIND_CLASS: Record<WorkflowNodeKind, string> = {
  manual:
    "border-success bg-success-container text-success-container-foreground",
  auto: "border-warning bg-warning-container text-warning-container-foreground",
  integration: "border-info bg-info-container text-info-container-foreground",
  external: "border-outline-variant bg-surface-container-high text-foreground",
};

export const WORKFLOW_KINDS: WorkflowNodeKind[] = [
  "manual",
  "auto",
  "integration",
  "external",
];

export const WORKFLOW_EDGE_LABEL: Record<WorkflowEdgeTone, string> = {
  default: "通常",
  error: "例外分岐",
  return: "戻りループ",
};

export function workflowEdgeStroke(tone: WorkflowEdgeTone): string {
  switch (tone) {
    case "error":
      return "var(--destructive)";
    case "return":
      return "var(--muted-foreground)";
    default:
      return "var(--outline)";
  }
}

export function isExternalWorkflowLink(
  to: string,
  external?: boolean,
): boolean {
  return Boolean(external) || /^https?:\/\//i.test(to);
}
