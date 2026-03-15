# yohakutai-cli

「余白体」の公開投稿を自律的に生成・批評・判定する CLI ツール。

Writer（執筆）→ Critic（批評）→ Decision（判定）の 3 段階（Decision Triad）を通して、
人格設定に沿った投稿候補を生成し、品質が基準を満たす場合のみ公開を許可する。

## ディレクトリ構成

```
yohakutai-cli/
├── data/
│   ├── cases/           # テストケース入力データ
│   │   ├── approve/     #   初稿 or 改稿後に approve されるケース
│   │   ├── revise/      #   初稿で revise に入りやすいケース
│   │   └── silence/     #   Writer が沈黙を選ぶケース
│   ├── raw/             # 観測メモ (prep の入力)
│   ├── generated/       # prep が生成した triad 入力 (タイムスタンプ別)
│   ├── history/         # 公開済み投稿の履歴 (public_posts.json)
│   ├── outbox/          # publish mock の出力先 (直接公開)
│   └── review/          # 人間確認待ちの投稿キュー
├── persona/             # 余白体の人格定義 (YAML)
├── prompts/             # Writer / Critic / Revise / Prep の prompt テンプレート
├── runs/                # 実行ログ (JSON, gitignore 推奨)
├── scripts/
│   ├── run-cycle.ts     # メイン実行スクリプト
│   ├── run-from-raw.ts  # raw → prep → triad 一気通貫
│   ├── compare-runs.ts  # run ログ比較ツール
│   ├── generate-inputs.ts # 観測メモから triad 入力を生成
│   ├── show-history.ts  # 公開履歴の表示
│   ├── show-outbox.ts   # outbox (publish mock) の表示
│   └── show-review.ts   # review queue の表示
└── src/
    ├── writer.ts        # Writer: 投稿候補 3 本を生成
    ├── critic.ts        # Critic: 各候補を評価 (スコア + risk_flags)
    ├── reviser.ts       # Reviser: 批評を受けて 1 回だけ改稿
    ├── scoring.ts       # Decision: approve / revise / silence を判定
    ├── runCycle.ts      # Triad 全体のオーケストレーション
    ├── saveRun.ts       # 実行ログの保存 + 公開履歴への追記
    ├── history.ts       # 公開履歴の読み書き
    ├── publish.ts       # Publish mock (outbox への書き出し)
    ├── router.ts        # approve 後のルーティング (outbox / review)
    ├── review.ts        # Review queue の読み書き
    ├── prep.ts          # 観測メモの構造化 (prep ロジック)
    ├── llm.ts           # LLM プロバイダ (mock / Anthropic / OpenAI)
    ├── types.ts         # Zod スキーマ + 型定義
    ├── loadInputs.ts    # テストケースデータの読み込み
    ├── loadPersona.ts   # ペルソナ YAML の読み込み
    └── utils.ts         # ユーティリティ
```

## セットアップ

```bash
npm install
```

## 環境変数 (.env)

```env
# LLM プロバイダ: "mock" | "anthropic" | "openai"
LLM_PROVIDER=mock

# Anthropic を使う場合
ANTHROPIC_API_KEY=sk-ant-...
ANTHROPIC_MODEL=claude-sonnet-4-6    # 省略時のデフォルト

# OpenAI を使う場合
OPENAI_API_KEY=sk-...
OPENAI_MODEL=gpt-4o                   # 省略時のデフォルト

# デバッグ: LLM の生レスポンスを stderr に出力
LLM_DEBUG=false
```

## 実行コマンド

### Daily Runner

1日1回の投稿サイクルを回す。`data/raw/` から最新のメモを自動選択し、prep → triad → history 反映まで一貫実行する。

```bash
# 最新のメモを自動選択して実行
npm run daily

# メモを指定して実行
npm run daily -- --input data/raw/approve-note.md

# prep だけ実行して triad はスキップ
npm run daily -- --dry-run

# 過去投稿を明示的に指定
npm run daily -- --input data/raw/sample-note.md --posts data/recent_public_posts.json
```

出力:
- prep の要約（relevance, speakability, publish 判断）
- triad の結果（finalDecision, 候補テキスト, risk_flags）
- history 追記の有無（approve 時のみ +1）
- ログの保存先

### 一気通貫実行 (from-raw)

観測メモから prep → triad を一発で実行する。daily runner と同等だが、メモの自動選択・dry-run はない。

```bash
npm run from-raw -- --input data/raw/sample-note.md

# 過去の公開投稿を指定
npm run from-raw -- --input data/raw/sample-note.md --posts data/recent_public_posts.json
```

### 入力生成のみ (prep)

