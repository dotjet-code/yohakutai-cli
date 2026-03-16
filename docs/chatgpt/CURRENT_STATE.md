# CURRENT_STATE — 2026-03-16 更新

## 動いているもの

| 機能 | 状態 | コマンド |
|------|------|---------|
| prep (raw→構造化) | 安定 | `npm run prep -- --input <file>` |
| triad (Writer→Critic→Decision) | 安定 | `npm run cycle:approve/revise/silence` |
| from-raw (prep→triad 一本化) | 安定 | `npm run from-raw -- --input <file>` |
| daily runner | 安定 | `npm run daily` |
| challenge runner (9 notes) | 安定 | `npm run challenge` |
| compare-runs | 安定 | `npm run compare <run1> <run2> ...` |
| public history | 安定 | `npm run history` |
| outbox (publish mock) | 安定 | `npm run outbox` |
| review queue | 安定 | `npm run review` |
| limited production (green/yellow/red) | 安定 | env: `USE_TEST_ACCOUNT`, `AUTO_PUBLISH` |

## 安定しているもの

- **stable mode**: 3テストケース (approve/revise/silence) が mock で 100% 一致
- **challenge mode**: 9 notes で decision match 100%, route match 100%
- **scoring.ts**: approve 条件 (risk_flags=0, recommend=approve, 閾値クリア) が安定
- **routing**: green/yellow/red のティア判定が正しく動作
- **history 連鎖**: 公開投稿が recent_public_posts に反映され、novelty 判定に効いている
- **Critic バリデーション**: LLM の enum 揺れに対するフォールバックが機能
- **ChatGPT 引き継ぎドキュメント**: docs/chatgpt/ に 5ファイル整備済み
- **RUNS_INDEX.md**: 代表 run 14件を9カテゴリで索引化済み

## 直近で確認できたこと

- challenge 9本バッチが正常完了し summary が保存される
- expected キャリブレーション後に decision/route match が 100% に到達
- daily runner で history 蓄積 → novelty 判定が連鎖的に機能
- yellow routing が review queue と test publish の両方で正常動作
- RUNS_INDEX.md で代表 run の参照が可能になった

## 今ズレているもの / 注意点

- **failure match が 57%** (4/7) — Critic が返す risk_flag の種類が LLM の非決定性で揺れる。カテゴリレベルのマッチに切り替えれば改善見込み
- **green に到達しにくい** — 実 API では Critic が少なくとも1候補に risk_flags を付ける傾向。approve-note でも yellow になることが多い
- **performative_depth が 9件中 8件で出る** — challenge テーマの性質上だが、flag の弁別力が低下している可能性
- **`npm run test` が未実装** — scoring/prompt 変更時のリグレッション検出手段がない

## 最新の検証数値 (challenge 9本)

| metric | 値 |
|--------|---|
| decision match | 9/9 (100%) |
| route match | 9/9 (100%) |
| failure match | 4/7 (57%) |

## 今はやらないこと

- compare-runs への機能追加（現状で十分）
- 全面自動本番運用（green 条件が厳しすぎる段階）
- writer_prompt / critic_prompt の大幅改修（scoring/routing が安定しているため）

## 次にやるべきこと (最大3つ)

### 1. `npm run test` の実装
3テストケースを `LLM_PROVIDER=mock` で実行し、expectedFirstPass / expectedFinal との一致を自動検証するスクリプトを入れる。scoring や prompt を変更したときのリグレッション検出に必須。

### 2. cron / GitHub Actions 化
daily runner が安定したので定期実行に移行する段階。`data/raw/` にメモを置くだけで余白体が自律的に動き続ける状態を作る。履歴の蓄積効果は日数で検証する必要がある。

### 3. handoff bundle の整理
docs/chatgpt/ の 5ファイル + RUNS_INDEX の代表 run を1パッケージにまとめ、新しい ChatGPT プロジェクトに渡せる形にする。representative runs の最終選定を人間が行い、不要な中間 run を整理する。
