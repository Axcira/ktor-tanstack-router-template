# マスタレイアウト (`/masters`)

各種マスタ管理画面に共通するパス付きレイアウト。
権限のあるマスタだけを切り替えるタブを表示し、配下に選択中のマスタ画面を表示する。

* **表示するデータ:**
  * 各マスタ（`tags`・`customers`・`products`）の `ManageMasters` 権限の有無（ページ表示時に `POST /api/v1/permissions/can-i` で確認）
* **遷移先:**
  * [タグマスタ](masters/tags.md)
  * [顧客マスタ](masters/customers.md)
  * [製品マスタ](masters/products.md)

## マスタタブの切り替え

タブを選択すると、対応するマスタ画面へ遷移する。

* **仕様と制約:**
  * `ManageMasters` 権限（対象マスタ ID 指定）を持つタブのみ表示する。権限がないタブは非表示。
* **副作用とエラー:**
  * API は呼ばず、選択したマスタ画面へ遷移する。
