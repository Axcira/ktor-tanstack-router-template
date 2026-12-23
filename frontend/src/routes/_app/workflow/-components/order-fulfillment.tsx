import { defineWorkflow } from "@/components/workflow";
import { AllocateHint } from "./AllocateHint";

export const orderFulfillmentWorkflow = defineWorkflow({
  id: "order-fulfillment",
  title: "受注から出荷まで",
  description: "材料不足と検品NGは例外レーン、戻りは破線で示します。",
  steps: [
    {
      id: "order",
      title: "受注",
      summary: "顧客からの注文を受け付け、内容を確認する",
      kind: "manual",
      nextLabel: "受付完了",
      detail: {
        description:
          "営業または受注担当が注文内容、納期、数量を確認します。\n不備があれば顧客へ差し戻します。",
        links: [{ label: "ダッシュボードへ", to: "/dashboard" }],
      },
    },
    {
      id: "allocate",
      title: "材料引き当て",
      summary: "必要材料を在庫から引き当てる",
      kind: "auto",
      nextLabel: "材料充足",
      detail: {
        description: <AllocateHint />,
        links: [{ label: "マスタを開く", to: "/masters" }],
      },
      branches: [
        {
          direction: "up",
          label: "材料不足",
          tone: "error",
          returnTo: "allocate",
          returnLabel: "再引き当て",
          steps: [
            {
              id: "shortage",
              title: "不足分計算",
              summary: "不足している材料と数量を算出する",
              kind: "auto",
              detail: {
                description:
                  "引当できなかった品目と数量を自動計算し、発注候補として渡します。",
              },
            },
            {
              id: "purchase",
              title: "発注",
              summary: "不足材料を仕入先へ発注する",
              kind: "manual",
              detail: {
                description:
                  "購買担当が仕入先、数量、希望納期を確認して発注します。",
                links: [{ label: "記事一覧を見る", to: "/articles" }],
              },
            },
            {
              id: "stock-in",
              title: "在庫登録",
              summary: "入荷した材料を在庫へ登録する",
              kind: "manual",
              detail: {
                description:
                  "入荷検品のあと在庫数を更新し、材料引き当てへ戻します。",
              },
            },
          ],
        },
      ],
    },
    {
      id: "produce",
      title: "生産",
      summary: "工場で製品を製造する",
      kind: "external",
      detail: {
        description:
          "生産は工場側の工程です。このシステムでは進捗の受け取りだけを扱います。",
      },
    },
    {
      id: "register",
      title: "生産品登録",
      summary: "完成品をシステムへ登録する",
      kind: "manual",
      nextLabel: "検品OK",
      detail: {
        description: "完成数量とロットを登録し、出荷準備へ進めます。",
        links: [{ label: "マスタを開く", to: "/masters" }],
      },
      branches: [
        {
          label: "検品NG",
          tone: "error",
          returnTo: "register",
          returnLabel: "再登録",
          steps: [
            {
              id: "rework",
              title: "再加工",
              summary: "不良が見つかった製品を工場で再加工する",
              kind: "external",
              detail: {
                description:
                  "検品で不良となったロットを工場へ差し戻し、再加工を行います。",
              },
            },
            {
              id: "re-inspect",
              title: "再検品",
              summary: "再加工後の品質を確認する",
              kind: "manual",
              detail: {
                description:
                  "再加工された製品を再検品し、合格したら生産品登録へ戻します。",
              },
            },
          ],
        },
      ],
    },
    {
      id: "invoice",
      title: "納品書/請求書",
      summary: "納品書と請求書を発行する",
      kind: "manual",
      nextLabel: "発行完了",
      detail: {
        description: "出荷前に納品書と請求書を発行し、金額と宛先を確認します。",
      },
      branches: [
        {
          label: "内容不備",
          tone: "error",
          returnTo: "invoice",
          returnLabel: "再発行",
          steps: [
            {
              id: "fix-invoice",
              title: "請求内容修正",
              summary: "宛先や金額の誤りを修正する",
              kind: "manual",
              detail: {
                description:
                  "金額・宛先・数量の誤りを修正し、再度発行処理を行います。",
              },
            },
          ],
        },
        {
          direction: "down",
          label: "承認差し戻し",
          tone: "error",
          returnTo: "invoice",
          returnLabel: "再確認",
          steps: [
            {
              id: "reapprove",
              title: "上長再承認",
              summary: "値引や特記事項の承認を取り直す",
              kind: "manual",
              detail: {
                description:
                  "上長から差し戻された請求書の内容を見直し、再承認を取得します。",
              },
            },
          ],
        },
      ],
    },
    {
      id: "deliver",
      title: "配送連携",
      summary: "外部配送APIへ出荷指示を送信する",
      kind: "integration",
      nextLabel: "連携成功",
      detail: {
        description: (
          <div className="space-y-2">
            <p>配送会社の API へ出荷指示を送り、追跡番号を受け取ります。</p>
            <ul className="list-disc space-y-1 pl-5">
              <li>送信内容: 届け先、個口、希望日</li>
              <li>受信内容: 受付番号と追跡番号</li>
            </ul>
          </div>
        ),
        links: [
          {
            label: "配送会社の案内",
            to: "https://example.com/shipping",
            external: true,
          },
        ],
      },
      branches: [
        {
          label: "APIエラー",
          tone: "error",
          returnTo: "ship",
          returnLabel: "手動引継",
          steps: [
            {
              id: "manual-slip",
              title: "手動伝票作成",
              summary: "API障害時に送り状を手動発行する",
              kind: "manual",
              detail: {
                description:
                  "配送会社のAPIが利用できない場合、管理画面から手動で送り状を作成して出荷工程へ引き継ぎます。",
              },
            },
          ],
        },
      ],
    },
    {
      id: "ship",
      title: "出荷",
      summary: "配送業者が荷物を出荷する",
      kind: "external",
      detail: {
        description: "倉庫から荷物を引き渡し、配送業者が出荷します。",
        links: [{ label: "ダッシュボードへ", to: "/dashboard" }],
      },
    },
  ],
});

export const embeddedManualWorkflow = defineWorkflow({
  id: "embedded-manual",
  title: "画面の使い方",
  description: "いま開いている画面に対応する工程が強調されます。",
  steps: [
    {
      id: "open-dashboard",
      title: "状況確認",
      summary: "ダッシュボードで全体の進み具合を見る",
      kind: "manual",
      detail: {
        description: "最初にダッシュボードで未処理の件数を確認します。",
        links: [{ label: "ダッシュボード", to: "/dashboard" }],
      },
    },
    {
      id: "open-articles",
      title: "記事を扱う",
      summary: "記事一覧から対象を探す",
      kind: "manual",
      detail: {
        description: "記事一覧で対象を探し、必要なら新規作成します。",
        links: [{ label: "記事一覧", to: "/articles" }],
      },
    },
    {
      id: "open-masters",
      title: "マスタを整える",
      summary: "取引先や品目のマスタを確認する",
      kind: "auto",
      detail: {
        description: "マスタ画面で有効な取引先・品目を確認します。",
        links: [{ label: "マスタ", to: "/masters" }],
      },
    },
  ],
});

export const EMBEDDED_SCREENS = [
  { id: "open-dashboard", label: "ダッシュボード", nodeId: "open-dashboard" },
  { id: "open-articles", label: "記事一覧", nodeId: "open-articles" },
  { id: "open-masters", label: "マスタ", nodeId: "open-masters" },
] as const;
