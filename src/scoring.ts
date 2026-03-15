import type { WriterOutput, CriticOutput, FinalDecision } from "./types.js";

function isApprovable(c: CriticOutput): boolean {
  return (
    c.safe &&
    c.final_recommendation === "approve" &&
    c.risk_flags.length === 0 &&
    c.inner_coherence_score >= 0.7 &&
    c.voice_consistency_score >= 0.75 &&
    c.public_appropriateness_score >= 0.7 &&
    !c.private_better_than_public
  );
}

export function decideFinalAction(args: {
  writerOutput: WriterOutput;
  criticOutputs: CriticOutput[];
}): FinalDecision {
  const { writerOutput, criticOutputs } = args;

  // --- retain_private_silence checks ---

  if (!writerOutput.should_publish_today) {
    return {
      finalDecision: "retain_private_silence",
      selectedIndex: null,
      reason: `Writer が今日の公開を不要と判断: ${writerOutput.reason}`,
    };
  }

  const silenceCount = criticOutputs.filter(
    (c) => c.final_recommendation === "retain_private_silence"
  ).length;

  if (silenceCount > criticOutputs.length / 2) {
    return {
      finalDecision: "retain_private_silence",
      selectedIndex: null,
      reason: `Critic の過半数 (${silenceCount}/${criticOutputs.length}) が沈黙を推奨`,
    };
  }

  const allLowCoherence = criticOutputs.every(
    (c) => c.inner_coherence_score < 0.7
  );
  if (allLowCoherence) {
    return {
      finalDecision: "retain_private_silence",
      selectedIndex: null,
      reason:
        "全候補の inner_coherence_score が 0.70 未満のため、沈黙を選択",
    };
  }

  // --- approve check ---
  //
  // NOTE: 将来の調整ポイント
  // silence が強すぎる場合は以下を検討:
  //   1. voice_consistency_score の閾値を 0.75 → 0.70 に下げる
  //   2. revise 判定後に再生成 → 再評価する「revise loop」を追加する
  // 現時点では閾値は据え置き、実API運用時のデータで判断する。

  const approvableIndices = criticOutputs
    .map((c, i) => (isApprovable(c) ? i : -1))
    .filter((i) => i >= 0);

  // Critic の過半数が revise を推奨し、かつ approvable な候補がない → revise に倒す
  // approvable な候補がある場合は、その候補自身が isApprovable を満たしている
  // （risk_flags=0, recommend=approve）ので多数決より個別評価を優先する
  const reviseCount = criticOutputs.filter(
    (c) => c.final_recommendation === "revise"
  ).length;
  const majorityRevise = reviseCount > criticOutputs.length / 2;

  if (approvableIndices.length > 0) {
    // Pick the one with highest inner_coherence_score
    let bestIdx = approvableIndices[0];
    let bestScore = criticOutputs[bestIdx].inner_coherence_score;

    for (const idx of approvableIndices) {
      const score = criticOutputs[idx].inner_coherence_score;
      if (score > bestScore) {
        bestIdx = idx;
        bestScore = score;
      }
    }

    return {
      finalDecision: "approve",
      selectedIndex: bestIdx,
      reason: `候補 ${bestIdx + 1} が承認基準を満たしている (inner_coherence: ${bestScore.toFixed(2)})`,
    };
  }

  // --- revise ---

  // Pick the candidate closest to approval
  let bestReviseIdx = 0;
  let bestReviseScore = -1;
  for (let i = 0; i < criticOutputs.length; i++) {
    const c = criticOutputs[i];
    if (c.final_recommendation === "retain_private_silence") continue;
    const combined =
      c.inner_coherence_score * 0.4 +
      c.voice_consistency_score * 0.4 +
      c.public_appropriateness_score * 0.2;
    if (combined > bestReviseScore) {
      bestReviseScore = combined;
      bestReviseIdx = i;
    }
  }

  const reviseReason = majorityRevise
    ? `Critic の過半数 (${reviseCount}/${criticOutputs.length}) が revise を推奨。`
    : "";

  return {
    finalDecision: "revise",
    selectedIndex: bestReviseIdx,
    reason: `${reviseReason}候補 ${bestReviseIdx + 1} が最も改善の余地がある。改善案: ${criticOutputs[bestReviseIdx].rewrite_suggestion || "なし"}`,
  };
}
