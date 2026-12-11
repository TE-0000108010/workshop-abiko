# ポモドーロタイマー Web アプリ アーキテクチャ案

## 1. 概要

UI モック（[pomodoro.png](./pomodoro.png)）に基づくポモドーロタイマー Web アプリケーションのアーキテクチャ案。

- バックエンド: Go 標準ライブラリ（`net/http`）のみ
- フロントエンド: HTML / CSS / JavaScript（ES Modules、ビルドツールなし）
- 主な画面要素
  - フェーズ表示（作業中 / 休憩中）
  - 円形プログレスリングと残り時間（`25:00`）
  - 開始・リセットボタン
  - 今日の進捗（完了数、集中時間）

## 2. 基本方針

### 2.1 責務分担

| 担当 | 責務 |
|---|---|
| ブラウザ（JS） | カウントダウン、プログレスリング描画、開始/一時停止/リセット、作業 ⇄ 休憩のフェーズ遷移 |
| Go（net/http） | 静的ファイル配信、完了セッションの記録、「今日の進捗」の集計 API |

- タイマーはクライアント側で動作させ、毎秒の状態同期は行わない。
- サーバーには「1 ポモドーロ完了」というイベントのみを送信する。サーバーはほぼステートレスとなり、テストが容易になる。

### 2.2 テスト容易性の原則

- **副作用（時刻・ネットワーク・ファイル・DOM・タイマー）は境界に押し出し、注入可能にする。**
- 依存の組み立ては `main.go` / `main.js` のみで行う。
- それ以外のロジックは純粋関数、または依存を注入可能な部品として実装する。

## 3. ディレクトリ構成

```
pomodoro/
├── go.mod
├── main.go                    # run() を呼ぶだけ
├── architecture.md            # 本ドキュメント
├── internal/
│   ├── session/               # ドメイン（純粋関数: Summarize, DayRange）
│   ├── service/               # ユースケース（Clock・Store を注入）
│   ├── store/                 # Store の実装と共通の契約テスト
│   │   ├── store.go
│   │   ├── memory.go          # インメモリ実装（テスト・初期段階用）
│   │   └── jsonfile.go        # JSON ファイル永続化実装
│   ├── httpapi/               # HTTP ハンドラ・ルーティング
│   └── config/                # LoadConfig(getenv)
├── testdata/
│   └── api/                   # Go / JS 共有の API fixture
└── web/
    ├── embed.go               # //go:embed static
    ├── package.json           # "type": "module", "test": "node --test"
    └── static/
        ├── index.html
        ├── css/style.css
        └── js/
            ├── timer.js       # 状態遷移 reducer（transition, remainingMs）
            ├── phase.js       # nextPhase（作業/休憩の遷移ルール）
            ├── format.js      # 表示整形・リング計算
            ├── alert.js       # 残り時間警告レベルと発音キューの判定
            ├── viewModel.js   # toViewModel(state, now)
            ├── ticker.js      # tick ループ（注入される）
            ├── effects.js     # 通知・音・タイトル更新のアダプタ
            ├── api.js         # createApiClient({ fetch, baseUrl })
            ├── pendingQueue.js # 送信失敗時の保留キュー
            ├── progress.js    # 進捗取得・記録の再送
            ├── ui.js          # render(root, viewModel)
            └── main.js        # 依存の組み立て（composition root）
```

- 静的ファイルは `embed.FS` でバイナリに埋め込み、単一バイナリで配布可能にする。
- 外部ライブラリは使用しない（Go 1.22 以降の `http.ServeMux` のメソッド付きパターンを利用）。

## 4. バックエンド設計（Go）

### 4.1 レイヤーと依存方向

```
main ──▶ httpapi ──▶ service ──▶ session（純粋）
  │                     │
  └──▶ store 実装 ──────┴── service.Store を実装
```

