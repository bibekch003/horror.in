import { env } from "@/lib/env";
import { fetchJson, ProviderUnavailableError, type ProviderInfo } from "@/lib/providers/types";
import type { LlmProvider, LlmRequest, LlmResult } from "@/lib/providers/llm/types";

function extractText(payload: unknown, path: (string | number)[]): string | null {
  let cur: unknown = payload;
  for (const key of path) {
    if (cur === null || typeof cur !== "object") return null;
    cur = (cur as Record<string | number, unknown>)[key];
  }
  return typeof cur === "string" ? cur : null;
}

/** OpenAI-compatible chat completions: OpenAI, Groq, Together, LM Studio, vLLM, OpenRouter. */
export class OpenAiCompatibleLlm implements LlmProvider {
  constructor(
    private readonly opts: { baseUrl: string; apiKey?: string; model: string; label?: string; id?: string },
  ) {}

  info(): ProviderInfo {
    return {
      id: this.opts.id ?? "openai-compatible",
      label: this.opts.label ?? "OpenAI-compatible endpoint",
      kind: "llm",
      configured: Boolean(this.opts.baseUrl && this.opts.model),
      note: this.opts.baseUrl
        ? `Model ${this.opts.model} at ${this.opts.baseUrl}`
        : "Set LLM_BASE_URL and LLM_MODEL to enable.",
      requiresKey: !this.opts.apiKey,
    };
  }

  async generate(req: LlmRequest): Promise<LlmResult> {
    if (!this.info().configured) {
      throw new ProviderUnavailableError(this.info().id, "Provider is not configured.");
    }
    const url = `${this.opts.baseUrl.replace(/\/$/, "")}/chat/completions`;
    const payload = await fetchJson(
      url,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(this.opts.apiKey ? { authorization: `Bearer ${this.opts.apiKey}` } : {}),
        },
        body: JSON.stringify({
          model: this.opts.model,
          messages: req.messages,
          temperature: req.temperature ?? 0.8,
          max_tokens: req.maxTokens ?? 4000,
          ...(req.json ? { response_format: { type: "json_object" } } : {}),
        }),
      },
      this.info().id,
    );
    const text = extractText(payload, ["choices", 0, "message", "content"]);
    if (!text) throw new ProviderUnavailableError(this.info().id, "Provider returned an empty completion.");
    return {
      text,
      provider: this.info().id,
      model: this.opts.model,
      usage: {
        promptTokens: (payload as { usage?: { prompt_tokens?: number } }).usage?.prompt_tokens,
        completionTokens: (payload as { usage?: { completion_tokens?: number } }).usage?.completion_tokens,
      },
    };
  }
}

/** Google Gemini (generativelanguage) native REST adapter. */
export class GeminiLlm implements LlmProvider {
  constructor(
    private readonly opts: { apiKey: string; model: string; baseUrl?: string },
  ) {}

  info(): ProviderInfo {
    return {
      id: "gemini",
      label: "Google Gemini",
      kind: "llm",
      configured: Boolean(this.opts.apiKey && this.opts.model),
      note: this.opts.apiKey ? `Model ${this.opts.model}` : "Set LLM_API_KEY and LLM_MODEL to enable.",
      requiresKey: true,
    };
  }

  async generate(req: LlmRequest): Promise<LlmResult> {
    if (!this.info().configured) throw new ProviderUnavailableError("gemini", "Provider is not configured.");
    const base = this.opts.baseUrl ?? "https://generativelanguage.googleapis.com/v1beta";
    const url = `${base}/models/${encodeURIComponent(this.opts.model)}:generateContent?key=${encodeURIComponent(this.opts.apiKey)}`;
    const system = req.messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
    const user = req.messages.filter((m) => m.role === "user").map((m) => m.content).join("\n\n");
    const payload = await fetchJson(
      url,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
          contents: [{ role: "user", parts: [{ text: user }] }],
          generationConfig: {
            temperature: req.temperature ?? 0.8,
            maxOutputTokens: req.maxTokens ?? 4000,
            ...(req.json ? { responseMimeType: "application/json" } : {}),
          },
        }),
      },
      "gemini",
    );
    const text = extractText(payload, ["candidates", 0, "content", "parts", 0, "text"]);
    if (!text) {
      const block = extractText(payload, ["promptFeedback", "blockReason"]);
      throw new ProviderUnavailableError("gemini", block ? `Request blocked by provider (${block}).` : "Empty completion.");
    }
    return { text, provider: "gemini", model: this.opts.model };
  }
}

/** Ollama, for fully local model hosting. */
export class OllamaLlm implements LlmProvider {
  constructor(
    private readonly opts: { baseUrl: string; model: string },
  ) {}

  info(): ProviderInfo {
    return {
      id: "ollama",
      label: "Ollama (local)",
      kind: "llm",
      configured: Boolean(this.opts.baseUrl && this.opts.model),
      note: this.opts.baseUrl ? `Model ${this.opts.model}` : "Set LLM_BASE_URL (e.g. http://localhost:11434) and LLM_MODEL.",
      requiresKey: false,
    };
  }

  async generate(req: LlmRequest): Promise<LlmResult> {
    if (!this.info().configured) throw new ProviderUnavailableError("ollama", "Provider is not configured.");
    const url = `${this.opts.baseUrl.replace(/\/$/, "")}/api/chat`;
    const payload = await fetchJson(
      url,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          model: this.opts.model,
          messages: req.messages,
          stream: false,
          format: req.json ? "json" : undefined,
          options: { temperature: req.temperature ?? 0.8, num_predict: req.maxTokens ?? 4000 },
        }),
        timeoutMs: 120_000,
      },
      "ollama",
    );
    const text = extractText(payload, ["message", "content"]);
    if (!text) throw new ProviderUnavailableError("ollama", "Empty completion.");
    return { text, provider: "ollama", model: this.opts.model };
  }
}

export function configuredLlmProvider(): LlmProvider | null {
  const e = env();
  const model = e.LLM_MODEL ?? "";
  switch (e.LLM_PROVIDER) {
    case "openai-compatible":
      return e.LLM_BASE_URL && model
        ? new OpenAiCompatibleLlm({ baseUrl: e.LLM_BASE_URL, apiKey: e.LLM_API_KEY, model })
        : null;
    case "gemini":
      return e.LLM_API_KEY && model ? new GeminiLlm({ apiKey: e.LLM_API_KEY, model }) : null;
    case "ollama":
      return e.LLM_BASE_URL && model ? new OllamaLlm({ baseUrl: e.LLM_BASE_URL, model }) : null;
    case "local":
    default:
      return null;
  }
}

export function llmProviderCatalogue(): ProviderInfo[] {
  const e = env();
  const list: ProviderInfo[] = [
    new OpenAiCompatibleLlm({ baseUrl: e.LLM_BASE_URL ?? "", model: e.LLM_MODEL ?? "" }).info(),
    new GeminiLlm({ apiKey: e.LLM_API_KEY ?? "", model: e.LLM_MODEL ?? "" }).info(),
    new OllamaLlm({ baseUrl: e.LLM_BASE_URL ?? "", model: e.LLM_MODEL ?? "" }).info(),
    {
      id: "local",
      label: "Local Story Engine (built in, offline)",
      kind: "llm",
      configured: true,
      note: "Deterministic offline engine. No API key, no network, reproducible output.",
      requiresKey: false,
    },
  ];
  return list;
}
