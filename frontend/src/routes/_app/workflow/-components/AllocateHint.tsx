export function AllocateHint() {
  return (
    <div className="space-y-2">
      <p>在庫の引当結果に応じて、次のどちらかへ進みます。</p>
      <ul className="list-disc space-y-1 pl-5">
        <li>材料が足りていれば生産工程へ進む</li>
        <li>不足があれば材料不足の例外レーンで発注と入庫を行う</li>
      </ul>
      <div className="rounded-lg border border-info bg-info-container px-3 py-2 text-info-container-foreground">
        再引き当てのあとも不足が残る場合は、同じ例外レーンを繰り返します。
      </div>
    </div>
  );
}
