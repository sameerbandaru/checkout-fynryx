'use client';

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** Current UI language stored by the i18n provider (used to request localized server views). */
export function currentApiLang(): 'en-IN' | 'te-IN' | 'hi-IN' {
  try {
    const s = typeof window !== 'undefined' ? window.localStorage.getItem('checkout_ui_lang') : null;
    if (s === 'te') return 'te-IN';
    if (s === 'hi') return 'hi-IN';
  } catch {
    // ignore
  }
  return 'en-IN';
}

function withLangParam(url: string): string {
  if (!url.startsWith('/api/')) return url;
  const lang = currentApiLang();
  if (lang === 'en-IN') return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}lang=${encodeURIComponent(lang)}`;
}

export async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(withLangParam(url), {
      ...init,
      headers: {
        ...(init?.body && !(init.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
        ...(init?.headers ?? {}),
      },
      credentials: 'same-origin',
      cache: 'no-store',
    });
  } catch {
    throw new ApiError(0, 'network', 'Could not reach the server. Check your connection and try again.');
  }
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const err = (data as { error?: { code?: string; message?: string } } | null)?.error;
    throw new ApiError(res.status, err?.code ?? 'error', err?.message ?? `Request failed (${res.status}). Please try again.`);
  }
  return data as T;
}

export function jsonBody(value: unknown): RequestInit {
  return { body: JSON.stringify(value) };
}
