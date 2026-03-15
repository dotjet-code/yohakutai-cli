# yohakutai-cli

「余白体」の公開投稿を自律的に生成・批評・判定する CLI ツール。

Writer（執筆）→ Critic（批評）→ Decision（判定）の 3 段階（Decision Triad）を通して、
人格設定に沿った投稿候補を生成し、品質が基準を満たす場合のみ公開を許可する。

## ディレクトリ構成

```
yohakutai-cli/
├── data/cases/          # テストケース入力データ
│   ├── approve/         #   初稿 or 改稿後に approve されるケース
│   ├── revise/          #   初稿で revise に入りやすいケース
│   └── silence/         #   Writer が沈黙を選ぶケース
├── persona/             # 余白体の人格定義 (YAML)
├── prompts/             # Writer / Critic / Revise の prompt テンプレート
├── runs/                # 実行ログ (JSON, gitignore 推奨)
├── scripts/
│   ├── run-cycle.ts     # メイン実行スクリプト
│   └── compare-runs.ts  # run ログ比較ツール
└── src/
    ├── writer.ts        # Writer: 投稿候補 3 本を生成
    ├── critic.ts        # Critic: 各候補を評価 (スコア + risk_flags)
    ├── reviser.ts       # Reviser: 批評を受けて 1 回だけ改稿
    ├── scoring.ts       # Decision: approve / revise / silence を判定
    ├── runCycle.ts      # Triad 全体のオーケストレーション
    ├── saveRun.ts       # 実行ログの保存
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

### サイクル実行

```bash
npm run cycle              # ケース指定なし (sample データ)
npm run cycle:approve      # approve ケース
npm run cycle:revise       # revise ケース
npm run cycle:silence      # silence ケース
```

各実行は `runs/` に JSON ログを保存する。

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
- [ ] 自動テスト (`npm run test` を mock ベースの CI テストに置き換え)
- [ ] 改稿前後のスコア delta / risk_flags 解消率の可視化
- [ ] 実 API での revise ケース安定化 (prompt 調整)
- [ ] 公開先への投稿 (SNS API 連携)
