/** Shared provider contract: every integration is replaceable and optional. */
export interface ProviderInfo {
  id: string;
  label: string;
  kind: "llm" | "tts" | "image" | "video" | "music" | "storage" | "auth";
  /** True when the provider has everything it needs (URL/key) to be used. */
  configured: boolean;
  /** Short human explanation shown in the UI, e.g. why it is unavailable. */
  note: string;
  requiresKey: boolean;
  docs?: string;
}

export class ProviderUnavailableError extends Error {
  constructor(
    readonly provider: string,
    message: string,
  ) {
    super(message);
    this.name = "ProviderUnavailableError";
  }
}

export class ProviderRequestError extends Error {
  constructor(
    readonly provider: string,
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "ProviderRequestError";
  }
}

export const DEFAULT_TIMEOUT_MS = 45_000;

export async function fetchJson(
  url: string,
  init: RequestInit & { timeoutMs?: number },
  provider: string,
): Promise<unknown> {
  const { timeoutMs = DEFAULT_TIMEOUT_MS, ...rest } = init;
  let res: Response;
  try {
    res = await fetch(url, { ...rest, signal: AbortSignal.timeout(timeoutMs) });
  } catch (err) {
    const msg = (err as Error).name === "TimeoutError" ? `timed out after ${timeoutMs}ms` : (err as Error).message;
    throw new ProviderRequestError(provider, `Network failure: ${msg}`);
  }
  const text = await res.text();
  if (!res.ok) {
    throw new ProviderRequestError(provider, `HTTP ${res.status}: ${text.slice(0, 300)}`, res.status);
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new ProviderRequestError(provider, "Provider returned a non-JSON response.");
  }
}
