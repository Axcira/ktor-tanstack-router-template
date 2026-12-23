import type { ReactNode } from "react";

export type WorkflowNodeKind = "manual" | "auto" | "integration" | "external";

export type WorkflowEdgeTone = "default" | "error" | "return";

export type WorkflowLink = {
  label: string;
  to: string;
  external?: boolean;
};

export type WorkflowStepDetail = {
  description?: ReactNode;
  links?: WorkflowLink[];
};

export type WorkflowBranch = {
  direction?: "up" | "down";
  label?: string;
  tone?: "default" | "error";
  steps: WorkflowStep[];
  returnTo?: string;
  returnLabel?: string;
};

export type WorkflowStep = {
  id: string;
  displayId?: string;
  title: string;
  summary: string;
  kind: WorkflowNodeKind;
  nextLabel?: string;
  detail?: WorkflowStepDetail;
  branches?: WorkflowBranch[];
};

export type WorkflowExtraEdge = {
  from: string;
  to: string;
  label?: string;
  tone?: WorkflowEdgeTone;
};

export type WorkflowDefinition = {
  id: string;
  title?: string;
  description?: string;
  steps: WorkflowStep[];
  extraEdges?: WorkflowExtraEdge[];
};

export type WorkflowDetailMode = "responsive" | "sheet" | "dialog" | "none";

export type WorkflowDiagramVariant = "default" | "embedded";

export type WorkflowOrientation = "horizontal" | "vertical";

export type ResolvedNextStep = {
  id: string;
  label?: string;
  tone: WorkflowEdgeTone;
};

export type ResolvedWorkflowStep = {
  id: string;
  displayId: string;
  title: string;
  summary: string;
  kind: WorkflowNodeKind;
  nextLabel?: string;
  detail?: WorkflowStepDetail;
  row: number;
  col: number;
  parentId?: string;
  prevStepId?: string;
  nextStepIds: ResolvedNextStep[];
};

/** Identity helper so workflow literals keep their inferred types. */
export function defineWorkflow<const T extends WorkflowDefinition>(def: T): T {
  return def;
}
