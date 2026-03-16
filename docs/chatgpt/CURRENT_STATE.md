# CURRENT_STATE — 2026-03-16 最終更新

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
- **ChatGPT 引き継ぎドキュメント**: docs/chatgpt/ に 6ファイル整備済み
- **RUNS_INDEX.md**: 代表 run 14件を9カテゴリで索引化済み
- **representative runs 5本**: 選定完了、実在確認済み（HANDOFF_CHECKLIST.md にパス記載）

## 直近で確認できたこと

- challenge 9本バッチが正常完了し summary が保存される
- expected キャリブレーション後に decision/route match が 100% に到達
- daily runner で history 蓄積 → novelty 判定が連鎖的に機能
- yellow routing が review queue と test publish の両方で正常動作
- representative runs 5本の実在を確認済み
- HANDOFF_CHECKLIST.md に実ファイルパス付きで記録済み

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

- compare-runs への機能追加や横展開（現状で十分）
- writer_prompt / critic_prompt の大幅改修（scoring/routing が安定しているため）
- 全面自動本番運用（green 条件が厳しすぎる段階）
- 不要な大改造（安定しているものは壊さない）

## 次にやるべきこと (最大3つ)

### 1. 新しい ChatGPT プロジェクトへの handoff
docs/chatgpt/ の 6ファイル + representative runs 5本 + history を、HANDOFF_CHECKLIST.md の手順に沿って渡す。引き継ぎ直前に本ファイルを最終更新すること。

### 2. `npm run test` の実装
3テストケースを `LLM_PROVIDER=mock` で実行し、expectedFirstPass / expectedFinal との一致を自動検証する。scoring や prompt を変更したときのリグレッション検出に必須。handoff 後の新プロジェクトで着手してもよい。

### 3. limited production / real publisher への移行
handoff と test 整備が済んだ後、cron / GitHub Actions で daily runner を定期実行し、real publisher（SNS API 接続）に進む。green 条件の緩和も検討する段階。
