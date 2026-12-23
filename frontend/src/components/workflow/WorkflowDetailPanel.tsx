import { ExternalLink } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLink, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/useMobile";
import { cn } from "@/lib/utils";
import {
  isExternalWorkflowLink,
  WORKFLOW_KIND_CLASS,
  WORKFLOW_KIND_LABEL,
} from "./kinds";
import type {
  ResolvedWorkflowStep,
  WorkflowDetailMode,
  WorkflowLink,
} from "./types";

type WorkflowDetailPanelProps = {
  step: ResolvedWorkflowStep | null;
  open: boolean;
  detailMode: WorkflowDetailMode;
  onOpenChange: (open: boolean) => void;
  onSelectStep: (stepId: string) => void;
};

function KindBadge({ step }: { step: ResolvedWorkflowStep }) {
  return (
    <Badge
      variant="outline"
      className={cn("border", WORKFLOW_KIND_CLASS[step.kind])}
    >
      {WORKFLOW_KIND_LABEL[step.kind]}
    </Badge>
  );
}

function DetailLinks({ links }: { links: WorkflowLink[] }) {
  return (
    <div className="flex flex-wrap gap-2">
      {links.map((link) =>
        isExternalWorkflowLink(link.to, link.external) ? (
          <a
            key={`${link.label}-${link.to}`}
            href={link.to}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            {link.label}
            <ExternalLink />
          </a>
        ) : (
          <ButtonLink
            key={`${link.label}-${link.to}`}
            to={link.to as never}
            variant="outline"
            size="sm"
          >
            {link.label}
          </ButtonLink>
        ),
      )}
    </div>
  );
}

function DetailBody({ step }: { step: ResolvedWorkflowStep }) {
  const description = step.detail?.description;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="secondary">{step.displayId}</Badge>
        <KindBadge step={step} />
      </div>
      {typeof description === "string" ? (
        <p className="whitespace-pre-wrap text-sm leading-relaxed">
          {description}
        </p>
      ) : description ? (
        <div className="text-sm leading-relaxed">{description}</div>
      ) : null}
      {step.detail?.links && step.detail.links.length > 0 ? (
        <DetailLinks links={step.detail.links} />
      ) : null}
    </div>
  );
}

function DetailNav({
  step,
  onSelectStep,
}: {
  step: ResolvedWorkflowStep;
  onSelectStep: (stepId: string) => void;
}) {
  return (
    <div className="flex w-full flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-between">
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={!step.prevStepId}
        onClick={() => {
          if (step.prevStepId) onSelectStep(step.prevStepId);
        }}
      >
        前のステップ
      </Button>
      <div className="flex flex-wrap gap-2">
        {step.nextStepIds.length === 0 ? (
          <Button type="button" variant="outline" size="sm" disabled>
            次のステップ
          </Button>
        ) : (
          step.nextStepIds.map((next, index) => (
            <Button
              // biome-ignore lint/suspicious/noArrayIndexKey: duplicate destinations need a stable unique key
              key={`${next.id}-${next.tone}-${next.label ?? ""}-${index}`}
              type="button"
              variant={next.tone === "error" ? "destructive" : "filled"}
              size="sm"
              onClick={() => onSelectStep(next.id)}
            >
              {next.label
                ? `次へ: ${next.label}`
                : next.tone === "return"
                  ? "戻る"
                  : "次のステップ"}
            </Button>
          ))
        )}
      </div>
    </div>
  );
}

export function WorkflowDetailPanel({
  step,
  open,
  detailMode,
  onOpenChange,
  onSelectStep,
}: WorkflowDetailPanelProps) {
  const isMobile = useIsMobile();
  if (detailMode === "none" || !step) return null;

  const mode =
    detailMode === "responsive" ? (isMobile ? "drawer" : "sheet") : detailMode;

  if (mode === "dialog") {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="flex max-h-[85dvh] flex-col sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{step.title}</DialogTitle>
            <DialogDescription>{step.summary}</DialogDescription>
          </DialogHeader>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <DetailBody step={step} />
          </div>
          <DialogFooter>
            <DetailNav step={step} onSelectStep={onSelectStep} />
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  if (mode === "drawer") {
    return (
      <Drawer open={open} onOpenChange={onOpenChange} showSwipeHandle>
        <DrawerContent>
          <DrawerHeader>
            <DrawerTitle>{step.title}</DrawerTitle>
            <DrawerDescription>{step.summary}</DrawerDescription>
          </DrawerHeader>
          <div className="overflow-y-auto px-4 py-3">
            <DetailBody step={step} />
          </div>
          <DrawerFooter>
            <DetailNav step={step} onSelectStep={onSelectStep} />
          </DrawerFooter>
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      modal={false}
      disablePointerDismissal
    >
      <SheetContent
        side="right"
        className="w-full sm:max-w-md"
        showOverlay={false}
      >
        <SheetHeader>
          <SheetTitle>{step.title}</SheetTitle>
          <SheetDescription>{step.summary}</SheetDescription>
        </SheetHeader>
        <div className="overflow-y-auto px-6">
          <DetailBody step={step} />
        </div>
        <SheetFooter>
          <DetailNav step={step} onSelectStep={onSelectStep} />
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
