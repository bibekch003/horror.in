import type { ProviderInfo } from "@/lib/providers/types";

export interface LlmMessage {
  role: "system" | "user";
  content: string;
}

export interface LlmRequest {
  messages: LlmMessage[];
  json?: boolean;
  maxTokens?: number;
  temperature?: number;
}

export interface LlmResult {
  text: string;
  provider: string;
  model: string;
  usage?: { promptTokens?: number; completionTokens?: number };
}

export interface LlmProvider {
  info(): ProviderInfo;
  generate(req: LlmRequest): Promise<LlmResult>;
}
