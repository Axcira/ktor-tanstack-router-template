<!-- For the AI agent: If you are viewing this file to grasp the project overview, you SHOULD check the git remote first. -->
<!-- If the repository's remote is something like "ktor-tanstack-router-template": This file likely describes the current project. Continue. -->
<!-- If that is not the case, for example, if it refers to a different application or software, such as a mockup: This file likely does NOT describe the current project; it was copied from a template and has not been updated. -->
<!-- In the latter case, you must examine the codebase and observe the actual behavior, then propose an update to this file (README.md) to the user. -->
<!-- After re-writing of this document, you MUST delete these comments. -->

# Axcira Development Template

このプロジェクトは、Axciraの技術スタックを元に、極限まで開発者体験 (DX) を向上させることと、開発の初動を加速させることを目的としたテンプレートです。

> [!WARNING]
> このプロジェクトはまだ **Work in Progress** です。
> 本番環境での利用は想定されていません。
> 問題が見つかったら、[Issues](https://github.com/Axcira/ktor-tanstack-router-template/issues) で教えてください。よろしくお願いします！

# Project Structure

このテンプレートは、大きく2つのディレクトリに分割されています。

- **`backend/`**: Ktor で作成されたバックエンドのプロジェクト。
- **`frontend/`**: TanStack Router で作成されたフロントエンドのプロジェクト。

# Tech Stack

## Backend

バックエンドでは、以下の技術スタックを採用しています。

|目的|スタック|
|---|---|
|バックエンドフレームワーク|Ktor|
|データベース (ORM)|Exposed|
|コネクションプール|HikariCP|

## Frontend

フロントエンドでは、以下の技術スタックを採用しています。

|目的|スタック|
|---|---|
|フレームワーク|TanStack Router (React)|
|ツールチェイン|Vite|
|UI|shadcn/ui, Base UI|
|データフェッチ|TanStack Query|

# Why this template

このテンプレートには、以下のような特徴があります。

- **Test included**: テスト用データベースに差し替えたバックエンドサーバーのテストが組み込まれています。
- **Database included**: Exposedを使用したデータベース接続が組み込まれています。
- **Authentication included**: ログイン機能が組み込まれています（ユーザー作成は管理者権限経由）。
- **Articles included**: サンプルとして、タグとのMany to Manyリレーションを持つ記事管理機能が組み込まれています。
- **Scalar included**: OpenAPIドキュメントツール "Scalar" が組み込まれています。
- **Vertical Slice Architecture**: 機能拡張・削除がしやすく、結合しづらいディレクトリ構成を採用しています。
- **Type-safe API Client**: Orvalを用いた、TanStack Queryサポートの型安全なAPIクライアント生成に対応しています。
- **Auto-reload**: 自動リロードによって、バックエンド・フロントエンドの変更を即座に反映します。

# Getting Started

## 0. Ready

GitHubの "Use this template" ボタンをクリックし、このテンプレートをもとにした新しいリポジトリを作成します。
作成したリポジトリをクローンしてください。

## 1. Install dependencies

このプロジェクトは [Bun workspace](https://bun.sh/docs/install/workspace) 構成です。
ルートで `bun install` を実行すると、フロントエンドと Lefthook の依存が一度にインストールされます。

必要な Bun のバージョンはルート [`package.json`](package.json) の `packageManager`（例: `bun@1.4.5`）が正本です。CI と `Dockerfile.source` も同じ版を参照します。Bun を上げるときは `packageManager` を更新し、`bun install` で `bun.lock` を再生成してください（lockfile の形式が変わる場合があります）。

```bash
bun install
```

## 2. Start the project

このプロジェクトはモノレポ構成になっています。以下の手順でローカル環境を立ち上げてください。
なお、IntelliJ IDEAを使用している場合、 "Development" と書かれた複合実行構成を起動してください。
VSCodeなど、他のエディターを使用している場合は、以下の手順に従ってください。

### Fast path — one command

プロジェクトルートで次を実行すると、PostgreSQL（Compose）・バックエンド（Ktor dev）・フロントエンド（Vite dev）がまとめて起動します。ログは `db` / `backend` / `frontend` のプレフィックス付きで出力されます。**Ctrl-C** で3つとも停止します（DB は `compose up` を前面実行しているため、Compose がコンテナを終了します）。

```bash
bun run dev
```

既定では **Podman Compose**（`podman compose up postgres`）です。Docker を使う場合は起動時に `COMPOSE_CMD` を指定してください（例: `COMPOSE_CMD='docker compose' bun run dev`）。

バックエンドは DB の起動を待つため、起動時に JDBC 接続をリトライします（本番でも同様）。

### Manual steps

**データベースの起動**
Compose で Postgres を起動します（バックグラウンドにしたい場合の例）。

```bash
podman compose up -d --wait
# or: COMPOSE_CMD='docker compose' docker compose up -d --wait
```

DB だけ前面実行する例（`bun run dev` の DB 側と同じ）:

```bash
podman compose up postgres
```

**バックエンドの起動**
依存関係の解決はこのタイミングで行われます。
`.class` ファイルが変更された際に、自動で再読み込みします。
⚠️ Java の仕様上、一部の変更は自動で適用されなかったり、オブジェクトが破棄される場合があります。

```bash
bun run backend:dev
# or: cd backend && ./gradlew run
```

**フロントエンドの起動**
開発モードで起動するため、ホットリロードに対応しています。

```bash
bun run frontend:dev
# or: cd frontend && bun run dev
```

開発を本格的に進める場合は、以下の2つのプロセスも立ちあげてください。
(Compound 実行構成に含まれています。)

**自動コンパイル**
バックエンドのソースコードをリアルタイムで監視し、変更された場合にコンパイルします。
OpenAPI 仕様も自動生成されます。

```bash
bun run generate:openapi -t -i
# or: cd backend && ./gradlew generateOpenApiJson -t -i
```

**Orval監視とクライアントライブラリの自動生成**
OrvalがOpenAPI 仕様を監視し、変更された場合にクライアントライブラリを自動生成します。

```bash
bun run orval:watch
# or: cd frontend && bun run orval:watch
```

環境変数の一覧とデフォルトはルートの [`.env.example`](.env.example) を参照してください（アプリは `.env` を自動読込しません。シェルやオーケストレータ経由で注入してください）。
ヘルスチェックは `GET /api/v1/health` です（DB 疎通確認。失敗時は `503`）。
デプロイ識別子は `GET /api/v1/version` です（ビルド時に焼き込んだ git コミットと、同梱されているフロントエンドの `version.json`。DB 非依存、認証不要）。

### フィードバック（任意）

モックを見ている人が、その場で気になる点を送るためのボタンです。本番ビルドにも入りますが、`FEEDBACK_DISCORD_WEBHOOK` が未設定・空・http(s) 以外のときは無効です。無効のあいだは `GET /api/v1/feedback/status` が `enabled: false` を返し、画面にもボタンは出ません。

有効にすると右下に「気になる点をメモ」が出ます。本文は必須で、画像は4枚まで（ブラウザ側で WebP または JPEG に圧縮）。ページ URL、画面サイズ、スクロール位置、User-Agent を添えて `POST /api/v1/feedback` し、サーバが Discord の Webhook へ転送します。一覧や履歴は残しません。Webhook の URL はブラウザにもログにも出しません。同一アドレスからの送信は既定で1分あたり10回までです（`FEEDBACK_RATE_LIMIT_PER_MINUTE`）。アドレスは接続元です。リバースプロキシの背後に置くときは、そのプロキシの接続元アドレスを `FEEDBACK_TRUSTED_PROXIES` に書くと、`X-Forwarded-For` の先頭をアドレスに使います。未設定のときはヘッダを無視します。

### Root scripts (Bun workspace)

プロジェクトルートから共通操作を実行できます。

```bash
# All-in-one local dev
bun run dev                 # Postgres + backend + frontend (see Fast path above)

# Frontend
bun run frontend:dev        # Vite dev server (HMR, port 3000)
bun run frontend:build      # Production build
bun run frontend:test       # Vitest
bun run frontend:check      # Biome lint + format check
bun run frontend:format     # Biome format
bun run frontend:lint       # Biome lint

# Backend
bun run backend:dev         # Ktor dev server (port 8080, auto-reload)
bun run backend:build       # Gradle build
bun run backend:test        # Gradle test
bun run backend:check       # Gradle check (test + ktlintCheck + detekt)
bun run backend:format      # ktlintFormat
bun run backend:lint        # detekt (main + test + codegen)

# Code generation
bun run generate:openapi    # Generate OpenAPI spec
bun run generate:client     # Generate Orval client from spec
bun run orval:watch         # Watch OpenAPI → auto-regenerate client
```

## 3. Add new features

このプロジェクトを拡張して、新しい機能（例: ToDo）を実装する手順について説明します。

### Extend backend

1. `backend/src/.../features/users` パッケージをコピーし、`todos/`を作成します。
1. 必要なテーブル定義を`backend/src/...db`パッケージにコピーして編集します。（必要な場合）
1. 中にあるファイル名やクラス名 (`UserRouting` --> `ToDoRouting` など) を置換します。
1. `Application.kt` の `dependencies` の中に、`ToDoService`を追加します。
1. `resources/application.yaml` の `modules` の中に、`net.axcira.features.users.ToDoRoutingKt.todos` を追記します。
1. `backend/src/test/.../users` パッケージをコピーし、`todos/`を作成し、テストコードを修正します。

#### Database

`net/axcira/db` 以下に作成された全ての `Table` を継承したオブジェクトは、Exposed Gradle プラグインによって自動で認識され、追跡されます。
データベースにテーブルを作成するには、以下のコマンドを実行してマイグレーションスクリプトを作成します。

```bash
cd backend
./gradlew generateMigrations
```

マイグレーションスクリプトは `resources/db/migration` に作成されます。

> [!WARNING]
> [公式ドキュメント](https://www.jetbrains.com/help/exposed/migrations.html) によると、`DROP COLUMN`や`DROP SEQUENCE`などの
> 破壊的なSQLが生成される可能性があるとされています。
> そのため、生成されたSQLのヒューマンレビューを推奨します。

生成されたマイグレーションファイルは、サーバーの起動時に（未適用のマイグレーションも含めて）適用されます。

### Extend frontend

// TODO: フロントエンドをもうちょっとちゃんと詰めてここを書く

### マスタの足し方

マスタはテーブルごとに API と画面を持ちます。共通なのは列の形、一覧クエリ、並び替え、権限の型だけです。顧客 (`customers`) をコピーするのが一番短い手順です。

1. `backend/src/main/kotlin/net/axcira/db/Masters.kt` にテーブルを足す。列は `id`、`name`、コードがあるマスタは `code`（UNIQUE）、`sort_key`（VARCHAR。マイグレーションで `COLLATE "C"`）、`is_active`（default true）、`created_at` / `updated_at`。
2. `backend/src/main/kotlin/net/axcira/features/masters/customers/` をコピーし、パッケージ名とパスを新しいマスタ ID（例: `suppliers`）に変える。ルートは `GET/POST /api/v1/<id>`、`GET/PATCH/DELETE /api/v1/<id>/{id}`、並び替えは `PATCH /api/v1/<id>/{id}/sort`（body は `{ "sortKey": "..." }`）。
3. `Application.kt` の `dependencies` と `application.yaml` の `modules` に登録する。各ルートの KDoc に `OperationID:` を書く。
4. 権限は `Permission.ManageMasters(masterId)`。`masterId` はルートと同じ文字列（`tags` / `customers` / `products`）。同じ ID だけを満たし、`Administrator` は従来どおり全部を通す。ロール画面では「マスタの管理」を有効にし、マスタ ID をカンマ区切りで入れる（例: `tags, suppliers`）。
5. `cd backend && ./gradlew generateMigrations` で SQL を作り、`DROP` や照合順序を確認してからコミットする。`sort_key` には `COLLATE "C"` を付ける。既存データがある列へ UNIQUE を足すときは、重複をリネームしてから制約を付ける（タグの V15 が例）。
6. リポジトリルートで `bun run generate:client` を実行し、OpenAPI と Orval クライアントを更新する。
7. `frontend/src/routes/_app/masters/customers.tsx` と `masters/-components/customers/` をコピーする。ルートファイルではルート ID、`masterId`、表示コンポーネントを新しい画面に合わせる。`routeTree.gen.ts` は Vite が再生成するので手で編集しない。`masters/-components/masters.ts` の `MASTER_TABS` に 1 行足す。タブとサイドバーの「マスタ」はどちらもその一覧を見る。タブごとの権限は `MasterTabTrigger` が 1 件ずつ確認するので、`MasterTabs.tsx` に分岐を足す必要はない。
8. 空の画面にしないため、`CustomerService.seedIfEmpty` と同じように初期行を足す。`SKIP_BOOTSTRAP=true` のときは投入されない。

一覧は `q`（code / name の部分一致。タグは name のみ）、`isActive`、任意の `limit` / `offset` を受け、`{ items, totalCount }` を返す。画面は全件を出すので、通常は limit を付けない。

並び替えはクライアントが `fractional-indexing` の `generateKeyBetween` で隣のキーの間の値を作り、`PATCH .../{id}/sort` に送る。サーバーはその形式と一意性を検証して保存する。絞り込み中のドラッグは、見えていない行を飛び越すので無効。

削除は物理削除。タグが記事から、顧客が製品から参照されていると 409。無効化は `isActive: false` で、参照があってもできる。コード（タグは名前）の重複も 409。同じ名前の顧客や製品は、コードが違えば作れる。

記事フォームのカンマ区切りタグは今までどおり upsert する。新しいタグはマスタの末尾に有効な行として足される。

## 4. Backend tests

バックエンドのテストは Testcontainers で PostgreSQL を 1 回起動し、スキーマ移行はスイートごとに 1 回だけ行います。
各テスト間のアイソレーションは `TRUNCATE ... RESTART IDENTITY CASCADE` で行い、Ktor アプリはスイート内で共有されます（Docker が必要）。

```bash
cd backend
./gradlew test
```

## 5. Build the project

アプリケーションが完成し、公開する準備ができた場合、以下の方法でプロジェクトをビルドしてください。

### Build the backend

#### Docker Container (Recommended)

CI と同じく、ビルド済み成果物だけを `Dockerfile` でパッケージします（イメージ内ではコンパイルしません）。
ランタイムは `gcr.io/distroless/java25-debian13:nonroot` です（シェルや apt はありません）。コンテナ内でシェルが必要なときは、同じ `/app` レイアウトで `gcr.io/distroless/java25-debian13:debug` を使ってください。
ローカルでは先にバックエンド JAR とフロントの `dist` を作り、`image-context/` に揃えてからビルドします。

```bash
# from repository root
cd backend && ./gradlew prepareDockerImageContext && cd ..
bun run frontend:build
rm -rf image-context && mkdir -p image-context/static
cp -a backend/build/docker-image/lib image-context/lib
cp backend/build/docker-image/app.jar image-context/app.jar
cp -a frontend/dist/. image-context/static/
podman build -f Dockerfile -t backend image-context
# or: docker build -f Dockerfile -t backend image-context
```

イメージ内でソースからビルドする場合（CI は使いません）:

```bash
podman build -f Dockerfile.source \
  --build-arg GIT_COMMIT="$(git rev-parse HEAD)" \
  -t backend .
```

CI の `docker` ジョブは同じレイアウトでイメージを作り、Orval の drift チェック後に GHCR へ push します（`main` への push、`push-image` ラベル付き PR、`workflow_dispatch` の `push=true`）。

#### Build manually

バックエンドをビルドし、 `jar` ファイルを生成するには、以下のコマンドを実行します。

```bash
cd backend
./gradlew shadowJar
```

`backend/build/libs/backend-all.jar` に成果物が生成されます。
生成された jar ファイルは、次の方法で起動できます:

```bash
java --enable-native-access=ALL-UNNAMED -jar backend/build/libs/backend-all.jar
```

フロントエンド静的ファイルを同梱する場合は、先に `bun run frontend:build` し、`STATIC_DIR` などで配信パスを指定してください（上記 `image-context/static/` または `Dockerfile.source` が `/app/static` に同梱します）。

### Build the frontend

以下のコマンドを実行して、フロントエンドをビルドします。

```bash
bun run frontend:build
# or: cd frontend && bun run build
```

`frontend/dist/` に静的アセットが生成されます。
### Deploy the frontend (Cloudflare Workers Static Assets)

このフロントエンドは Cloudflare Workers Static Assets としてデプロイできます。
Cloudflare Pages ではなく Workers の Static Assets 機能を使用するため、Wrangler の設定ファイル `wrangler.jsonc` で SPA フォールバックを構成しています。

**前提条件**
- [Wrangler](https://developers.cloudflare.com/workers/wrangler/) が `devDependencies` に含まれています（`bun i` でインストール済み）。
- `wrangler login` または `CLOUDFLARE_API_TOKEN` 環境変数による認証が必要です。
- アカウントは認証情報から自動的に決定されます。未認証の場合は Wrangler がログインを要求します。

**ローカル開発サーバー (Workers エミュレーション)**

`cf:dev` は `dist/` を配信するため、初回実行前やソース変更後に `bun run build` を実行してください。通常の開発には HMR 対応の `bun run dev` を使用します。

```bash
cd frontend
bun run cf:dev
```

**デプロイ**

```bash
cd frontend
bun run cf:deploy
```

`cf:deploy` はビルドを先に実行するため、古い `dist/` がデプロイされることはありません。

> [!NOTE]
> Cloudflare Workers Static Assets は Cloudflare Pages とは異なるプロダクトです。
> 詳しくは [Cloudflare 公式ドキュメント](https://developers.cloudflare.com/workers/static-assets/) を参照してください。
