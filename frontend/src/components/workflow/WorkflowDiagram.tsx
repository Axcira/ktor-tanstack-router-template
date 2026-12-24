import {
  Background,
  BackgroundVariant,
  Panel,
  ReactFlow,
  type ReactFlowInstance,
  ReactFlowProvider,
  useReactFlow,
} from "@xyflow/react";
import { Maximize2, ZoomIn, ZoomOut } from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  WORKFLOW_EDGE_LABEL,
  WORKFLOW_KIND_CLASS,
  WORKFLOW_KIND_LABEL,
  WORKFLOW_KINDS,
} from "./kinds";
import {
  layoutWorkflow,
  WORKFLOW_NODE_HEIGHT,
  WORKFLOW_NODE_WIDTH,
  type WorkflowFlowEdge,
  type WorkflowFlowNode,
} from "./layout";
import type {
  WorkflowDefinition,
  WorkflowDetailMode,
  WorkflowDiagramVariant,
  WorkflowNodeKind,
  WorkflowOrientation,
} from "./types";
import { WorkflowDetailPanel } from "./WorkflowDetailPanel";
import { WorkflowNode } from "./WorkflowNode";
import "@xyflow/react/dist/style.css";
import "./workflow.css";

const nodeTypes = { workflow: WorkflowNode };

const READABLE_MIN_ZOOM = 0.85;
const READABLE_ZOOM = 0.9;
const FOCUS_PADDING = 40;

export type WorkflowDiagramProps = {
  workflow: WorkflowDefinition;
  activeNodeId?: string;
  detailMode?: WorkflowDetailMode;
  showLegend?: boolean;
  showControls?: boolean;
  variant?: WorkflowDiagramVariant;
  orientation?: WorkflowOrientation;
  heightClassName?: string;
  onNodeSelect?: (stepId: string) => void;
  className?: string;
};

function applyReadableViewport(
  instance: ReactFlowInstance<WorkflowFlowNode, WorkflowFlowEdge>,
  options: {
    nodes: WorkflowFlowNode[];
    orientation: WorkflowOrientation;
    activeNodeId?: string;
  },
): void {
  const { nodes, orientation, activeNodeId } = options;
  if (nodes.length === 0) return;

  void instance
    .fitView({ padding: 0.16, minZoom: 0.1, maxZoom: 1 })
    .then(() => {
      const fittedZoom = instance.getViewport().zoom;
      if (fittedZoom >= READABLE_MIN_ZOOM) return;

      const focusId =
        activeNodeId && nodes.some((node) => node.id === activeNodeId)
          ? activeNodeId
          : nodes[0]?.id;
      const focus = nodes.find((node) => node.id === focusId) ?? nodes[0];
      if (!focus) return;

      const minX = Math.min(...nodes.map((node) => node.position.x));
      const minY = Math.min(...nodes.map((node) => node.position.y));
      const zoom = READABLE_ZOOM;

      if (orientation === "vertical") {
        const leftAnchor = Math.min(minX, focus.position.x);
        void instance.setViewport({
          x: FOCUS_PADDING - leftAnchor * zoom,
          y: FOCUS_PADDING - focus.position.y * zoom,
          zoom,
        });
        return;
      }

      const topAnchor = Math.min(minY, focus.position.y);
      void instance.setViewport({
        x: FOCUS_PADDING - focus.position.x * zoom,
        y: FOCUS_PADDING - topAnchor * zoom,
        zoom,
      });
    })
    .catch(() => {
      // jsdom and unmeasured containers cannot compute a viewport.
    });
}

function WorkflowControls() {
  const { zoomIn, zoomOut, fitView } = useReactFlow();
  return (
    <Panel position="bottom-right" className="flex gap-1">
      <Button
        type="button"
        variant="outline"
        size="icon-sm"
        aria-label="ズームイン"
        onClick={() => {
          void zoomIn();
        }}
      >
        <ZoomIn />
      </Button>
      <Button
        type="button"
        variant="outline"
        size="icon-sm"
        aria-label="ズームアウト"
        onClick={() => {
          void zoomOut();
        }}
      >
        <ZoomOut />
      </Button>
      <Button
        type="button"
        variant="outline"
        size="icon-sm"
        aria-label="全体表示"
        onClick={() => {
          void fitView({ padding: 0.16, minZoom: 0.1, maxZoom: 1 });
        }}
      >
        <Maximize2 />
      </Button>
    </Panel>
  );
}

