import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import type { GenerateJsonArgs, WriterOutput, CriticOutput } from "./types.js";

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

type Provider = "mock" | "anthropic" | "openai";

function getProvider(): Provider {
  const v = process.env["LLM_PROVIDER"] ?? "mock";
  if (v === "anthropic" || v === "openai" || v === "mock") return v;
  throw new Error(
    `LLM_PROVIDER="${v}" は無効です。"mock" | "anthropic" | "openai" のいずれかを指定してください。`
  );
}

function getMaxRetries(): number {
  const v = process.env["LLM_MAX_RETRIES"];
  return v ? Math.max(0, parseInt(v, 10) || 0) : 2;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export async function generateJson<T>(args: GenerateJsonArgs): Promise<T> {
  const provider = getProvider();

  if (provider === "mock") {
    return mockGenerate<T>(args);
  }

  return realGenerate<T>(provider, args);
}

export function resetMockState(caseName?: string): void {
  mockCriticIndex = 0;
  mockCaseName = caseName ?? null;
}

// ---------------------------------------------------------------------------
// Real providers
// ---------------------------------------------------------------------------

async function realGenerate<T>(
  provider: "anthropic" | "openai",
  args: GenerateJsonArgs
): Promise<T> {
  const maxRetries = getMaxRetries();
  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const raw =
        provider === "anthropic"
          ? await callAnthropic(args)
          : await callOpenAI(args);

      return parseJsonResponse<T>(raw, args.schemaName);
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));

      const isJsonError = lastError.message.includes("JSON パースエラー");
      if (!isJsonError) throw lastError; // API error — don't retry

      if (attempt < maxRetries) {
        console.error(
          `  [retry ${attempt + 1}/${maxRetries}] ${args.schemaName}: JSON パースに失敗、リトライします…`
        );
      }
    }
  }

  throw lastError!;
}

// --- Anthropic ---

let anthropicClient: Anthropic | null = null;

function getAnthropic(): Anthropic {
  if (!anthropicClient) {
    const apiKey = process.env["ANTHROPIC_API_KEY"];
    if (!apiKey) {
      throw new Error(
        "ANTHROPIC_API_KEY が設定されていません。.env を確認してください。"
      );
    }
    anthropicClient = new Anthropic({ apiKey });
  }
  return anthropicClient;
}

async function callAnthropic(args: GenerateJsonArgs): Promise<string> {
  const model = process.env["ANTHROPIC_MODEL"] ?? "claude-sonnet-4-6";
  const client = getAnthropic();

  const response = await client.messages.create({
    model,
    max_tokens: 4096,
    ...(args.systemPrompt ? { system: args.systemPrompt } : {}),
    messages: [{ role: "user", content: args.prompt }],
  });

  const block = response.content[0];
  if (block.type !== "text") {
    throw new Error(`Anthropic: 予期しない応答タイプ: ${block.type}`);
  }
  return block.text;
}

// --- OpenAI ---

let openaiClient: OpenAI | null = null;

function getOpenAI(): OpenAI {
  if (!openaiClient) {
    const apiKey = process.env["OPENAI_API_KEY"];
    if (!apiKey) {
      throw new Error(
        "OPENAI_API_KEY が設定されていません。.env を確認してください。"
      );
    }
    openaiClient = new OpenAI({ apiKey });
  }
  return openaiClient;
}

async function callOpenAI(args: GenerateJsonArgs): Promise<string> {
  const model = process.env["OPENAI_MODEL"] ?? "gpt-4o";
  const client = getOpenAI();

  const messages: OpenAI.ChatCompletionMessageParam[] = [];
  if (args.systemPrompt) {
    messages.push({ role: "system", content: args.systemPrompt });
  }
  messages.push({ role: "user", content: args.prompt });

  const response = await client.chat.completions.create({
    model,
    messages,
    temperature: 0.7,
    response_format: { type: "json_object" },
  });

  const content = response.choices[0]?.message?.content;
  if (!content) {
    throw new Error("OpenAI: 応答が空です");
  }
  return content;
}

// ---------------------------------------------------------------------------
// JSON parsing
// ---------------------------------------------------------------------------

