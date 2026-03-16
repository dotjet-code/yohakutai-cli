# HANDOFF_CHECKLIST — 新しい ChatGPT プロジェクトへの引き継ぎ手順

## Step 1: 最初に渡す（プロジェクトの全体像）

この4ファイルを順番に渡す。これだけで「何を作っているか」が分かる。

1. **PROJECT_BRIEF.md** — 目的、現在地、優先順位、避けること
2. **PERSONA_SYSTEM.md** — 人格原則、risk_flags、スコア閾値、運用モード
3. **ARCHITECTURE_MAP.md** — ディレクトリ構成、処理フロー、壊しやすい場所
4. **CURRENT_STATE.md** — 今何が動いていて、次に何をやるか

## Step 2: 次に渡す（実装の詳細）

全体像を把握した後、必要に応じて渡す。

5. **README.md** — セットアップ手順、全コマンド一覧
6. **RUNS_INDEX.md** — 代表 run の索引（どの run を見れば何が分かるか）
7. **representative runs** — 下記から選んだ代表 JSON（5〜8件）
8. **data/history/public_posts.json** — 公開済み投稿の履歴（人格の連続性の証拠）

## Step 3: representative runs（選定済み 5本）

| 優先 | カテゴリ | ファイルパス | 選定理由 |
|------|---------|------------|---------|
| 1 | stable approve | `runs/2026-03-15T20-05-47_approve.json` | mock で approve 全条件を満たすベースライン |
| 2 | stable silence | `runs/2026-03-15T20-07-25_silence.json` | mock で Writer→即沈黙の最もシンプルな例 |
| 3 | revise→approve | `runs/2026-03-16T02-13-44_default.json` | 実 API で改稿→flags 解消→approve。前後差が見える |
| 4 | daily summary | `runs/daily/2026-03-15T20-52-50.json` | prep→triad→tier→history の全記録 |
| 5 | challenge summary | `runs/challenges/2026-03-16T02-17-56_summary.json` | 9本バッチ最新。decision/route 100% |

この5本で approve / silence / revise / daily / challenge の全パターンが把握できる。

## Step 4: 新プロジェクトの最初の指示文

以下をコピーして新しい ChatGPT に渡す。

```
これから「余白体」というプロジェクトを引き継ぎます。

まず添付した PROJECT_BRIEF.md を読んでください。
次に PERSONA_SYSTEM.md、ARCHITECTURE_MAP.md、CURRENT_STATE.md の順に読んでください。

読み終わったら、次を教えてください：
1. このプロジェクトが何をしているか（1〜2文）
2. 今の状態（安定しているもの、ズレているもの）
3. CURRENT_STATE.md に書かれている「次にやるべきこと」の中で、
   あなたならどれから着手するか

その後、README.md と RUNS_INDEX.md も渡します。
```

## 渡さなくてよいもの

| 対象 | 理由 |
|------|------|
| 全会話ログ | docs/chatgpt/ に要点が集約されている |
| node_modules/ | `npm install` で再生成される |
| data/generated/ | 実行時の一時生成物。再実行で作れる |
| data/outbox/, data/review/ の全件 | 代表例だけで十分 |
| runs/ の全件 | RUNS_INDEX の代表例だけで十分 |
| .env | API キーが含まれる。絶対に渡さない |

## 引き継ぎ時の注意

- **API キー・秘密情報は絶対に含めない**。.env はローカルで再設定する
- **runs は代表例だけでよい**。全件渡すと情報過多になり、新しい AI が混乱する
- **CURRENT_STATE.md は引き継ぎ直前に更新する**。古い状態を渡すと誤判断の原因になる
- **history は渡す**。人格の連続性を維持するために必要
- **persona/ は変更しない前提で渡す**。人格定義はプロジェクトの根幹
