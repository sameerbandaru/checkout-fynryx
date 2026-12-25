import type { AiCallRecord } from '@/lib/engine/types';

export const SARVAM_BASE = 'https://api.sarvam.ai';

export class SarvamError extends Error {
  status: number;
  code?: string;
  requestId?: string;
  service: string;
  retryable: boolean;
  constructor(opts: { service: string; status: number; message: string; code?: string; requestId?: string; retryable?: boolean }) {
    super(opts.message);
    this.name = 'SarvamError';
    this.service = opts.service;
    this.status = opts.status;
    this.code = opts.code;
    this.requestId = opts.requestId;
    this.retryable = opts.retryable ?? false;
  }
}

export class SarvamConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SarvamConfigError';
  }
}

export function hasSarvamKey(): boolean {
  return !!process.env.SARVAM_API_KEY && process.env.SARVAM_API_KEY.trim().length > 0;
}

function apiKey(): string {
  const key = process.env.SARVAM_API_KEY;
  if (!key || !key.trim()) {
    throw new SarvamConfigError('SARVAM_API_KEY is not configured on the server.');
  }
  return key.trim();
}

/** Estimated per-call cost in INR from the public price list (pay-as-you-go, excl. GST). */
export const PRICES_INR = {
  saarasPerMinute: 0.49,
  docAiExtractBasicPerPage: 1.0,
  chat105bInputPerMillion: 10,
  chat105bCachedInputPerMillion: 0.25,
  chat105bOutputPerMillion: 25,
  prismInputPerMillion: 4,
  mayuraPerThousandChars: 2.0,
  bulbulV4PerThousandChars: 2.0,
  textLidPerThousandChars: 0.35,
} as const;

export function estChatCostInr(usage?: { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } }): number {
  if (!usage) return 0;
  const prompt = usage.prompt_tokens ?? 0;
  const cached = usage.prompt_tokens_details?.cached_tokens ?? 0;
  const fresh = Math.max(0, prompt - cached);
  const out = usage.completion_tokens ?? 0;
  return (fresh * PRICES_INR.chat105bInputPerMillion + cached * PRICES_INR.chat105bCachedInputPerMillion + out * PRICES_INR.chat105bOutputPerMillion) / 1_000_000;
}

export function estPrismCostInr(usage?: { input_tokens?: number }): number {
  return ((usage?.input_tokens ?? 0) * PRICES_INR.prismInputPerMillion) / 1_000_000;
}

export function estTranslateCostInr(chars: number): number {
  return (chars * PRICES_INR.mayuraPerThousandChars) / 1000;
}

export function estTtsCostInr(chars: number): number {
  return (chars * PRICES_INR.bulbulV4PerThousandChars) / 1000;
}

export function estSttCostInr(durationSec: number): number {
  return (durationSec / 60) * PRICES_INR.saarasPerMinute;
}

export function estDocAiCostInr(pages: number): number {
  return pages * PRICES_INR.docAiExtractBasicPerPage;
}

export interface Tracker {
  calls: AiCallRecord[];
}

export function newTracker(): Tracker {
  return { calls: [] };
}

let callSeq = 0;
function record(
  tracker: Tracker | undefined,
  entry: Omit<AiCallRecord, 'id' | 'at'>,
): void {
  if (!tracker) return;
  callSeq++;
  tracker.calls.push({
    id: `ai_${Date.now().toString(36)}_${callSeq}`,
    at: new Date().toISOString(),
    ...entry,
  });
}

