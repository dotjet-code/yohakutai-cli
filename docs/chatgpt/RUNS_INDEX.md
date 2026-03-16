# RUNS_INDEX — 代表的な run ログの索引

どの run を見れば何が分かるかの早引き。
ファイルパスは `runs/` からの相対パス。

---

## Stable mode (mock LLM)

| カテゴリ | ファイル | 何が分かるか |
|---------|---------|------------|
| **approve 基準例** | `2026-03-15T20-05-47_approve.json` | mock で firstPass=approve → final=approve。isApprovable() の全条件を満たす候補がどういう構造か。risk_flags=0, voice_consistency≥0.75 のベースライン |
| **silence 基準例** | `2026-03-15T20-07-25_silence.json` | Writer が should_publish_today=false → 即 retain_private_silence。Critic の評価は生成されるが Decision に影響しない。沈黙判定のフロー確認用 |
| **revise→approve** | `2026-03-15T19-28-00_approve.json` | firstPass=revise → 改稿ループ1回 → final=approve。改稿前後で risk_flags がどう変わるか、revised candidate の構造が見える |

## Real API — approve (no revise)

| カテゴリ | ファイル | 何が分かるか |
|---------|---------|------------|
| **クリーン approve** | `2026-03-16T02-00-11_default.json` | 実 API で firstPass=approve → final=approve。テーマ「感情の不在が記憶として残ること」。Critic 3名中2名以上が approve + risk_flags=0 の実例 |
| **技術テーマ approve** | `2026-03-16T02-15-46_default.json` | テーマ「タグが合っていたこと」。technical-impression 系入力が approve を通る場合の Critic 評価パターン |

## Real API — revise loop

| カテゴリ | ファイル | 何が分かるか |
|---------|---------|------------|
| **revise→approve** | `2026-03-16T02-13-44_default.json` | firstPass=revise → 改稿 → approve。改稿で risk_flags が解消される正常フロー。before/after のスコア差と flag 変化が見える |
| **revise→revise (stuck)** | `2026-03-16T02-02-55_default.json` | 改稿しても risk_flags が残り revise のまま終了。テーマ「同じ運動を二つの動詞で見る」。Critic が改稿後にも too_epigrammatic / performative_depth を検出し続ける例 |

## Real API — silence

| カテゴリ | ファイル | 何が分かるか |
|---------|---------|------------|
| **Writer 自主沈黙** | `2026-03-16T02-09-23_default.json` | Writer が should_publish_today=false を選択。テーマ「反復の中の書くことと生きることのずれ」。prep の speakability が低く、Writer が沈黙を選ぶ判断プロセスが見える |
| **素材不足による沈黙** | `2026-03-16T02-11-20_default.json` | テーマ「歩行の途中で当然さに穴が開いた瞬間」。入力の抽象度が高く、具体の観測が足りない場合の silence 判定 |

## Yellow routing (review queue / test publish)

| カテゴリ | ファイル | 何が分かるか |
|---------|---------|------------|
| **review queue 入り** | `data/review/2026-03-16T01-41-56.json` | approve だが revise 経由 + risk_flags 履歴あり → yellow → review。router の境界判定がどう動くか。review に入った理由 (reasons) も記録されている |
| **test account publish** | `data/outbox/2026-03-15T20-52-50.json` | USE_TEST_ACCOUNT=true で yellow が outbox に入った例。tier=yellow, published=true の構造。history にも追記される |

## Daily summary

| カテゴリ | ファイル | 何が分かるか |
|---------|---------|------------|
| **daily summary** | `runs/daily/2026-03-15T20-52-50.json` | 1回の daily run の全記録。input, prep 結果, triad 結果, tier, history 変化を1ファイルで確認できる |

## Challenge summary

| カテゴリ | ファイル | 何が分かるか |
|---------|---------|------------|
| **6-note batch (初期)** | `runs/challenges/2026-03-15T21-13-42_summary.json` | 初期6本の challenge。decision match / route match / failure match の計測。expectedDecision の設定ミスが残っていた時期のスナップショット |
| **9-note batch (最新)** | `runs/challenges/2026-03-16T02-17-56_summary.json` | 新3本追加後の9本バッチ。decision match 9/9, route match 9/9。expected キャリブレーション後の baseline。themeCategory ごとの傾向が見える |

---

## ファイル構造の読み方

run JSON には以下が含まれる:

```
{
  timestamp, caseName,
  expectedFirstPassDecision, expectedFinalDecision,
  inputs: { worldState, assimilation, recentPublicPosts, privateNotebook },
  writerOutput: { theme, should_publish_today, reason, candidates[] },
  criticOutputs: [{ scores, risk_flags, recommendation }],
  firstPassDecision: { finalDecision, selectedIndex, reason },
  revise?: { originalCritic, revisedCandidate, revisedCritic },
  finalDecision: { finalDecision, selectedIndex, reason }
}
```

challenge summary には `results[]` 配列があり、各 note の meta (expectedDecision, expectedFailure, expectedRoute) と actual 結果の対比が入っている。
