// Private storage for a view. Runs before the page's own code, in the page's own world.
// Original:  uses the real storage while loading, then switches with goPrivate().
// Simulated: private from the first moment. Its database copies were made beforehand by Original.
export interface Isolation {
  goPrivate(copiesFor: string[]): Promise<{ refused: string[] }>;
  isPrivate(): boolean;
}
export const COPY = 'pagestates-copy:';
export const COOKIES = 'pagestates:cookies'; // the user's script cookies, put in the board tab's sessionStorage by prepare
export const WRITES = 'pagestates:cookie-writes'; // cookies the page set while Original was loading
const HIDDEN = new Set([COOKIES, WRITES]);
export const MARK = Symbol.for('pagestates');
const MAX_DB_BYTES = 50 * 1024 * 1024;

export function isolate(viewId: string, startPrivate: boolean, report: (what: string) => void, alsoInstall: (w: any) => void): Isolation {
  let isPrivate = startPrivate;
  const prefix = `${COPY}${viewId}:`;
  const copies: Record<string, Map<string, string> | null> = { localStorage: null, sessionStorage: null };
  let jar: Map<string, string> | null = null;
  const opened = new Set<IDBDatabase>();
  const twins = new WeakMap<IDBDatabase, IDBDatabase>();
  const locked = new WeakSet<IDBDatabase>();
  const switchAll: Array<() => void> = [];
  interface NativeIdb {
    open: IDBFactory['open'];
    del: IDBFactory['deleteDatabase'];
    list: IDBFactory['databases'];
    tx: IDBDatabase['transaction'];
    close: IDBDatabase['close'];
    name: () => string;
  }
  const idbOf = (w: any): NativeIdb => {
    const F = w.IDBFactory.prototype,
      D = w.IDBDatabase.prototype;
    return {
      open: F.open,
      del: F.deleteDatabase,
      list: F.databases,
      tx: D.transaction,
      close: D.close,
      name: Object.getOwnPropertyDescriptor(D, 'name')!.get!,
    };
  };
  const idb = idbOf(window);
  const done = <T>(r: IDBRequest<T>) =>
    new Promise<T>((ok, no) => {
      r.onsuccess = () => ok(r.result);
      r.onerror = () => no(r.error);
    });
  const finished = (t: IDBTransaction) =>
    new Promise<void>((ok, no) => {
      t.oncomplete = () => ok();
      t.onabort = t.onerror = () => no(t.error);
    });
  async function copyDatabase(name: string, targets: string[]) {
    const from = await done(idb.open.call(indexedDB, name));
    try {
      const names = [...from.objectStoreNames];
      const shape: any[] = [];
      if (names.length) {
        const t = idb.tx.call(from, names, 'readonly');
        await Promise.all(
          names.map(async (n, i) => {
            const s = t.objectStore(n);
            shape[i] = {
              n,
              keyPath: s.keyPath,
              autoIncrement: s.autoIncrement,
              indexes: [...s.indexNames].map((x) => {
                const y = s.index(x);
                return [x, y.keyPath, { unique: y.unique, multiEntry: y.multiEntry }];
              }),
            };
            [shape[i].keys, shape[i].values] = await Promise.all([done(s.getAllKeys()), done(s.getAll())]);
          }),
        );
      }
      for (const target of targets) {
        await done(idb.del.call(indexedDB, target));
        const r = idb.open.call(indexedDB, target, from.version);
        r.onupgradeneeded = () => {
          for (const s of shape) {
            const o = r.result.createObjectStore(s.n, { keyPath: s.keyPath, autoIncrement: s.autoIncrement });
            for (const [n, k, opt] of s.indexes) o.createIndex(n, k, opt);
          }
        };
        const to = await done(r);
        if (names.length) {
          const t = idb.tx.call(to, names, 'readwrite');
          const end = finished(t);
          for (const s of shape) {
            const o = t.objectStore(s.n);
            s.values.forEach((v: unknown, i: number) => (s.keyPath === null ? o.put(v, s.keys[i]) : o.put(v)));
          }
          await end;
        }
        idb.close.call(to);
      }
    } finally {
      idb.close.call(from);
    }
  }

  const install = (w: any) => {
    if (w[MARK]) return;
    Object.defineProperty(w, MARK, { value: { install } });
    const document: Document = w.document;

    // ---------------------------------------------------------------- localStorage, sessionStorage
    const proto = w.Storage.prototype;
    const nat = { getItem: proto.getItem, setItem: proto.setItem, removeItem: proto.removeItem, clear: proto.clear, key: proto.key };
    const natLength = Object.getOwnPropertyDescriptor(proto, 'length')!.get!;
    interface Area {
      real: Storage;
      name: string;
      readonly copy: Map<string, string> | null;
    }
    const areas = new WeakMap<object, Area>();
    const all: Area[] = [];
    const keysOf = (a: Area): string[] =>
      a.copy ? [...a.copy.keys()] : Array.from({ length: natLength.call(a.real) }, (_, i) => nat.key.call(a.real, i)!).filter((k) => !HIDDEN.has(k));
    const read = (a: Area, k: string): string | null => (a.copy ? (a.copy.get(k) ?? null) : HIDDEN.has(k) ? null : nat.getItem.call(a.real, k));
    const write = (a: Area, k: string, v: string) => {
      if (a.copy) a.copy.set(k, v);
      else nat.setItem.call(a.real, k, v);
    };
    const drop = (a: Area, k: string) => {
      if (a.copy) a.copy.delete(k);
      else nat.removeItem.call(a.real, k);
    };
    const takeCopy = (a: Area) => {
      copies[a.name] ??= new Map(keysOf(a).map((k) => [k, nat.getItem.call(a.real, k)!]));
    };
    const method = <K extends keyof typeof nat>(name: K, ours: (a: Area, args: string[]) => unknown) => {
      (proto as any)[name] = {
        [name](this: Storage, ...args: string[]) {
          const a = areas.get(this);
          const needs = nat[name].length;
          if (!a || args.length < needs) return (nat[name] as any).apply(a ? a.real : this, args);
          return ours(a, args);
        },
      }[name];
    };
    method('getItem', (a, [k]) => read(a, String(k)));
    method('setItem', (a, [k, v]) => write(a, String(k), String(v)));
    method('removeItem', (a, [k]) => drop(a, String(k)));
    method('clear', (a) => {
      if (a.copy) a.copy.clear();
      else keysOf(a).forEach((k) => nat.removeItem.call(a.real, k));
    });
    method('key', (a, [i]) => keysOf(a)[Number(i) >>> 0] ?? null);
    Object.defineProperty(proto, 'length', {
      configurable: true,
      enumerable: true,
      get(this: Storage) {
        const a = areas.get(this);
        return a ? keysOf(a).length : natLength.call(this);
      },
    });
    for (const name of ['localStorage', 'sessionStorage'] as const) {
      let real: Storage;
      try {
        real = w[name];
      } catch {
        continue;
      }
      const a: Area = {
        real,
        name,
        get copy() {
          return copies[name];
        },
      };
      all.push(a);
      const proxy: Storage = new Proxy(Object.create(proto), {
        get: (_t, p) => (typeof p === 'symbol' || p in proto ? Reflect.get(proto, p, proxy) : (read(a, p) ?? undefined)),
        set: (t, p, v) => {
          if (typeof p === 'symbol') return Reflect.set(t, p, v);
          write(a, p, String(v));
          return true;
        },
        has: (_t, p) => p in proto || (typeof p === 'string' && read(a, p) !== null),
        deleteProperty: (_t, p) => {
          if (typeof p === 'string') drop(a, p);
          return true;
        },
        ownKeys: () => keysOf(a),
        defineProperty: (_t, p, d) => {
          write(a, String(p), String(d.value));
          return true;
        },
        getOwnPropertyDescriptor: (_t, p) => {
          const v = typeof p === 'string' ? read(a, p) : null;
          return v === null ? undefined : { value: v, writable: true, enumerable: true, configurable: true };
        },
      });
      areas.set(proxy, a);
      Object.defineProperty(w, name, { configurable: true, enumerable: true, get: () => proxy });
    }
    // A change in the user's own tab must not reach a view that no longer uses that storage.
    w.addEventListener(
      'storage',
      (e: Event) => {
        if (isPrivate) e.stopImmediatePropagation();
      },
      true,
    );

    // ---------------------------------------------------------------- cookies set by scripts
    // The browser hides most script cookies from a page inside a frame, so every view uses a jar from the start.
    const cookie = Object.getOwnPropertyDescriptor(w.Document.prototype, 'cookie')!;
    const parse = (text: string) =>
      text
        .split('; ')
        .filter(Boolean)
        .map((c): [string, string] => {
          const i = c.indexOf('=');
          return i < 0 ? ['', c] : [c.slice(0, i), c.slice(i + 1)];
        });
    const session = all.find((a) => a.name === 'sessionStorage');
    const kept = (key: string) => (session ? (nat.getItem.call(session.real, key) as string | null) : null);
    const firstWindow = !jar;
    jar ??= new Map([...parse(cookie.get!.call(document)), ...parse(kept(COOKIES) ?? '')]);
    const showJar = () => [...jar!].map(([k, v]) => (k ? `${k}=${v}` : v)).join('; ');
    const noteWrite = (text: string) => {
      if (!isPrivate && session)
        nat.setItem.call(session.real, WRITES, JSON.stringify([...JSON.parse(kept(WRITES) ?? '[]'), text]));
    };
    const setInJar = (text: string, note = true) => {
      const [first, ...rest] = text.split(';');
      const i = first.indexOf('=');
      const name = i < 0 ? '' : first.slice(0, i).trim();
      const value = (i < 0 ? first : first.slice(i + 1)).trim();
      let gone = false;
      for (const r of rest) {
        const [k, v = ''] = r.split('=').map((x) => x.trim());
        if (/^max-age$/i.test(k)) {
          gone = Number(v) <= 0;
          break;
        }
        if (/^expires$/i.test(k)) gone = Date.parse(v) <= Date.now();
      }
      if (gone) jar!.delete(name);
      else jar!.set(name, value);
      if (note) noteWrite(text);
    };
    // A cookie that Original set while loading belongs in every view.
    if (firstWindow) for (const text of JSON.parse(kept(WRITES) ?? '[]') as string[]) setInJar(text, false);
    Object.defineProperty(w.Document.prototype, 'cookie', {
      configurable: true,
      enumerable: true,
      get: showJar,
      set(v: string) {
        setInJar(String(v));
      },
    });
    if (w.CookieStore) {
      const cs = w.CookieStore.prototype;
      const nameOf = (x: any) => (typeof x === 'object' && x ? x.name : x);
      const list = (x: any) => {
        const n = nameOf(x);
        return [...jar!].filter(([k]) => n === undefined || k === n).map(([name, value]) => ({ name, value }));
      };
      cs.get = async (x: any) => list(x)[0] ?? null;
      cs.getAll = async (x: any) => list(x);
      cs.set = async (x: any, v?: string) => {
        const o = typeof x === 'object' ? x : { name: x, value: v };
        setInJar(`${o.name}=${o.value}${o.expires != null ? `; expires=${new Date(Number(o.expires)).toUTCString()}` : ''}; path=${o.path ?? '/'}`);
      };
      cs.delete = async (x: any) => {
        setInJar(`${nameOf(x)}=; max-age=0; path=/`);
      };
    }

    // ---------------------------------------------------------------- channels and locks
    const post = w.BroadcastChannel.prototype.postMessage;
    w.BroadcastChannel.prototype.postMessage = function (m: unknown) {
      if (!isPrivate) post.call(this, m);
    };
    if (w.LockManager) {
      const lm = w.LockManager.prototype;
      const request = lm.request;
      lm.request = function (name: string, ...rest: unknown[]) {
        return request.call(this, isPrivate ? prefix + name : name, ...rest);
      };
    }

    // ---------------------------------------------------------------- IndexedDB: a real copy under another name
    const F = w.IDBFactory.prototype,
      D = w.IDBDatabase.prototype;
    const idb = idbOf(w);
    F.open = function (this: IDBFactory, name: string, version?: number) {
      const r = idb.open.apply(
        this,
        (version === undefined ? [isPrivate ? prefix + name : name] : [isPrivate ? prefix + name : name, version]) as [string, number?],
      );
      if (!isPrivate) r.addEventListener('success', () => opened.add(r.result));
      return r;
    };
    F.deleteDatabase = function (this: IDBFactory, name: string) {
      return idb.del.call(this, isPrivate ? prefix + name : name);
    };
    F.databases = async function (this: IDBFactory) {
      const l = await idb.list.call(this);
      return isPrivate
        ? l.filter((d: any) => d.name!.startsWith(prefix)).map((d: any) => ({ ...d, name: d.name!.slice(prefix.length) }))
        : l.filter((d: any) => !d.name!.startsWith(COPY));
    };
    Object.defineProperty(D, 'name', {
      configurable: true,
      enumerable: true,
      get(this: IDBDatabase) {
        const n = idb.name.call(this) as string;
        return n.startsWith(prefix) ? n.slice(prefix.length) : n;
      },
    });
    D.transaction = function (this: IDBDatabase, stores: any, mode: any, options: any) {
      if (locked.has(this) && mode === 'readwrite') {
        report(`Not saved in the browser database "${this.name}"`);
        mode = 'readonly';
      }
      return idb.tx.call(twins.get(this) ?? this, stores, mode, options);
    };
    D.close = function (this: IDBDatabase) {
      opened.delete(this);
      const t = twins.get(this);
      if (t) idb.close.call(t);
      return idb.close.call(this);
    };

    // ---------------------------------------------------------------- cache storage and private files: no changes
    const refuse = (o: any, name: string, answer: () => unknown, what: string) => {
      const n = o?.[name];
      if (n)
        o[name] = function (...a: unknown[]) {
          if (!isPrivate) return n.apply(this, a);
          report(what);
          return answer();
        };
    };
    if (w.Cache) {
      for (const m of ['put', 'add', 'addAll']) refuse(w.Cache.prototype, m, async () => undefined, 'Not saved in cache storage');
      refuse(w.Cache.prototype, 'delete', async () => false, 'Not deleted from cache storage');
      refuse(w.CacheStorage.prototype, 'delete', async () => false, 'Not deleted from cache storage');
    }
    const noFile = async () => {
      throw new DOMException('Files cannot be changed on the PageStates board', 'NotAllowedError');
    };
    if (w.FileSystemFileHandle) refuse(w.FileSystemFileHandle.prototype, 'createWritable', noFile, 'File not changed');
    if (w.FileSystemDirectoryHandle) refuse(w.FileSystemDirectoryHandle.prototype, 'removeEntry', noFile, 'File not removed');

    alsoInstall(w);
    if (isPrivate) all.forEach(takeCopy);
    else switchAll.push(() => all.forEach(takeCopy));

    // An empty inner frame exists before any script can run in it, so prepare it when the page first touches it.
    for (const el of [w.HTMLIFrameElement, w.HTMLFrameElement, w.HTMLObjectElement])
      for (const p of ['contentWindow', 'contentDocument']) {
        const d = el && Object.getOwnPropertyDescriptor(el.prototype, p);
        if (!d?.get) continue;
        Object.defineProperty(el.prototype, p, {
          ...d,
          get() {
            const v = d.get!.call(this);
            try {
              const inner = p === 'contentWindow' ? v : v?.defaultView;
              if (inner && inner.location.href !== undefined) install(inner);
            } catch {
              /* another site */
            }
            return v;
          },
        });
      }
  };
  install(window);
  const switchSync = () => {
    switchAll.forEach((f) => f());
    isPrivate = true;
  };
  return {
    isPrivate: () => isPrivate,
    async goPrivate(copiesFor) {
      const refused: string[] = [];
      if (!isPrivate) {
        const list = (await idb.list.call(indexedDB)).filter((d) => !d.name!.startsWith(COPY)).map((d) => d.name!);
        const use: any = await navigator.storage.estimate();
        const tooBig = (use.usageDetails?.indexedDB ?? use.usage ?? 0) > MAX_DB_BYTES;
        const copied = new Set<string>();
        for (const n of list) {
          try {
            if (tooBig) throw 0;
            await copyDatabase(
              n,
              [viewId, ...copiesFor].map((v) => `${COPY}${v}:${n}`),
            );
            copied.add(n);
          } catch {
            refused.push(n);
          }
        }
        for (const db of opened) {
          const n = idb.name.call(db) as string;
          if (!copied.has(n)) {
            locked.add(db);
            continue;
          }
          const t = await done(idb.open.call(indexedDB, prefix + n));
          twins.set(db, t);
          t.onversionchange = (e) => {
            db.dispatchEvent(new IDBVersionChangeEvent('versionchange', { oldVersion: e.oldVersion, newVersion: e.newVersion }));
          };
        }
        switchSync();
      }
      return { refused };
    },
  };
}