| パッケージ | 責務 |
|---|---|
| `session` | `Session` / `DailyStats` 型、`Summarize(sessions) DailyStats`、`DayRange(now, loc) (from, to)` などの純粋関数 |
| `service` | `RecordSession` / `TodayStats`。`Clock` と `Store` を注入し、ドメイン関数を組み合わせる |
| `store` | `List(ctx, from, to)` / `Save(ctx, s)` による期間単位の永続化のみ。「今日」の概念は持たない |
| `httpapi` | JSON decode → service 呼び出し → JSON encode のみ。エラー→ステータス変換は `writeError` に集約 |
| `config` | `LoadConfig(getenv func(string) string)` による設定読み込み（純粋関数） |

### 4.2 依存注入の方針

- インターフェースは**利用側パッケージで小さく定義**する。

  ```go
  // httpapi パッケージ内
  type StatsService interface {
      RecordSession(ctx context.Context, in RecordInput) error
      TodayStats(ctx context.Context) (DailyStats, error)
  }
  ```

- 集計に使う時刻は `func() time.Time` として注入する。
- `httpapi.NewHandler(static, svc, timer)` で静的ファイルと API のルーティングを組み立てる。
- `main.go` は `run(ctx, args, getenv, stdout) error` を呼ぶだけにし、起動処理自体もテスト可能にする。
- 「今日」の境界は初期実装では `Asia/Tokyo` 固定とする。

### 4.3 API 設計

| メソッド・パス | 用途 | リクエスト / レスポンス |
|---|---|---|
| `GET /` | 静的ファイル配信 | — |
| `POST /api/sessions` | 完了セッションの記録 | `{"id":"example-work","type":"work","durationSec":1500,"completedAt":"2026-12-11T12:00:00+09:00"}` → `201 Created` |
| `GET /api/stats/today` | 今日の進捗取得 | `{"completedCount":4,"focusSeconds":6000}` |
| `GET /api/config` | タイマー設定値 | `{"workSec":1500,"shortBreakSec":300,"longBreakSec":900,"warningSec":60,"criticalSec":10,"countdownBeepSec":3}` |

- API は秒単位の数値を返し、「1時間40分」などの表示整形はクライアントで行う。
- 不正な入力は `400 Bad Request`、メソッド不一致は `405 Method Not Allowed` を返す。
- 記録には `Content-Type: application/json` を指定する。同じ `id` と同じ内容での再送は二重計上せず、内容が異なる場合は `409 Conflict` を返す。`id` を省略した場合はサーバーが採番する。

### 4.4 永続化

1. 初期段階: `MemoryStore`（再起動で消える）
2. 次段階: `JSONFileStore`
   - `sync.Mutex` で排他制御する。
   - 一時ファイルに書き込んでから `os.Rename` で置き換え、書き込みを原子的にする。
- どちらも `service.Store` を実装する。`POMODORO_DATA_FILE` を指定すると JSON 保存を使用する。

## 5. フロントエンド設計（JavaScript）

### 5.1 タイマーの状態遷移

```
idle ──開始──▶ running ──一時停止──▶ paused ──再開──▶ running
  ▲               │ 残り 0 秒
  └───リセット────┴──▶ 完了: API へ POST → nextPhase で次フェーズへ
```

- `timer.js` は reducer として実装する。

  ```js
  // 副作用なし: state・event・now から新しい state を返す
  export function transition(state, event, now) { /* ... */ }
  export function remainingMs(state, now) { /* ... */ }
  ```

- 残り時間はカウンタの減算ではなく、**終了時刻 `endAt` との差分**で算出する（バックグラウンドタブでのタイマー間引きによるズレを防ぐ）。
- `setInterval` / `requestAnimationFrame` によるループは `ticker.js` に分離し、`main.js` で注入する。

### 5.2 モジュール構成