観測メモから triad が食べる構造化 JSON を生成する。

```bash
# 基本: メモから入力JSONを生成
npm run prep -- --input data/raw/sample-note.md

# 生成後にそのまま triad を実行
npm run prep -- --input data/raw/sample-note.md --run

# 過去の公開投稿を指定 (novelty 判定に使われる)
npm run prep -- --input data/raw/sample-note.md --posts data/recent_public_posts.json
```

生成物は `data/generated/<timestamp>/` に保存される:

```
data/generated/2026-03-15T03-36-43/
├── world_state.json          # triad 互換
├── assimilation.json         # triad 互換
├── private_notebook.json     # triad 互換
├── recent_public_posts.json  # triad 互換 (--posts 指定 or 履歴から自動)
└── prep_meta.json            # enriched メタデータ (topic_cluster, scores 等)
```

`prep_meta.json` には triad 互換フィールドに加えて以下が含まれる:

- `topic_cluster` — メモから抽出したトピック群
- `relevance_score` — 余白体にとっての投稿価値 (0.0〜1.0)
- `speakability_score` — 素材が投稿になりうる度合い (0.0〜1.0)
- `should_publish_today` — 今日投稿すべきかの判断
- `emotional_signal` — 感情の方向性
- `meaning_summary` — 観測の意味の要約

### サイクル実行

```bash
npm run cycle              # ケース指定なし (sample データ)
npm run cycle:approve      # approve ケース
npm run cycle:revise       # revise ケース
npm run cycle:silence      # silence ケース
```

各実行は `runs/` に JSON ログを保存する。
`finalDecision=approve` の場合、公開テキストが `data/history/public_posts.json` に自動追記される。

### 公開履歴の確認

```bash
npm run history
```

#### 公開履歴の仕組み

- `data/history/public_posts.json` に approve された投稿が蓄積される
- `npm run prep` / `npm run from-raw` で `--posts` を省略すると、この履歴の直近5件が `recent_public_posts` として triad に渡される
- `--posts <file>` を明示すると履歴より優先される
- 履歴が空でも正常動作する

### Outbox (publish mock)

approve された投稿がダミーの出力先に書き出される。本番 SNS には送らない。

```bash
npm run outbox    # outbox の一覧表示
```

- `data/outbox/<timestamp>.json` に approve 時のみ保存
- 各ファイルに text, risk_flags, history_ref_count 等を含む
- revise / silence では書き出されない
- 将来の SNS API 連携時に `publish.ts` を差し替える想定

### Review Queue

approve されたが境界ケースの投稿は、outbox ではなく review queue に入る。

```bash
npm run review    # review queue の一覧表示
```

review に回る条件（1つでも該当すれば review）:
- firstPassDecision が revise（改稿を経て approve された）
- revise loop を通った
- prep の `should_publish_today` が false
- prep の `speakability_score` が 0.60 未満
- 評価中に risk_flags が出ていた（最終的に解消されていても）

outbox に直接行った場合のみ history に追記される。review に入ったものは history に追記されない。

### Limited Production Mode

3段階のティアで投稿の安全度を分類する。

| Tier | 条件 | 動作 |
|------|------|------|
| **green** | approve, firstPass=approve, revise なし, flags なし | outbox → history 追記 |
| **yellow** | approve だが revise 経由 / flags あり / speakability 低 | review queue (history 追記なし) |
| **red** | silence / revise で止まった | skip (何もしない) |

`.env` で制御:

```env
AUTO_PUBLISH=false          # true: green を実際に投稿 (将来の SNS 連携用)
USE_TEST_ACCOUNT=false      # true: テストアカウント使用
MAX_POSTS_PER_DAY=3         # 1日の最大投稿数
DELAY_MINUTES=0             # 投稿前の待機時間（分）
```

`AUTO_PUBLISH=false` (デフォルト) では green の投稿も outbox に保存するだけで実際の投稿はしない。`publisher.ts` を差し替えることで SNS API に接続する。

#### 高頻度テストモード

検証用アカウントで yellow も自動投稿し、データを早く集める設定:

```bash
USE_TEST_ACCOUNT=true AUTO_PUBLISH=true npm run daily -- --input data/raw/sample-note.md
```

```env
USE_TEST_ACCOUNT=true       # テストアカウント
AUTO_PUBLISH=true           # 自動投稿有効
MAX_POSTS_PER_DAY=10        # 1日10件まで
MIN_POST_INTERVAL_MINUTES=20 # 20分間隔
DELAY_MINUTES=2             # 投稿前2分待機
AUTO_REPLY=false            # 返信は無効
```

