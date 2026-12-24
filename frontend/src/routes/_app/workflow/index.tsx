import { createFileRoute } from "@tanstack/react-router";
import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  WorkflowDiagram,
  type WorkflowOrientation,
} from "@/components/workflow";
import {
  EMBEDDED_SCREENS,
  embeddedManualWorkflow,
  orderFulfillmentWorkflow,
} from "./-components/order-fulfillment";

export const Route = createFileRoute("/_app/workflow/")({
  component: WorkflowPage,
});

function WorkflowPage() {
  const [currentScreen, setCurrentScreen] =
    useState<(typeof EMBEDDED_SCREENS)[number]["id"]>("open-dashboard");
  const [manualOpen, setManualOpen] = useState(true);
  const [orientation, setOrientation] =
    useState<WorkflowOrientation>("horizontal");
  const activeNodeId =
    EMBEDDED_SCREENS.find((screen) => screen.id === currentScreen)?.nodeId ??
    "open-dashboard";

  return (
    <div className="container mx-auto space-y-6 p-6">
      <div className="space-y-2">
        <h1 className="text-3xl font-bold tracking-tight">業務フロー</h1>
        <p className="text-muted-foreground">
          宣言的な定義から業務フロー図を描画します。カードを選ぶと手順の詳細と関連画面へのリンクを確認できます。
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>受注から出荷までの見本</CardTitle>
          <CardDescription>
            {orientation === "vertical"
              ? "上から下が通常の流れです。材料不足は右、検品NGは左の例外レーン、戻りは破線で示します。"
              : "左から右が通常の流れです。材料不足は上、検品NGは下の例外レーン、戻りは破線で示します。"}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant={orientation === "horizontal" ? "filled" : "outline"}
              onClick={() => setOrientation("horizontal")}
            >
              横向き
            </Button>
            <Button
              type="button"
              size="sm"
              variant={orientation === "vertical" ? "filled" : "outline"}
              onClick={() => setOrientation("vertical")}
            >
              縦向き
            </Button>
          </div>
          <WorkflowDiagram
            workflow={orderFulfillmentWorkflow}
            orientation={orientation}
            className="rounded-md"
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>ページ内への埋め込み</CardTitle>
          <CardDescription>
            利用マニュアルとして各画面に置く想定です。現在の画面を切り替えると、対応する工程が強調されます。
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {EMBEDDED_SCREENS.map((screen) => (
              <Button
                key={screen.id}
                type="button"
                size="sm"
                variant={currentScreen === screen.id ? "filled" : "outline"}
                onClick={() => setCurrentScreen(screen.id)}
              >
                {screen.label}
              </Button>
            ))}
          </div>

          <WorkflowDiagram
            workflow={embeddedManualWorkflow}
            activeNodeId={activeNodeId}
            variant="embedded"
          />

          <Collapsible open={manualOpen} onOpenChange={setManualOpen}>
            <CollapsibleTrigger
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              <ChevronDown />
              折りたたみ埋め込み
            </CollapsibleTrigger>
            <CollapsibleContent className="pt-3">
              <WorkflowDiagram
                workflow={embeddedManualWorkflow}
                activeNodeId={activeNodeId}
                variant="embedded"
                showLegend={false}
              />
            </CollapsibleContent>
          </Collapsible>
        </CardContent>
      </Card>
    </div>
  );
}
