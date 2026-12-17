/**
 * Binary storage for the local backend.
 *
 * localStorage is far too small for 3D models (≈5 MB total), so files live in
 * IndexedDB. An in-memory implementation exists for tests and for browsers
 * where IndexedDB is unavailable (e.g. some private windows).
 */
export interface BlobStore {
  put(key: string, blob: Blob): Promise<void>;
  get(key: string): Promise<Blob | null>;
  copy(fromKey: string, toKey: string): Promise<void>;
  remove(keys: readonly string[]): Promise<void>;
}

export function createMemoryBlobStore(): BlobStore {
  const blobs = new Map<string, Blob>();
  return {
    async put(key, blob) {
      blobs.set(key, blob);
    },
    async get(key) {
      return blobs.get(key) ?? null;
    },
    async copy(fromKey, toKey) {
      const blob = blobs.get(fromKey);
      if (blob) blobs.set(toKey, blob);
    },
    async remove(keys) {
      for (const key of keys) blobs.delete(key);
    },
  };
}

const DB_NAME = "arcs.blobs.v1";
const STORE_NAME = "blobs";

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

export function createIndexedDbBlobStore(): BlobStore {
  let dbPromise: Promise<IDBDatabase> | undefined;

  function open(): Promise<IDBDatabase> {
    dbPromise ??= new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return dbPromise;
  }

  async function store(mode: IDBTransactionMode) {
    const transaction = (await open()).transaction(STORE_NAME, mode);
    return { objectStore: transaction.objectStore(STORE_NAME), transaction };
  }

  return {
    async put(key, blob) {
      const { objectStore, transaction } = await store("readwrite");
      objectStore.put(blob, key);
      await transactionDone(transaction);
    },
    async get(key) {
      const { objectStore } = await store("readonly");
      return ((await requestToPromise(objectStore.get(key))) as Blob | undefined) ?? null;
    },
    async copy(fromKey, toKey) {
      const { objectStore, transaction } = await store("readwrite");
      const blob = (await requestToPromise(objectStore.get(fromKey))) as Blob | undefined;
      if (blob) objectStore.put(blob, toKey);
      await transactionDone(transaction);
    },
    async remove(keys) {
      if (keys.length === 0) return;
      const { objectStore, transaction } = await store("readwrite");
      for (const key of keys) objectStore.delete(key);
      await transactionDone(transaction);
    },
  };
}

let defaultStore: BlobStore | undefined;

/** The blob store used by the app: IndexedDB when available, memory otherwise. */
export function getDefaultBlobStore(): BlobStore {
  defaultStore ??= typeof indexedDB === "undefined" ? createMemoryBlobStore() : createIndexedDbBlobStore();
  return defaultStore;
}

/** Object URLs by blob key, so list renders don't create a new URL every time. */
const urlCache = new Map<string, string>();

/** Returns a browser URL for a stored blob, or null if it doesn't exist. Local-mode only. */
export async function blobUrl(store: BlobStore, key: string | null): Promise<string | null> {
  if (!key) return null;
  const cached = urlCache.get(key);
  if (cached) return cached;

  const blob = await store.get(key);
  if (!blob) return null;
  const url = URL.createObjectURL(blob);
  urlCache.set(key, url);
  return url;
}

/** Releases cached URLs. Call after a key is deleted or overwritten. */
export function forgetBlobUrls(keys: readonly string[]): void {
  for (const key of keys) {
    const url = urlCache.get(key);
    if (url) URL.revokeObjectURL(url);
    urlCache.delete(key);
  }
}
