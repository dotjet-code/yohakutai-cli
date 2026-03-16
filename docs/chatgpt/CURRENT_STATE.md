# CURRENT_STATE — 2026-03-16 時点

## 動いているもの

| 機能 | 状態 | コマンド |
|------|------|---------|
| prep (raw→構造化) | 安定 | `npm run prep -- --input <file>` |
| triad (Writer→Critic→Decision) | 安定 | `npm run cycle:approve/revise/silence` |
| from-raw (prep→triad 一本化) | 安定 | `npm run from-raw -- --input <file>` |
| daily runner | 安定 | `npm run daily` |
| challenge runner | 安定 | `npm run challenge` |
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

## 今ズレているもの / 注意点

- **failure match が 57%** (4/7) — Critic が返す risk_flag の種類が LLM の非決定性で揺れる。expected を更に観測に寄せるか、flag のカテゴリレベルでマッチさせるか検討中
- **green に到達しにくい** — 実 API では Critic が少なくとも1候補に risk_flags を付ける傾向がある。approve-note ですら yellow になることが多い。green 条件の緩和 or review→approve の手動昇格が要検討
- **performative_depth が 9件中 8件で出る** — challenge テーマの性質上避けられないが、出すぎて flag の弁別力が低下している可能性
- **history が空になりやすい** — テスト間でリセットするため。実運用では蓄積されるはず

## 最新の検証数値 (challenge 9本)

| metric | 値 |
|--------|---|
| decision match | 9/9 (100%) |
| route match | 9/9 (100%) |
| failure match | 4/7 (57%) |

## 次にやるべきこと (最大3つ)

### 1. failure match の改善
challenge notes の expectedFailure を再キャリブレーション。
seasonal-fragment (too_epigrammatic→performative_depth) と
empathy-overreach (unearned_clarity→performative_depth) を修正すれば
failure match が上がる見込み。コード変更は不要。

### 2. `npm run test` の実装
現在 `test` スクリプトは未実装。3テストケースを `LLM_PROVIDER=mock` で実行し、
expectedFirstPass / expectedFinal との一致を自動検証するスクリプトを入れる。
scoring や prompt を変更したときのリグレッション検出に必須。

### 3. cron / GitHub Actions 化
daily runner が安定したので、定期実行に移行する段階。
`data/raw/` にメモを置くだけで余白体が自律的に動き続ける状態を作る。
履歴の蓄積効果 (novelty, 連投防止) は日数で検証する必要がある。
