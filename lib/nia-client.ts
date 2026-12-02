// Shared client for the Nia AI gateway (https://api.nia.naslabs.ai/v1) — an
// OpenAI-compatible endpoint that proxies 300+ models from 30+ providers
// behind a single NIA_API_KEY. Every server-side AI call (article writing
// assistant, content translation, and anything added later) goes through
// this one function so the base URL, auth, and error shape are handled once
// instead of per-caller.

const NIA_BASE_URL = process.env.NIA_BASE_URL ?? "https://api.nia.naslabs.ai/v1";

export class NiaError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "NiaError";
    this.status = status;
    this.code = code;
  }
}

export interface NiaMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

/**
 * Calls Nia's OpenAI-compatible `/chat/completions` endpoint and returns the
 * assistant's text content. Throws `NiaError` on any failure (missing key,
 * non-2xx response, malformed body) — callers that want a soft fallback
 * instead of a thrown error (e.g. translation) should wrap this in try/catch.
 */
export async function niaChatCompletion(opts: {
  model: string;
  messages: NiaMessage[];
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
}): Promise<string> {
  const apiKey = process.env.NIA_API_KEY;
  if (!apiKey) {
    throw new NiaError("NIA_API_KEY is not configured", 503, "missing_api_key");
  }

  const res = await fetch(`${NIA_BASE_URL}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: opts.model,
      temperature: opts.temperature ?? 0.7,
      max_tokens: opts.maxTokens ?? 1024,
      messages: opts.messages,
    }),
    signal: AbortSignal.timeout(opts.timeoutMs ?? 45_000),
  });

  if (!res.ok) {
    let message = `Nia request failed with status ${res.status}`;
    let code: string | undefined;
    try {
      const body = await res.json();
      message = body?.error?.message ?? message;
      code = body?.error?.code;
    } catch {
      // Body wasn't JSON — keep the generic message.
    }
    throw new NiaError(message, res.status, code);
  }

  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content;
  return typeof content === "string" ? content : "";
}