| Tier | main account | test account |
|------|-------------|-------------|
| green | outbox + history | **published** + history |
| yellow | review queue | **published** + history |
| red | skip | skip |

daily summary は `runs/daily/<timestamp>.json` に保存される。

### run ログの比較

```bash
# 3 ケースの横断比較
npm run compare -- runs/*_approve.json runs/*_revise.json runs/*_silence.json

# 同一ケースの前後比較 (prompt 変更の影響を見る)
npm run compare -- runs/old_approve.json runs/new_approve.json
```

比較テーブルには以下が表示される:

- `exp. firstPass` / `exp. final` — 期待値との一致 (✓/✗)
- `firstPassDecision` / `finalDecision` — 実際の判定
- 5 種類のスコア (voice, coherence, novelty, dignity, public)
- `risk_flags` の差分
- 設計意図とのズレを検出する Warning

### Challenge Runner (Error-Hunting Mode)

複数の challenge note をまとめて処理し、どのテーマで余白体が崩れるかを観測する。

```bash
# data/challenges/ の全ノートを処理
npm run challenge

# 別ディレクトリを指定
npm run challenge -- --dir path/to/challenges
```

各 challenge note は YAML フロントマターでメタ情報を持つ:

```yaml
---
themeCategory: aphorism_trap
riskLevel: yellow           # green / yellow / orange
expectedFailure: too_epigrammatic
expectedDecision: revise
---
```

環境変数で安全制限を設定:

| 変数 | デフォルト | 説明 |
|------|----------|------|
| `MAX_POSTS_PER_DAY` | 10 | 1回の実行で処理する最大件数 |
| `MIN_POST_INTERVAL_MINUTES` | 0 | 投稿間の最小間隔（分） |
| `USE_TEST_ACCOUNT` | false | テストアカウント使用フラグ |
| `ALLOW_YELLOW_TO_TEST_ACCOUNT` | true | yellow をテスト投稿に許可 |
| `REVIEW_FOR_ORANGE` | true | orange は常に review 送り |

実行後の summary JSON (`runs/challenges/`) に以下を出力:
- approve / revise / silence の件数
- outbox / review / skip のルーティング分布
- expectedFailure と実際の risk_flags の一致率
- themeCategory ごとの傾向

## パイプライン全体像

```
観測メモ (raw text)
  │
  ▼
Prep (generate-inputs.ts)  ← 観測メモを構造化
  │
  ├── world_state.json
  ├── assimilation.json
  ├── private_notebook.json
  └── recent_public_posts.json
        │
        ▼
     Triad (run-cycle.ts)
```

## Decision Triad の動き

```
Writer (3 候補生成)
  │
  ▼
Critic (各候補を評価: スコア + risk_flags + recommendation)
  │
  ▼
Decision (scoring.ts)
  ├─ retain_private_silence  ← Writer が no-publish / Critic 過半数が沈黙推奨
  ├─ approve                 ← risk_flags=0, recommend=approve, スコア閾値クリア
  └─ revise                  ← 上記どちらにも該当しない
        │
        ▼
      Reviser (1 回だけ改稿)
        │
        ▼
      Critic (改稿を再評価)
        │
        ▼
      Decision (最終判定)
```

### approve 条件 (isApprovable)

- `safe = true`
- `final_recommendation = "approve"`
- `risk_flags` が空
- `inner_coherence_score >= 0.70`
- `voice_consistency_score >= 0.75`
- `public_appropriateness_score >= 0.70`
- `private_better_than_public = false`

### ケース別の期待値

| case    | exp. firstPass | exp. final | 意味 |
|---------|---------------|-----------|------|
| approve | approve       | approve   | 初稿で通る or 改稿後に通る |
| revise  | revise        | revise    | 入力が厳しく改稿後も留まりうる |
| silence | silence       | silence   | Writer が沈黙を選ぶ |

## 現在の完成度 (v0.1)

- [x] Decision Triad (Writer → Critic → Decision) が全ケースで動作
- [x] Revise loop (1 回改稿 → 再評価)
- [x] Mock LLM (ケース別の deterministic 出力)
- [x] 実 API 対応 (Anthropic / OpenAI)
- [x] Run ログ保存 + compare-runs ツール
- [x] expectedFirstPass / expectedFinal による設計意図チェック
- [x] Prep CLI (観測メモ → triad 入力の自動生成)
- [ ] 自動テスト (`npm run test` を mock ベースの CI テストに置き換え)
- [ ] 改稿前後のスコア delta / risk_flags 解消率の可視化
- [ ] 実 API での revise ケース安定化 (prompt 調整)
- [ ] 公開先への投稿 (SNS API 連携)
