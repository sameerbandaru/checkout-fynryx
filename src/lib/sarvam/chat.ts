import { estChatCostInr, SarvamError, sarvamRequest, type Tracker } from './client';

export interface ChatUsage {
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
  prompt_tokens_details?: { cached_tokens?: number };
  completion_tokens_details?: { reasoning_tokens?: number };
}

export interface ChatResult {
  content: string;
  usage?: ChatUsage;
  requestId?: string;
  latencyMs?: number;
}

/** One-shot chat completion on Sarvam 105B (OpenAI-compatible /v2/chat/completions). */
export async function chatComplete(opts: {
  system: string;
  user: string;
  tracker?: Tracker;
  maxTokens?: number;
  temperature?: number;
  model?: 'sarvam-105b';
  timeoutMs?: number;
  /** 'none' disables the model's thinking tokens (fast, deterministic extraction). */
  reasoningEffort?: 'none' | 'low' | 'medium' | 'high';
}): Promise<ChatResult> {
  const model = opts.model ?? 'sarvam-105b';
  const json = await sarvamRequest<{
    request_id?: string;
    choices?: { message?: { content?: string | null; reasoning_content?: string | null } }[];
    usage?: ChatUsage;
  }>('/v2/chat/completions', {
    service: 'sarvam-105b',
    model,
    tracker: opts.tracker,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: opts.system },
        { role: 'user', content: opts.user },
      ],
      temperature: opts.temperature ?? 0.1,
      max_tokens: opts.maxTokens ?? 4000,
      ...(opts.reasoningEffort ? { reasoning_effort: opts.reasoningEffort } : {}),
    }),
    timeoutMs: opts.timeoutMs ?? 60_000,
    estCost: (parsed) => estChatCostInr((parsed as { usage?: ChatUsage })?.usage),
    usageOf: (parsed) => {
      const u = (parsed as { usage?: ChatUsage })?.usage;
      if (!u) return undefined;
      return {
        prompt_tokens: u.prompt_tokens ?? 0,
        completion_tokens: u.completion_tokens ?? 0,
        reasoning_tokens: u.completion_tokens_details?.reasoning_tokens ?? 0,
      };
    },
  });
  const msg = json.choices?.[0]?.message;
  return {
    content: msg?.content ?? '',
    usage: json.usage,
    requestId: json.request_id,
  };
}

/**
 * Extracts the first JSON object/array from a model response that may include
 * prose or code fences. Throws if no valid JSON can be parsed.
 */
export function extractJson<T = unknown>(raw: string): T {
  let text = raw.trim();
  // Strip code fences.
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) text = fence[1].trim();
  const candidates: string[] = [text];
  const firstBrace = text.indexOf('{');
  const firstBracket = text.indexOf('[');
  const starts = [firstBrace, firstBracket].filter((i) => i >= 0);
  if (starts.length > 0) {
    const start = Math.min(...starts);
    const open = text[start];
    const close = open === '{' ? '}' : ']';
    const end = text.lastIndexOf(close);
    if (end > start) candidates.push(text.slice(start, end + 1));
  }
  for (const c of candidates) {
    try {
      return JSON.parse(c) as T;
    } catch {
      // try next
    }
  }
  throw new Error('Model did not return valid JSON');
}

/**
 * Chat call that must return JSON. On a parse failure it retries once with the parse error
 * and a stricter instruction (still no more than two provider calls).
 */
export async function chatJson<T = unknown>(opts: {
  system: string;
  user: string;
  tracker?: Tracker;
  maxTokens?: number;
  temperature?: number;
  reasoningEffort?: 'none' | 'low' | 'medium' | 'high';
}): Promise<T> {
  const first = await chatComplete({ ...opts, reasoningEffort: opts.reasoningEffort ?? 'none' });
  if (!first.content.trim()) {
    throw new SarvamError({
      service: 'sarvam-105b',
      status: 0,
      message: 'Sarvam 105B returned an empty response (the token budget may have been consumed by reasoning).',
    });
  }
  try {
    return extractJson<T>(first.content);
  } catch (e) {
    const retry = await chatComplete({
      ...opts,
      reasoningEffort: opts.reasoningEffort ?? 'none',
      user:
        opts.user +
        `\n\nYour previous reply was not valid JSON (${(e as Error).message}). Reply with ONLY the JSON object, no prose, no code fences.`,
      maxTokens: Math.max(opts.maxTokens ?? 4000, 4000),
    });
    return extractJson<T>(retry.content);
  }
}
