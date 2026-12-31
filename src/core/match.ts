// Finds the recorded answer for a request.
export interface Asked {
  method: string;
  url: string;
  body: string;
  /** The page can never read the answer, as with fetch in no-cors mode. */
  unreadable?: boolean;
}
export interface Recorded extends Asked {
  status: number;
  statusText: string;
  headers: [string, string][];
  /** The answer as text, or null when it was not data or was too large to keep. */
  text: string | null;
  tooLarge?: boolean;
  /** How long the server took, in milliseconds. */
  took?: number;
}

const NO_CACHE_PARTS = ['_', 't', 'ts', 'timestamp', 'nonce', 'rand'];

export function withoutCacheParts(url: string): string {
  const u = new URL(url);
  u.hash = '';
  for (const part of NO_CACHE_PARTS) u.searchParams.delete(part);
  return u.href;
}

export class Recording {
  private exact = new Map<string, Recorded>();
  private loose = new Map<string, Recorded>();
  private static key = (method: string, url: string, body: string) => `${method} ${url}\n${body}`;

  /** The newest answer for the same request replaces the older one. */
  add(r: Recorded): void {
    const key = Recording.key(r.method, r.url, r.body);
    this.exact.delete(key); // so that the newest one is always last
    this.exact.set(key, r);
    this.loose.set(Recording.key(r.method, withoutCacheParts(r.url), r.body), r);
  }
  find({ method, url, body }: Asked): Recorded | null {
    return this.exact.get(Recording.key(method, url, body)) ?? this.loose.get(Recording.key(method, withoutCacheParts(url), body)) ?? null;
  }
  /** For logins: every renewal sends another token, so only the address can match. */
  newestFor(method: string, url: string): Recorded | null {
    const wanted = withoutCacheParts(url);
    return this.all().findLast((r) => r.method === method && withoutCacheParts(r.url) === wanted) ?? null;
  }
  all(): Recorded[] {
    return [...this.exact.values()];
  }
}