export interface RequestOptions {
  service: AiCallRecord['service'];
  model: string;
  tracker?: Tracker;
  timeoutMs?: number;
  retries?: number;
  estCost?: (parsed: unknown, rawText: string) => number;
  /** Extra metadata for usage records (no sensitive content). */
  usageOf?: (parsed: unknown) => Record<string, number | string> | undefined;
  accept?: string;
  body?: BodyInit;
  headers?: Record<string, string>;
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function isRetryableStatus(status: number): boolean {
  return status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
}

/** POST/GET JSON against Sarvam with timeout, bounded retries and cost/latency tracking. */
export async function sarvamRequest<T = unknown>(path: string, opts: RequestOptions & { method?: string }): Promise<T> {
  const key = apiKey();
  const url = path.startsWith('http') ? path : `${SARVAM_BASE}${path}`;
  const maxRetries = opts.retries ?? 2;
  let attempt = 0;
  let lastError: SarvamError | null = null;

  while (attempt <= maxRetries) {
    const started = Date.now();
    try {
      const res = await fetch(url, {
        method: opts.method ?? 'POST',
        headers: {
          'api-subscription-key': key,
          ...(opts.accept ? { Accept: opts.accept } : {}),
          ...(opts.headers ?? {}),
        },
        body: opts.body,
        signal: AbortSignal.timeout(opts.timeoutMs ?? 60_000),
        cache: 'no-store',
      });
      const rawText = await res.text();
      const latencyMs = Date.now() - started;

      if (!res.ok) {
        let code: string | undefined;
        let message = `Sarvam ${opts.service} returned HTTP ${res.status}`;
        let requestId: string | undefined;
        try {
          const errJson = JSON.parse(rawText) as Record<string, unknown>;
          const errObj = (errJson.error ?? errJson) as Record<string, unknown>;
          if (typeof errObj.message === 'string') message = errObj.message;
          if (typeof errObj.code === 'string') code = errObj.code;
          if (typeof errJson.request_id === 'string') requestId = errJson.request_id;
          if (typeof errObj.request_id === 'string') requestId = errObj.request_id;
        } catch {
          // non-JSON error body
        }
        const retryable = isRetryableStatus(res.status);
        lastError = new SarvamError({ service: opts.service, status: res.status, message, code, requestId, retryable });
        if (retryable && attempt < maxRetries) {
          record(opts.tracker, {
            service: opts.service,
            model: opts.model,
            latencyMs,
            status: 'error',
            estCostInr: 0,
            requestId,
            error: `HTTP ${res.status} (attempt ${attempt + 1})`,
          });
          attempt++;
          await sleep(400 * Math.pow(3, attempt - 1));
          continue;
        }
        record(opts.tracker, {
          service: opts.service,
          model: opts.model,
          latencyMs,
          status: 'error',
          estCostInr: 0,
          requestId,
          error: `HTTP ${res.status}: ${message.slice(0, 160)}`,
        });
        throw lastError;
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = rawText;
      }
      const estCost = opts.estCost ? opts.estCost(parsed, rawText) : 0;
      record(opts.tracker, {
        service: opts.service,
        model: opts.model,
        latencyMs,
        status: 'ok',
        usage: opts.usageOf?.(parsed),
        estCostInr: Math.round(estCost * 10000) / 10000,
        requestId: (parsed as { request_id?: string })?.request_id,
      });
      return parsed as T;
    } catch (e) {
      if (e instanceof SarvamError) {
        if (e.retryable && attempt < maxRetries) {
          attempt++;
          await sleep(400 * Math.pow(3, attempt - 1));
          continue;
        }
        throw e;
      }
      // Network error / timeout
      const latencyMs = Date.now() - started;
      const isTimeout = e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError');
      const msg = isTimeout ? 'Request timed out' : e instanceof Error ? e.message : 'Network error';
      lastError = new SarvamError({ service: opts.service, status: 0, message: msg, retryable: true });
      record(opts.tracker, {
        service: opts.service,
        model: opts.model,
        latencyMs,
        status: 'error',
        estCostInr: 0,
        error: msg.slice(0, 160),
      });
      if (attempt < maxRetries) {
        attempt++;
        await sleep(400 * Math.pow(3, attempt - 1));
        continue;
      }
      throw lastError;
    }
  }
  throw lastError ?? new SarvamError({ service: opts.service, status: 0, message: 'Request failed' });
}
