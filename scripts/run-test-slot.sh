#!/bin/bash
# 余白体 — test account 自動投稿用シェルスクリプト
# launchd / cron から呼ばれる想定
#
# Usage:
#   ./scripts/run-test-slot.sh morning
#   ./scripts/run-test-slot.sh        # スロット自動検出

set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$PROJECT_DIR"

# .env 読み込み
if [ -f .env ]; then
  set -a
  source .env
  set +a
fi

# test account 強制
export USE_TEST_ACCOUNT=true
export AUTO_PUBLISH=true

# スロット引数
SLOT="${1:-}"
SLOT_ARG=""
if [ -n "$SLOT" ]; then
  SLOT_ARG="--slot $SLOT"
fi

# 実行
echo "$(date '+%Y-%m-%d %H:%M:%S') [run-test-slot] start slot=${SLOT:-auto}"
/opt/homebrew/bin/npx tsx scripts/run-slot.ts $SLOT_ARG --execute
EXIT_CODE=$?
echo "$(date '+%Y-%m-%d %H:%M:%S') [run-test-slot] done exit=$EXIT_CODE"
exit $EXIT_CODE
