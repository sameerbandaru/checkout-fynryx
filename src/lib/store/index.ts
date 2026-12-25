import fs from 'node:fs/promises';
import path from 'node:path';

export interface StoredBinary {
  data: Buffer;
  contentType: string;
}

export interface Store {
  kind: 'local' | 'blob';
  getJSON<T>(key: string): Promise<T | null>;
  putJSON(key: string, value: unknown): Promise<void>;
  /** Optimistic write: returns false when the current ETag differs from expectedEtag. */
  putJSONIfMatch(key: string, value: unknown, expectedEtag: string | null): Promise<{ ok: boolean; etag: string | null }>;
  getJSONWithEtag<T>(key: string): Promise<{ value: T; etag: string } | null>;
  deleteKey(key: string): Promise<void>;
  putBinary(key: string, data: Buffer, contentType: string): Promise<void>;
  getBinary(key: string): Promise<StoredBinary | null>;
  deletePrefix(prefix: string): Promise<void>;
}

const LOCAL_ROOT = path.resolve(process.cwd(), '.data');

class LocalStore implements Store {
  kind = 'local' as const;
  /** Per-key write queue: serialises read-modify-write for local dev. */
  private locks = new Map<string, Promise<unknown>>();
  private p(key: string): string {
    const safe = key.split('/').filter((s) => s && s !== '.' && s !== '..').join(path.sep);
    return path.join(LOCAL_ROOT, safe);
  }
  private withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.locks.get(key) ?? Promise.resolve();
    const next = prev.catch(() => undefined).then(fn);
    this.locks.set(key, next.catch(() => undefined));
    return next;
  }
  private async writeFileAtomic(file: string, data: string): Promise<void> {
    await fs.mkdir(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`;
    await fs.writeFile(tmp, data, 'utf8');
    for (let attempt = 0; attempt < 6; attempt++) {
      try {
        await fs.rename(tmp, file);
        return;
      } catch (e) {
        const code = (e as NodeJS.ErrnoException).code;
        // Windows: rename onto a file another handle is reading can fail with EPERM/EBUSY/EACCES.
        if (code === 'EPERM' || code === 'EBUSY' || code === 'EACCES') {
          await new Promise((r) => setTimeout(r, 25 * (attempt + 1)));
          continue;
        }
        throw e;
      }
    }
    // Last resort: direct write (may briefly expose a partial file, but keeps the app working).
    await fs.writeFile(file, data, 'utf8');
    await fs.rm(tmp, { force: true }).catch(() => undefined);
  }
  async getJSONWithEtag<T>(key: string): Promise<{ value: T; etag: string } | null> {
    try {
      const raw = await fs.readFile(this.p(key), 'utf8');
      const value = JSON.parse(raw) as T;
      const etag = JSON.stringify((value as { version?: number })?.version ?? 0);
      return { value, etag };
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
      // A transient read during a write: retry once.
      await new Promise((r) => setTimeout(r, 30));
      try {
        const raw = await fs.readFile(this.p(key), 'utf8');
        const value = JSON.parse(raw) as T;
        return { value, etag: JSON.stringify((value as { version?: number })?.version ?? 0) };
      } catch (e2) {
        if ((e2 as NodeJS.ErrnoException).code === 'ENOENT') return null;
        throw e2;
      }
    }
  }
  async getJSON<T>(key: string): Promise<T | null> {
    const r = await this.getJSONWithEtag<T>(key);
    return r ? r.value : null;
  }
  async putJSON(key: string, value: unknown): Promise<void> {
    await this.withLock(key, () => this.writeFileAtomic(this.p(key), JSON.stringify(value)));
  }
  async putJSONIfMatch(key: string, value: unknown, expectedEtag: string | null): Promise<{ ok: boolean; etag: string | null }> {
    return this.withLock(key, async () => {
      const cur = await this.getJSONWithEtag<unknown>(key);
      const curEtag = cur?.etag ?? null;
      if (curEtag !== expectedEtag) return { ok: false, etag: curEtag };
      await this.writeFileAtomic(this.p(key), JSON.stringify(value));
      const next = JSON.stringify((value as { version?: number })?.version ?? 0);
      return { ok: true, etag: next };
    });
  }
  async deleteKey(key: string): Promise<void> {
    try {
      await fs.rm(this.p(key), { force: true });
    } catch {
      // ignore
    }
  }
  async putBinary(key: string, data: Buffer, _contentType: string): Promise<void> {
    const file = this.p(key);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, data);
  }
  async getBinary(key: string): Promise<StoredBinary | null> {
    try {
      const data = await fs.readFile(this.p(key));
      const ext = path.extname(key).toLowerCase();
      const contentType =
        ext === '.wav' ? 'audio/wav' : ext === '.mp3' ? 'audio/mpeg' : ext === '.png' ? 'image/png' : ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : ext === '.pdf' ? 'application/pdf' : ext === '.webp' ? 'image/webp' : 'application/octet-stream';
      return { data, contentType };
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw e;
    }
  }
  async deletePrefix(prefix: string): Promise<void> {
    const dir = this.p(prefix);
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

function isNotFoundError(e: unknown): boolean {
  const name = (e as { name?: string })?.name ?? '';
  const msg = (e as { message?: string })?.message ?? '';
  const status = (e as { status?: number })?.status;
  return status === 404 || /not.?found/i.test(name) || /not.?found|404/i.test(msg);
}

function isPreconditionError(e: unknown): boolean {
  const name = (e as { name?: string })?.name ?? '';
  const msg = (e as { message?: string })?.message ?? '';
  const status = (e as { status?: number })?.status;
  return status === 412 || status === 409 || /precondition/i.test(name) || /precondition|etag mismatch/i.test(msg);
}

class BlobStore implements Store {
  kind = 'blob' as const;
  private access: 'private' | 'public';
  constructor() {
    this.access = (process.env.BLOB_ACCESS as 'private' | 'public' | undefined) ?? 'private';
  }
  private async mod() {
    return import('@vercel/blob');
  }
  async getJSONWithEtag<T>(key: string): Promise<{ value: T; etag: string } | null> {
    const { get, head } = await this.mod();
    try {
      const res = await get(key, { access: this.access, useCache: false });
      if (!res || res.statusCode !== 200 || !res.stream) return null;
      const text = await new Response(res.stream).text();
      const value = JSON.parse(text) as T;
      let etag = res.blob?.etag ?? '';
      if (!etag) {
        // Fall back to head() for an authoritative ETag.
        try {
          const h = await head(key);
          etag = h.etag;
        } catch {
          etag = '';
        }
      }
      if (!etag) etag = `v${(value as { version?: number })?.version ?? 0}`;
      return { value, etag };
    } catch (e) {
      if (isNotFoundError(e)) return null;
      throw e;
    }
  }
  async getJSON<T>(key: string): Promise<T | null> {
    const r = await this.getJSONWithEtag<T>(key);
    return r ? r.value : null;
  }
  async putJSON(key: string, value: unknown): Promise<void> {
    const { put } = await this.mod();
    await put(key, JSON.stringify(value), {
      access: this.access,
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: 'application/json',
      cacheControlMaxAge: 0,
    });
  }
  async putJSONIfMatch(key: string, value: unknown, expectedEtag: string | null): Promise<{ ok: boolean; etag: string | null }> {
    const { put } = await this.mod();
    const body = JSON.stringify(value);
    // Optimistic check via read-compare-write. (Blob's conditional `ifMatch` rejects ETags
    // returned by get() on private stores, so we compare the version ourselves and then
    // overwrite. The window is tiny for a single student + operator session.)
    const cur = await this.getJSONWithEtag<{ version?: number }>(key).catch(() => null);
    const curEtag = cur?.etag ?? null;
    if (curEtag !== expectedEtag) return { ok: false, etag: curEtag };
    try {
      const res = await put(key, body, {
        access: this.access,
        addRandomSuffix: false,
        allowOverwrite: true,
        contentType: 'application/json',
        cacheControlMaxAge: 0,
      });
      return { ok: true, etag: res.etag ?? null };
    } catch (e) {
      if (isPreconditionError(e)) return { ok: false, etag: null };
      throw e;
    }
  }
  async deleteKey(key: string): Promise<void> {
    const { del } = await this.mod();
    try {
      await del(key);
    } catch {
      // ignore
    }
  }
  async putBinary(key: string, data: Buffer, contentType: string): Promise<void> {
    const { put } = await this.mod();
    await put(key, data, {
      access: this.access,
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType,
      cacheControlMaxAge: 0,
    });
  }
  async getBinary(key: string): Promise<StoredBinary | null> {
    const { get } = await this.mod();
    try {
      const res = await get(key, { access: this.access, useCache: false });
      if (!res || res.statusCode !== 200 || !res.stream) return null;
      const ab = await new Response(res.stream).arrayBuffer();
      return { data: Buffer.from(ab), contentType: res.blob?.contentType ?? 'application/octet-stream' };
    } catch (e) {
      if (isNotFoundError(e)) return null;
      throw e;
    }
  }
  async deletePrefix(prefix: string): Promise<void> {
    const { list, del } = await this.mod();
    try {
      let cursor: string | undefined;
      do {
        const page = await list({ prefix, cursor, limit: 1000 });
        if (page.blobs.length > 0) await del(page.blobs.map((b) => b.url));
        cursor = page.hasMore ? page.cursor : undefined;
      } while (cursor);
    } catch {
      // ignore
    }
  }
}

let cached: Store | null = null;

export function getStore(): Store {
  if (cached) return cached;
  const useBlob = !!process.env.BLOB_READ_WRITE_TOKEN || process.env.VERCEL === '1' || process.env.STORE_KIND === 'blob';
  cached = useBlob ? new BlobStore() : new LocalStore();
  return cached;
}

/** For tests: inject a store instance. */
export function setStoreForTests(store: Store | null): void {
  cached = store;
}

export const KEYS = {
  session: (id: string) => `sessions/${id}/session.json`,
  operator: (token: string) => `operators/${token}.json`,
  share: (token: string) => `shares/${token}.json`,
  media: (sessionId: string, evidenceId: string, name: string) => `sessions/${sessionId}/media/${evidenceId}/${name}`,
  sessionPrefix: (id: string) => `sessions/${id}/`,
  cacheDoc: (hash: string) => `cache/doc/${hash}.json`,
  cacheVoice: (hash: string) => `cache/voice/${hash}.json`,
  sampleTemplate: () => 'cache/sample-template.json',
  ttsCache: (hash: string) => `cache/tts/${hash}.wav`,
  ttsCacheKey: (hash: string) => `cache/tts/${hash}`,
};