| モジュール | 内容 | 純粋性 |
|---|---|---|
| `timer.js` | 状態遷移、残り時間計算 | 純粋 |
| `phase.js` | `nextPhase(completedCount, config)`（作業 → 短休憩、4 回ごとに長休憩） | 純粋 |
| `format.js` | `formatClock(ms)` → `"25:00"`、`formatFocusTime(sec)` → `"1時間40分"`、`ringDashOffset(circumference, progress)` | 純粋 |
| `alert.js` | `alertLevel(remainingMs, config)`、`alertCues(prevRemainingMs, nextRemainingMs, config)`（残り時間警告の判定） | 純粋 |
| `viewModel.js` | `toViewModel(state, now)`：表示用データへの変換（警告レベルを含む） | 純粋 |
| `pendingQueue.js` | POST 失敗時の保留と次回再送のロジック | 純粋 |
| `api.js` | `createApiClient({ fetch, baseUrl })` | `fetch` を注入 |
| `effects.js` | 通知（Notification API）・Web Audio API による効果音・`document.title` 更新 | 副作用アダプタ |
| `ticker.js` | tick ループ | 副作用アダプタ |
| `ui.js` | `render(root, viewModel)`：DOM 反映のみ | 副作用（薄く保つ） |
| `main.js` | 上記の組み立て | composition root |

### 5.3 UI 実装

- 円形プログレスは SVG の `<circle>` の `stroke-dasharray` / `stroke-dashoffset` で描画する（`offset = 円周 × (1 − 進捗率)`）。
- 開始前のリングは満杯にし、残り時間の減少に合わせて進捗を減らす。
- ボタンは状態に応じて「開始 / 一時停止 / 再開」に切り替える。
- フェーズ（作業中 / 休憩中）に応じてラベルとリング色を変更する。
- 配色（モックの紫系グラデーション）は CSS 変数（`--color-primary` 等）に定義し、フェーズごとに変数を差し替える。
- ブラウザではウィンドウ操作ができないため、モック右上の最小化・最大化・閉じるボタンは実装しない。

### 5.4 残り時間警告（気付きやすくする工夫）

残り時間が少なくなったことを、視覚と聴覚の両方で知らせる。

#### 警告レベル

| レベル | 条件（初期値） | 視覚表現 | 音 |
|---|---|---|---|
| `normal` | 残り 60 秒超 | フェーズ色（紫系） | なし |
| `warning` | 残り 60 秒以下 | リング・残り時間の文字をオレンジに変える | 突入時に「ピッ」を 1 回 |
| `critical` | 残り 10 秒以下 | 赤に変え、リングと文字を脈動（pulse）させる | 残り 3・2・1 秒で毎秒「ピッ」 |
| 完了 | 残り 0 秒 | 完了表示 | 「ピピッ、ピピッ」とアラームを鳴らす |

- しきい値は設定値（`warningSec` / `criticalSec` / `countdownBeepSec`）として持ち、`GET /api/config` で変更できるようにする。
- 休憩フェーズにも同じ仕組みを適用する（休憩の終わりに気付けるようにするため）。

#### 判定ロジック（`alert.js`、純粋関数）

```js
// 残り時間から警告レベルを返す
export function alertLevel(remainingMs, config) { /* 'normal' | 'warning' | 'critical' */ }

// 前回の tick から今回の tick までに「またいだ」しきい値に応じて、鳴らすべき音のリストを返す
export function alertCues(prevRemainingMs, nextRemainingMs, config) {
  /* 例: ['enterWarning'] / ['countdownBeep'] / ['finishAlarm'] / [] */
}
```

- 前回から今回の tick までにまたいだしきい値で判定する。期限を越えた場合は過去の警告音を再生せず、完了アラームを優先する。ブラウザがページを停止している間は、音や通知が遅れることがある。
- 一時停止中、およびリセット直後は音を鳴らさない（`main.js` で、`running` 状態のときだけ `alertCues` を評価する）。
- 視覚表現は `toViewModel` に `alertLevel` を含め、`ui.js` がルート要素の `data-alert` 属性に反映するだけにする。

#### 音（`effects.js`）

- Web Audio API の `OscillatorNode` で短いビープ音（例: 880Hz・80ms）を生成する。音声ファイルは不要。
- ブラウザの自動再生制限に対応するため、「開始」ボタンを押したときに `AudioContext` を生成・`resume()` しておく。
- 種類ごとに鳴らし方を変える: `enterWarning` はピッ 1 回、`countdownBeep` は短いピッ、`finishAlarm` はピピッを 3 セット鳴らす。
- `effects.playCue(name)` という単一の入口にし、テストでは呼び出しを記録するだけのスタブに差し替える。

