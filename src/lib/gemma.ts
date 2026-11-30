// TEST ONLY (local machine): one way to ask Gemma, on either backend.
//   "runpod": Gemma 4 31B on the Runpod serverless endpoint (needs RUNPOD_API_KEY and RUNPOD_GEMMA_ENDPOINT)
//   "local":  Gemma 4 e4b in Ollama on this Mac
// Both speak the OpenAI chat format. Used by /api/gemma-ocr and /api/gemma-ask.

export type GemmaBackend = "runpod" | "local";
type Msg = { role: "system" | "user"; content: string; image?: string };

const RUNPOD_ENDPOINT = process.env.RUNPOD_GEMMA_ENDPOINT || "cyusxqpo6lv1n9";

export async function askGemma(backend: GemmaBackend, messages: Msg[], maxTokens = 2000): Promise<{ text: string; model: string; promptTokens: number | null }> {
  const body = messages.map((m) =>
    m.image
      ? { role: m.role, content: [{ type: "text", text: m.content }, { type: "image_url", image_url: { url: `data:image/${m.image.startsWith("/9j/") ? "jpeg" : "png"};base64,${m.image}` } }] }
      : { role: m.role, content: m.content },
  );

  if (backend === "runpod") {
    const key = process.env.RUNPOD_API_KEY;
    if (!key) throw new Error("RUNPOD_API_KEY is missing from .env.local");
    const payload = JSON.stringify({ model: "google/gemma-4-31B-it-qat-w4a16-ct", messages: body, temperature: 0, max_tokens: maxTokens });
    let res: Response;
    try {
      res = await fetch(`https://api.runpod.ai/v2/${RUNPOD_ENDPOINT}/openai/v1/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        body: payload,
      });
    } catch (e) {
      const cause = (e as { cause?: { message?: string } }).cause?.message;
      throw new Error(`Runpod request failed (${Math.round(payload.length / 1e5) / 10} MB): ${e instanceof Error ? e.message : e}${cause ? ` / ${cause}` : ""}`);
    }
    if (!res.ok) throw new Error(`Runpod ${res.status} (request ${Math.round(JSON.stringify(body).length / 1e6 * 10) / 10} MB): ${(await res.text()).slice(0, 300)}`);
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[]; usage?: { prompt_tokens?: number }; model?: string };
    return { text: data.choices?.[0]?.message?.content ?? "", model: data.model ?? "gemma-4-31B (Runpod)", promptTokens: data.usage?.prompt_tokens ?? null };
  }

  const model = process.env.GEMMA_MODEL || "gemma4:e4b";
  const res = await fetch("http://localhost:11434/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      stream: false,
      think: false,
      options: { temperature: 0, num_ctx: 65536 },
      messages: messages.map((m) => ({ role: m.role, content: m.content, ...(m.image ? { images: [m.image] } : {}) })),
    }),
  });
  if (!res.ok) throw new Error(`Ollama ${res.status}: ${await res.text()}`);
  const data = (await res.json()) as { message?: { content?: string }; prompt_eval_count?: number };
  return { text: data.message?.content ?? "", model, promptTokens: data.prompt_eval_count ?? null };
}
