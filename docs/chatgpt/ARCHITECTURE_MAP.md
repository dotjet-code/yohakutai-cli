# ARCHITECTURE_MAP — ディレクトリ構成と処理の流れ

## ディレクトリ構成

```
yohakutai-cli/
├── persona/                    # 人格定義 (YAML)
│   ├── persona_core.yaml       #   核心的な価値観・アイデンティティ
│   ├── constitution_layer.yaml #   原則・禁止事項・閾値
│   ├── social_voice.yaml       #   文体・トーン・禁止表現
│   ├── agency_envelope.yaml    #   自律範囲・エスカレーション
│   └── habit_layer.yaml        #   思考習慣・モチーフ・リズム
├── prompts/                    # LLM プロンプト
│   ├── writer_prompt.txt       #   候補生成用
│   ├── critic_prompt.txt       #   批評・スコアリング用
│   └── revise_prompt.txt       #   改稿用
├── src/                        # コアロジック
│   ├── runCycle.ts             #   メインパイプライン (Writer→Critic→Decision)
│   ├── scoring.ts              #   isApprovable() + decideFinalAction()
│   ├── writer.ts               #   Writer LLM 呼び出し
│   ├── critic.ts               #   Critic LLM 呼び出し
│   ├── reviser.ts              #   改稿 LLM 呼び出し
│   ├── llm.ts                  #   LLM abstraction (mock/anthropic/openai)
│   ├── types.ts                #   共通型定義
│   ├── loadInputs.ts           #   入力ファイル読み込み
│   ├── loadPersona.ts          #   persona YAML 読み込み
│   ├── saveRun.ts              #   run ログ保存 + history/outbox 追記
│   └── utils.ts                #   ユーティリティ
├── scripts/                    # CLI エントリポイント
│   ├── daily-runner.ts         #   日次実行 (prep→triad→save)
│   ├── challenge-runner.ts     #   バッチ検証 (9 notes)
│   ├── run-from-raw.ts         #   raw→prep→triad 一本化
│   ├── run-cycle.ts            #   テストケース実行
│   ├── generate-inputs.ts      #   prep (観測メモ→構造化 JSON)
│   ├── compare-runs.ts         #   run ログ比較ツール
│   ├── show-history.ts         #   公開履歴表示
│   ├── show-outbox.ts          #   outbox 表示
│   └── show-review.ts          #   review queue 表示
├── data/
│   ├── raw/                    #   入力：観測メモ (.md)
│   ├── cases/                  #   テストケース (approve/revise/silence)
│   ├── challenges/             #   challenge notes (9本, YAML frontmatter)
│   ├── generated/              #   prep 生成物 (timestamped dirs)
│   ├── history/
│   │   └── public_posts.json   #   公開済み投稿の履歴
│   ├── outbox/                 #   green/yellow の投稿ファイル
│   └── review/                 #   human review 待ちの投稿
├── runs/                       #   実行ログ (timestamped JSON)
│   ├── challenges/             #   challenge summary JSON
│   └── daily/                  #   daily summary JSON
└── docs/chatgpt/               #   ChatGPT 引き継ぎ用ドキュメント
```

## 処理の流れ

```
raw note (.md)
  ↓
[prep] generate-inputs.ts
  → world_state.json / assimilation.json / private_notebook.json
  ↓
[triad] runCycle.ts
  → Writer: 3候補生成 (should_publish_today 判定含む)
  → Critic: 各候補を6軸評価 + risk_flags
  → Decision: approve / revise / silence
     ├─ approve → ティア判定 (green/yellow/red)
     │    ├─ green → outbox + history
     │    └─ yellow → review (test account では outbox + history)
     ├─ revise → 改稿ループ → 再評価 → 最終判定
     └─ silence → skip
  ↓
[save] saveRun.ts
  → runs/*.json (全ケース)
  → data/outbox/*.json (approve のみ)
  → data/history/public_posts.json (green のみ、test では yellow も)
  → data/review/*.json (yellow、本番時)
```

## 重要なモジュール

| ファイル | 壊れると何が起きるか |
|---------|-------------------|
| `src/scoring.ts` | approve 基準が変わり、誤投稿 or 全沈黙になる |
| `src/llm.ts` | mock と実 API の切り替えが壊れる。mock のケース別分岐も含む |
| `src/runCycle.ts` | パイプライン全体が止まる |
| `src/saveRun.ts` | ティア判定 + history/outbox/review の振り分けロジック |
| `prompts/writer_prompt.txt` | 候補の質と should_publish 判断が変わる |
| `prompts/critic_prompt.txt` | スコアと risk_flags の検出精度が変わる |

## 壊しやすい場所

1. **`src/llm.ts` の mock 分岐** — ケース名で mock を切り替える。新ケース追加時に忘れやすい
2. **`src/scoring.ts` の isApprovable()** — 閾値を変えると stable mode が壊れる
3. **`src/saveRun.ts` のティア判定** — green/yellow/red の境界条件。routing ロジックが集中している
4. **Critic の JSON バリデーション** — LLM が enum 外の値を返すことがある。正規化フォールバックが必要
5. **`data/history/public_posts.json`** — 空配列 `[]` で初期化必須。壊れると全パイプラインが止まる