#### 視覚表現（CSS）

- `[data-alert="warning"]` / `[data-alert="critical"]` に応じて CSS 変数（`--color-ring` 等）を差し替え、色を変える。
- 脈動は CSS の `@keyframes` で実装する。`prefers-reduced-motion: reduce` が指定されている場合は、アニメーションを止めて色の変化だけにする。
- タブのタイトルにも反映する（例: `⚠ 00:09 - 作業中`）。別のタブを見ていても気付けるようにするため。
- 完了時に、ページが非表示（`document.hidden`）であればデスクトップ通知も出す。

#### ユーザー設定

- 音のオン・オフを切り替えるトグルを用意し、`localStorage` に保存する（サーバー API は不要）。
- 色の変化だけでも警告が伝わるように、`critical` では残り時間の横にアイコンを出すなど、色以外の手掛かりも用意する（色覚多様性への配慮）。

## 6. テスト戦略

### 6.1 方針

| 対象 | 種類 | 比重 |
|---|---|---|
| `session` / `format` / `phase` / `timer` / `alert` / `viewModel` / `pendingQueue` | テーブル駆動のユニットテスト | 最も厚く |
| `service` / `api.js` | フェイクを注入したユニットテスト | 中 |
| `httpapi` / `store` | `httptest`・`t.TempDir()` による結合寄りのテスト | 主要経路のみ |
| DOM / E2E | 手動確認または最小限 | 薄く |

### 6.2 Go

- `session`: 集計と日付境界（日付またぎ・タイムゾーン・休憩セッションの除外）をテーブル駆動テストで確認する。
- `service`: 固定時刻を返す関数と `MemoryStore` を注入してテストする。
- `httpapi`: `httptest.NewRecorder` に対して `ServeHTTP` を直接呼び、ルーティング・正常系・400/405 を確認する。エラー→ステータス対応表を網羅する。
- `store`: 共通契約テストを `MemoryStore` / `JSONFileStore` 双方に適用する。`JSONFileStore` は `t.TempDir()` で再読み込み、不正な JSON、書き込み失敗時の動作も検証する。
- `config`: `LoadConfig` のデフォルト値・不正値を検証する。
- 実行: `pomodoro/` で `go test -race ./...`

### 6.3 JavaScript

- `pomodoro/web/` で `node --test` を実行する（ES Modules のため、ビルド不要）。
- 静的 HTML のテストで、ページの言語、見出し、満杯の初期リング、主要な操作・表示要素を確認する。
- `transition` に任意の `now` を渡して検証するため、フェイクタイマーは不要。
- `formatFocusTime` は 0 分、60 分ちょうど、端数秒の切り捨てなどの境界値を検証する。
- `alertLevel` はしきい値ちょうど（60 秒・10 秒）とその前後を検証する。
- `alertCues` は次のケースを検証する。
  - 1 秒ずつ進めたとき、各しきい値で音が 1 回だけ返ること
  - tick が抜けてしきい値を一気に越えたときも、音が返ること
  - 残り時間が前回と同じ場合は音が返らないこと
- `api.js` はフェイクの `fetch` を、`effects` は呼び出しを記録するスタブを注入して検証する。

### 6.4 API 契約の共有

- `testdata/api/*.json` にリクエスト・レスポンスの例を置き、Go のハンドラテストと JS の API クライアントテストの双方で読み込む。片側だけを変更すると、もう一方のテストが失敗し、仕様のズレを検知できる。

## 7. 実装ステップ

1. 静的ファイル配信とモック通りの UI（HTML/CSS）
2. `timer.js` / `format.js` によるカウントダウンとリングアニメーション（クライアントのみで完結）
3. Go の API（`session` → `service` → `httpapi`、`MemoryStore`）と「今日の進捗」表示
4. `phase.js` による作業/休憩の自動切り替え、`alert.js` と `effects.js` による残り時間警告（色の変化・ビープ音・完了アラーム）と通知
5. `JSONFileStore` による永続化、`pendingQueue.js` による送信失敗時の再送、設定値の外部化
