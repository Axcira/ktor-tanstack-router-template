# マスタ入口 (`/masters`)

`/masters` へのアクセス時に、権限を持つ最初のマスタ画面へ振り分けるリダイレクト専用ルート。
画面は描画しない。

* **表示するデータ:**
  * 各マスタ（`tags` → `customers` → `products` の順）の `ManageMasters` 権限の有無（遷移前に `POST /api/v1/permissions/can-i` で順次確認）
* **遷移先:**
  * [タグマスタ](tags.md)
  * [顧客マスタ](customers.md)
  * [製品マスタ](products.md)
  * [ダッシュボード](../dashboard.md)（セッションなし、またはいずれのマスタ権限も持たない場合）
