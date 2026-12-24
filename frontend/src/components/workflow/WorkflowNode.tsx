import { Handle, type NodeProps, Position } from "@xyflow/react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { WORKFLOW_KIND_CLASS } from "./kinds";
import { HANDLE, type WorkflowFlowNode } from "./layout";

const handleClassName =
  "!h-2 !w-2 !min-h-2 !min-w-2 !border-0 !bg-transparent opacity-0";

export function WorkflowNode({ data, selected }: NodeProps<WorkflowFlowNode>) {
  return (
    <button
      type="button"
      aria-label={`${data.displayId} ${data.title}`}
      data-testid={`workflow-node-${data.displayId}`}
      data-kind={data.kind}
      data-active={data.isActive ? "true" : "false"}
      data-dimmed={data.isDimmed ? "true" : "false"}
      data-selected={selected ? "true" : "false"}
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        event.stopPropagation();
        data.onActivate?.();
      }}
      className={cn(
        "relative flex h-[96px] w-[220px] flex-col cursor-pointer rounded-lg border px-3 py-2 text-left shadow-sm transition-[opacity,box-shadow] hover:shadow-md",
        WORKFLOW_KIND_CLASS[data.kind],
        data.isActive &&
          "ring-2 ring-primary ring-offset-2 ring-offset-background",
        !data.isActive && selected && "ring-2 ring-ring",
        data.isDimmed && "opacity-30",
      )}
    >
      <Handle
        id={HANDLE.targetTop}
        type="target"
        position={Position.Top}
        className={handleClassName}
        isConnectable={false}
      />
      <Handle
        id={HANDLE.targetTopReturn}
        type="target"
        position={Position.Top}
        className={handleClassName}
        isConnectable={false}
        style={{ left: "82%" }}
      />
      <Handle
        id={HANDLE.sourceTop}
        type="source"
        position={Position.Top}
        className={handleClassName}
        isConnectable={false}
      />
      <Handle
        id={HANDLE.sourceTopReturn}
        type="source"
        position={Position.Top}
        className={handleClassName}
        isConnectable={false}
        style={{ left: "82%" }}
      />
      <Handle
        id={HANDLE.targetRight}
        type="target"
        position={Position.Right}
        className={handleClassName}
        isConnectable={false}
      />
      <Handle
        id={HANDLE.targetRightReturn}
        type="target"
        position={Position.Right}
        className={handleClassName}
        isConnectable={false}
        style={{ top: "82%" }}
      />
      <Handle
        id={HANDLE.sourceRight}
        type="source"
        position={Position.Right}
        className={handleClassName}
        isConnectable={false}
      />
      <Handle
        id={HANDLE.sourceRightReturn}
        type="source"
        position={Position.Right}
        className={handleClassName}
        isConnectable={false}
        style={{ top: "82%" }}
      />
      <Handle
        id={HANDLE.targetBottom}
        type="target"
        position={Position.Bottom}
        className={handleClassName}
        isConnectable={false}
      />
      <Handle
        id={HANDLE.targetBottomReturn}
        type="target"
        position={Position.Bottom}
        className={handleClassName}
        isConnectable={false}
        style={{ left: "82%" }}
      />
      <Handle
        id={HANDLE.sourceBottom}
        type="source"
        position={Position.Bottom}
        className={handleClassName}
        isConnectable={false}
      />
      <Handle
        id={HANDLE.sourceBottomReturn}
        type="source"
        position={Position.Bottom}
        className={handleClassName}
        isConnectable={false}
        style={{ left: "82%" }}
      />
      <Handle
        id={HANDLE.targetLeft}
        type="target"
        position={Position.Left}
        className={handleClassName}
        isConnectable={false}
      />
      <Handle
        id={HANDLE.targetLeftReturn}
        type="target"
        position={Position.Left}
        className={handleClassName}
        isConnectable={false}
        style={{ top: "82%" }}
      />
      <Handle
        id={HANDLE.sourceLeft}
        type="source"
        position={Position.Left}
        className={handleClassName}
        isConnectable={false}
      />
      <Handle
        id={HANDLE.sourceLeftReturn}
        type="source"
        position={Position.Left}
        className={handleClassName}
        isConnectable={false}
        style={{ top: "82%" }}
      />

      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 flex-1 text-sm font-medium leading-snug">
          {data.title}
        </p>
        <span className="shrink-0 text-xs font-semibold tabular-nums opacity-80">
          {data.displayId}
        </span>
      </div>
      <p className="mt-1 line-clamp-2 text-xs leading-snug opacity-90">
        {data.summary}
      </p>
      {data.isActive ? (
        <Badge
          variant="outline"
          className="absolute -top-2 right-2 border-primary bg-primary-container text-on-primary-container"
        >
          現在地
        </Badge>
      ) : null}
    </button>
  );
}