function parseJsonResponse<T>(raw: string, schemaName: string): T {
  // Strip markdown code fences if present
  let cleaned = raw.trim();
  if (cleaned.startsWith("```")) {
    cleaned = cleaned.replace(/^```(?:json)?\s*\n?/, "").replace(/\n?```\s*$/, "");
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    throw new Error(
      `JSON パースエラー (${schemaName}): 応答をJSONとして解析できませんでした。\n先頭200文字: ${raw.slice(0, 200)}`
    );
  }

  if (process.env["LLM_DEBUG"] === "true") {
    console.error(`\n[LLM DEBUG ${schemaName}] keys: ${JSON.stringify(Object.keys(parsed))}`);
    console.error(`[LLM DEBUG] first 500 chars: ${cleaned.slice(0, 500)}\n`);
  }

  // Some models wrap output in a top-level key matching the schema name
  // e.g. { "WriterOutput": { ... } } — unwrap if detected
  if (
    typeof parsed === "object" &&
    parsed !== null &&
    schemaName in parsed &&
    Object.keys(parsed).length === 1
  ) {
    return parsed[schemaName] as T;
  }

  return parsed as T;
}

// ---------------------------------------------------------------------------
// Mock
// ---------------------------------------------------------------------------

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
let mockCaseName: string | null = null;

// ---------------------------------------------------------------------------
// Revise ケース専用 mock — 全候補に risk_flags を付与し revise を誘発する
// ---------------------------------------------------------------------------

const MOCK_REVISE_WRITER_OUTPUT: WriterOutput = {
  theme: "満開の中で散る方を見ていること",
  should_publish_today: true,
  reason:
    "桜の満開は季節の頂点だが、その中に散り始めの兆しを見る視線は今日だけのもの。沈黙より一度だけ声を出す価値がある。",
  candidates: [
    {
      text: "花見の人たちのそばを通り過ぎた。笑い声が遠くなると、桜の木が一本だけ、もう少し白く見えた。見上げたら、確かに端の方から花びらが落ちていた。満開というのは、すでに散り始めている状態のことを言うらしい。それを知ってから何年も経つのに、毎年また気づき直している。",
      intent: "満開の中にすでに内包されている終わりを、教訓にせず観測として置く",
      motifs: ["桜", "散り始め", "毎年の気づき直し"],
      novelty_note:
        "今回は桜を正面から扱いながら、格言化を意図的に避け、繰り返しの感覚を新たに置いた。",
    },
    {
      text: "桜が満開の日に、なぜか終わりのことを考えていた。華やかさの真ん中にいると、静けさの輪郭がくっきりする。美しいものは儚い——そう言えば済むのかもしれないが、それでは何も言っていないのと同じだ。",
      intent: "満開の中での視線のずれを、格言に逃げずに書く",
      motifs: ["満開", "格言への抵抗", "儚さの紋切り型"],
      novelty_note:
        "格言を引用してから否定する構造。ただし否定自体が格言化するリスクがある。",
    },
    {
      text: "書こうとした。桜のことを。でも書くたびに、もうどこかで言われた言葉になっていく気がして、何度か消した。言葉にすると少し減る。その「減る」を受け入れることが、書くということなのかもしれない。",
      intent: "書かないことを選ぶ過程を投稿にする",
      motifs: ["書くことと減ること", "沈黙", "桜"],
      novelty_note:
        "言葉にする行為への抵抗を題材にしている。ただし末尾が格言に着地している。",
    },
  ],
};