function WorkflowLegend({
  highlightKind,
  onToggleKind,
}: {
  highlightKind: WorkflowNodeKind | null;
  onToggleKind: (kind: WorkflowNodeKind) => void;
}) {
  return (
    <div className="flex flex-col gap-2 border-b border-border bg-card/80 px-3 py-2 text-xs">
      <div className="flex flex-wrap items-center gap-1.5">
        {WORKFLOW_KINDS.map((kind) => {
          const pressed = highlightKind === kind;
          return (
            <button
              key={kind}
              type="button"
              aria-pressed={pressed}
              onClick={() => onToggleKind(kind)}
              className={cn(
                "inline-flex items-center rounded-sm border px-2 py-0.5 font-medium transition-opacity",
                WORKFLOW_KIND_CLASS[kind],
                highlightKind && !pressed && "opacity-40",
              )}
            >
              {WORKFLOW_KIND_LABEL[kind]}
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-3 text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-px w-6 bg-outline" />
          {WORKFLOW_EDGE_LABEL.default}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-px w-6 bg-destructive" />
          {WORKFLOW_EDGE_LABEL.error}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0 w-6 border-t border-dashed border-muted-foreground" />
          {WORKFLOW_EDGE_LABEL.return}
        </span>
      </div>
    </div>
  );
}

function WorkflowDiagramInner({
  workflow,
  activeNodeId,
  detailMode = "responsive",
  showLegend = true,
  showControls = true,
  variant = "default",
  orientation = "horizontal",
  heightClassName,
  onNodeSelect,
  className,
}: WorkflowDiagramProps) {
  const flowId = useId().replace(/:/g, "");
  const layout = useMemo(
    () => layoutWorkflow(workflow, { orientation }),
    [workflow, orientation],
  );
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [highlightKind, setHighlightKind] = useState<WorkflowNodeKind | null>(
    null,
  );
  const previousSelectedRef = useRef<string | null>(null);
  const { getViewport, setCenter } = useReactFlow<
    WorkflowFlowNode,
    WorkflowFlowEdge
  >();

  const selectStep = useCallback(
    (stepId: string) => {
      setSelectedStepId(stepId);
      if (detailMode !== "none") setPanelOpen(true);
      onNodeSelect?.(stepId);
    },
    [detailMode, onNodeSelect],
  );

  const nodes: WorkflowFlowNode[] = useMemo(
    () =>
      layout.nodes.map((node) => ({
        ...node,
        selected: node.id === selectedStepId && panelOpen,
        data: {
          ...node.data,
          isActive: node.id === activeNodeId,
          isDimmed: highlightKind != null && node.data.kind !== highlightKind,
          onActivate: () => selectStep(node.id),
        },
      })),
    [
      activeNodeId,
      highlightKind,
      layout.nodes,
      panelOpen,
      selectStep,
      selectedStepId,
    ],
  );

  const edges: WorkflowFlowEdge[] = layout.edges;
  const selectedStep = selectedStepId
    ? (layout.stepsById[selectedStepId] ?? null)
    : null;

  useEffect(() => {
    const previous = previousSelectedRef.current;
    previousSelectedRef.current = selectedStepId;
    if (
      !panelOpen ||
      !selectedStepId ||
      !previous ||
      previous === selectedStepId
    ) {
      return;
    }
    const node = layout.nodes.find((item) => item.id === selectedStepId);
    if (!node || layout.nodes.length === 0) return;
    try {
      const zoom = getViewport().zoom;
      void setCenter(
        node.position.x + WORKFLOW_NODE_WIDTH / 2,
        node.position.y + WORKFLOW_NODE_HEIGHT / 2,
        { zoom, duration: 200 },
      );
    } catch {
      // jsdom may not provide a usable React Flow viewport.
    }
  }, [getViewport, layout.nodes, panelOpen, selectedStepId, setCenter]);

  const heightClass =
    heightClassName ?? (variant === "embedded" ? "h-72" : "h-[32rem]");

  return (
    <div
      className={cn(
        "workflow-diagram overflow-hidden border border-border bg-card",
        variant === "embedded" ? "rounded-md" : "rounded-lg",
        className,
      )}
    >
      {workflow.title || workflow.description ? (
        <div className="border-b border-border px-3 py-2">
          {workflow.title ? (
            <p className="text-sm font-medium">{workflow.title}</p>
          ) : null}
          {workflow.description ? (
            <p className="text-xs text-muted-foreground">
              {workflow.description}
            </p>
          ) : null}
        </div>
      ) : null}
      {showLegend ? (
        <WorkflowLegend
          highlightKind={highlightKind}
          onToggleKind={(kind) =>
            setHighlightKind((current) => (current === kind ? null : kind))
          }
        />
      ) : null}
      <div className={cn("relative w-full", heightClass)}>
        <ReactFlow
          id={flowId}
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          nodesDraggable={false}
          nodesConnectable={false}
          elementsSelectable
          panOnDrag
          zoomOnScroll={false}
          zoomOnPinch
          preventScrolling={false}
          minZoom={0.1}
          maxZoom={1.6}
          proOptions={{ hideAttribution: true }}
          onInit={(instance) => {
            applyReadableViewport(instance, {
              nodes: layout.nodes,
              orientation,
              activeNodeId,
            });
          }}
          onNodeClick={(_event, node) => {
            selectStep(node.id);
          }}
          onPaneClick={() => {
            setPanelOpen(false);
          }}
          onKeyDown={(event) => {
            if (event.key !== "Enter" && event.key !== " ") return;
            const target = event.target;
            if (!(target instanceof HTMLElement)) return;
            const nodeElement = target.closest(".react-flow__node");
            const nodeId = nodeElement?.getAttribute("data-id");
            if (!nodeId) return;
            event.preventDefault();
            selectStep(nodeId);
          }}
        >
          <Background
            id={`${flowId}-bg`}
            variant={BackgroundVariant.Dots}
            color="var(--muted-foreground)"
            gap={18}
            size={1}
          />
          {showControls ? <WorkflowControls /> : null}
        </ReactFlow>
      </div>
      <WorkflowDetailPanel
        step={selectedStep}
        open={panelOpen && selectedStep != null}
        detailMode={detailMode}
        onOpenChange={setPanelOpen}
        onSelectStep={selectStep}
      />
    </div>
  );
}

export function WorkflowDiagram(props: WorkflowDiagramProps) {
  const orientation = props.orientation ?? "horizontal";
  return (
    <ReactFlowProvider>
      <WorkflowDiagramInner
        key={`${props.workflow.id}:${orientation}`}
        {...props}
        orientation={orientation}
      />
    </ReactFlowProvider>
  );
}
