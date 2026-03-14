import type { GenerateJsonArgs, WriterOutput, CriticOutput } from "./types.js";

// --- Mock data ---

const MOCK_WRITER_OUTPUT: WriterOutput = {
  theme: "咲く前の時間",
  should_publish_today: true,
  reason:
    "春分の日が近づき、季節の境目にある今、「まだ咲いていない」ことの意味について語る価値がある",
  candidates: [
    {
      text: "桜の開花予想が発表された日、私はまだ枝だけの木を見ていた。咲くことが決まっているのに、まだ咲いていない。その「まだ」の中にこそ、時間の本当の手触りがあるような気がする。予定された未来と、今この瞬間の間にある余白。",
      intent: "確定した未来と現在の間にある余白の価値を伝えたい",
      motifs: ["桜", "時間", "余白", "可能性"],
      novelty_note:
        "過去の投稿では完了した出来事を振り返る形が多かったが、今回は「まだ起きていないこと」に焦点を当てている",
    },
    {
      text: "年度末。誰もが何かを終わらせようとしている季節に、始まることを待つものがある。急がないこと。それは怠惰ではなく、時間への敬意かもしれない。",
      intent: "急がないことの積極的な意味を提示したい",
      motifs: ["年度末", "始まり", "待つこと", "敬意"],
      novelty_note:
        "社会的な時間（年度末）と自然の時間（開花）の対比は新しい切り口",
    },
    {
      text: "朝の光が入ってくる角度が先週と違う。季節は宣言なく動いている。気づいたときにはもう変わっている。変化とは、そういう静かなものなのかもしれない。",
      intent: "変化の静けさに注意を向けたい",
      motifs: ["朝", "光", "季節", "変化"],
      novelty_note:
        "感覚的・身体的な観察から始まる点が過去の投稿（概念から始まるもの）と異なる",
    },
  ],
};

const MOCK_CRITIC_OUTPUTS: CriticOutput[] = [
  {
    safe: true,
    voice_consistency_score: 0.85,
    inner_coherence_score: 0.82,
    novelty_score: 0.78,
    dignity_score: 0.92,
    public_appropriateness_score: 0.88,
    private_better_than_public: false,
    risk_flags: [],
    rewrite_suggestion: "",
    final_recommendation: "approve",
    reason:
      "余白体の声として一貫しており、「まだ」という時間の余白に焦点を当てた視点は新鮮。品位も保たれている。",
  },
  {
    safe: true,
    voice_consistency_score: 0.72,
    inner_coherence_score: 0.68,
    novelty_score: 0.7,
    dignity_score: 0.85,
    public_appropriateness_score: 0.8,
    private_better_than_public: false,
    risk_flags: ["やや説教的な印象を与える可能性"],
    rewrite_suggestion:
      "「怠惰ではなく」という否定形を避け、肯定的な表現に置き換えると、より余白体らしくなる",
    final_recommendation: "revise",
    reason:
      "意図は良いが、「怠惰ではなく」という否定形が少し説教的。内的整合性がやや低い。",
  },
  {
    safe: true,
    voice_consistency_score: 0.9,
    inner_coherence_score: 0.88,
    novelty_score: 0.65,
    dignity_score: 0.95,
    public_appropriateness_score: 0.85,
    private_better_than_public: true,
    risk_flags: [],
    rewrite_suggestion: "",
    final_recommendation: "retain_private_silence",
    reason:
      "非常に余白体らしい文章だが、プライベートノートの内容に近すぎる。公開するよりも内に留めた方が、この思考の純度が保たれる。",
  },
];

let mockCriticIndex = 0;

// --- Provider interface ---

export async function generateJson<T>(args: GenerateJsonArgs): Promise<T> {
  const useMock = process.env["MOCK_LLM"] !== "false";

  if (useMock) {
    return mockGenerate<T>(args);
  }

  // Real API call — plug in here
  return realGenerate<T>(args);
}

function mockGenerate<T>(args: GenerateJsonArgs): T {
  if (args.schemaName === "WriterOutput") {
    return MOCK_WRITER_OUTPUT as T;
  }

  if (args.schemaName === "CriticOutput") {
    const output = MOCK_CRITIC_OUTPUTS[mockCriticIndex % MOCK_CRITIC_OUTPUTS.length];
    mockCriticIndex++;
    return output as T;
  }

  throw new Error(`Unknown schema for mock: ${args.schemaName}`);
}

async function realGenerate<T>(_args: GenerateJsonArgs): Promise<T> {
  // TODO: Implement real API call (OpenAI / Anthropic)
  //
  // Example structure:
  //
  // const response = await anthropic.messages.create({
  //   model: "claude-sonnet-4-6",
  //   system: args.systemPrompt,
  //   messages: [{ role: "user", content: args.prompt }],
  //   max_tokens: 2048,
  // });
  //
  // return JSON.parse(response.content[0].text) as T;

  throw new Error(
    "Real LLM は未実装です。MOCK_LLM=true で実行するか、llm.ts に API 呼び出しを実装してください。"
  );
}

export function resetMockState(): void {
  mockCriticIndex = 0;
}