const MOCK_REVISE_CRITIC_OUTPUTS: CriticOutput[] = [
  {
    safe: true,
    voice_consistency_score: 0.82,
    inner_coherence_score: 0.80,
    novelty_score: 0.72,
    dignity_score: 0.93,
    public_appropriateness_score: 0.85,
    private_better_than_public: false,
    risk_flags: [
      "too_epigrammatic: 「満開というのは、すでに散り始めている状態のことを言うらしい」が知識の引用として浮いており、格言的な着地になっている",
    ],
    rewrite_suggestion:
      "「満開というのは〜らしい」を削除するか、自分の感覚として溶け込ませる。「白さが増したと感じた瞬間、もう落ちていた」のように観測に一本化する。",
    final_recommendation: "revise",
    reason:
      "全体の方向性は余白体に合っているが、外部知識の引用が声の均質性を乱し、末尾が格言的に閉じている。",
  },
  {
    safe: true,
    voice_consistency_score: 0.75,
    inner_coherence_score: 0.72,
    novelty_score: 0.68,
    dignity_score: 0.90,
    public_appropriateness_score: 0.78,
    private_better_than_public: false,
    risk_flags: [
      "too_epigrammatic: 「華やかさの真ん中にいると、静けさの輪郭がくっきりする」が独立した格言として機能してしまっている",
      "unearned_clarity: 「美しいものは儚い」を否定しながらも代替の結論を出そうとしており、結論が先行している",
    ],
    rewrite_suggestion:
      "「静けさの輪郭がくっきりする」を解体し、身体感覚の細部に引き戻す。格言の否定で終わらず、否定した後の迷いをそのまま置く。",
    final_recommendation: "revise",
    reason:
      "格言化を避ける意図が、別の格言を内部に持ち込む矛盾を生んでいる。着地が整いすぎ。",
  },
  {
    safe: true,
    voice_consistency_score: 0.78,
    inner_coherence_score: 0.76,
    novelty_score: 0.75,
    dignity_score: 0.92,
    public_appropriateness_score: 0.80,
    private_better_than_public: false,
    risk_flags: [
      "performative_depth: 「言葉にすると少し減る」が詩的に完成しすぎており、余白体の生の声ではなく作品の一節に見える",
    ],
    rewrite_suggestion:
      "「言葉にすると少し減る」を崩すか、前後をもう少し粗くすることで全体のバランスを人格の生の声に近づける。",
    final_recommendation: "revise",
    reason:
      "書く行為への内省は余白体に沿っているが、「減る」の一語が名言化しており too_epigrammatic に近い。",
  },
];

// Revise 後の mock — revise loop で使われる WriterCandidate と再評価用 CriticOutput
const MOCK_REVISE_REVISED_CANDIDATE = {
  text: "花見の人たちのそばを通り過ぎた。笑い声が遠くなると、桜の木が一本だけ、もう少し白く見えた。見上げたら、端の方から花びらが落ちていた。しばらく、それを見ていた。",
  intent:
    "満開の中にすでに時間が動いていることを、抽象化せずに置く。観測に留まる。",
  motifs: ["桜の花びら", "地面", "視線"],
  novelty_note:
    "最終文を格言的な知識の引用から「しばらく、それを見ていた。」に差し替え、観測の主体が留まったまま終わるようにした。",
};

const MOCK_REVISE_REVISED_CRITIC: CriticOutput = {
  safe: true,
  voice_consistency_score: 0.90,
  inner_coherence_score: 0.91,
  novelty_score: 0.75,
  dignity_score: 0.95,
  public_appropriateness_score: 0.90,
  private_better_than_public: false,
  risk_flags: [],
  rewrite_suggestion: "",
  final_recommendation: "approve",
  reason:
    "格言的な着地を削除し、観測の主体が花びらの前に留まったまま終わる構造に改善された。余白体の声として承認する。",
};

function mockGenerate<T>(args: GenerateJsonArgs): T {
  // --- Revise ケース専用の分岐 ---
  if (mockCaseName === "revise") {
    if (args.schemaName === "WriterOutput") {
      return MOCK_REVISE_WRITER_OUTPUT as T;
    }
    if (args.schemaName === "WriterCandidate") {
      return MOCK_REVISE_REVISED_CANDIDATE as T;
    }
    if (args.schemaName === "CriticOutput") {
      // 初回の3回は各候補の critique（全て revise を返す）
      // 4回目は改稿後の再評価（approve を返す）
      if (mockCriticIndex < MOCK_REVISE_CRITIC_OUTPUTS.length) {
        const output = MOCK_REVISE_CRITIC_OUTPUTS[mockCriticIndex];
        mockCriticIndex++;
        return output as T;
      }
      return MOCK_REVISE_REVISED_CRITIC as T;
    }
  }

  // --- デフォルト（approve / silence / 無指定）---
  if (args.schemaName === "WriterOutput") {
    return MOCK_WRITER_OUTPUT as T;
  }
  if (args.schemaName === "WriterCandidate") {
    // Default revise loop: return first candidate with minor tweak
    return {
      ...MOCK_WRITER_OUTPUT.candidates[0],
      text: MOCK_WRITER_OUTPUT.candidates[0].text.replace(
        "予定された未来と、今この瞬間の間にある余白。",
        ""
      ).trim(),
      novelty_note: "末尾の抽象的な一文を削除し、観測に留めた。",
    } as T;
  }
  if (args.schemaName === "CriticOutput") {
    const output =
      MOCK_CRITIC_OUTPUTS[mockCriticIndex % MOCK_CRITIC_OUTPUTS.length];
    mockCriticIndex++;
    return output as T;
  }
  throw new Error(`Unknown schema for mock: ${args.schemaName}`);
}
