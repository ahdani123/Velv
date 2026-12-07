import type { VaultEntry } from '../types/vault';

const DB_NAME = 'velvet_viewer_v1';
const DB_VERSION = 2;

let dbPromise: Promise<IDBDatabase> | null = null;

export function openVaultDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const d = req.result;
      if (!d.objectStoreNames.contains('entries')) {
        d.createObjectStore('entries', { keyPath: 'id' });
      }
      if (!d.objectStoreNames.contains('blobs')) {
        d.createObjectStore('blobs', { keyPath: 'path' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

export async function idbAllEntries(): Promise<VaultEntry[]> {
  const db = await openVaultDB();
  return new Promise((resolve, reject) => {
    const req = db.transaction('entries').objectStore('entries').getAll();
    req.onsuccess = () => resolve((req.result as VaultEntry[]) || []);
    req.onerror = () => reject(req.error);
  });
}

export async function idbPutEntry(entry: VaultEntry): Promise<void> {
  const db = await openVaultDB();
  return new Promise((resolve, reject) => {
    const req = db.transaction('entries', 'readwrite').objectStore('entries').put(entry);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function idbDeleteEntry(id: string): Promise<void> {
  const db = await openVaultDB();
  return new Promise((resolve, reject) => {
    const req = db.transaction('entries', 'readwrite').objectStore('entries').delete(id);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function idbClearEntries(): Promise<void> {
  const db = await openVaultDB();
  return new Promise((resolve, reject) => {
    const req = db.transaction('entries', 'readwrite').objectStore('entries').clear();
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function idbPutLocalBlob(path: string, blob: Blob): Promise<void> {
  const db = await openVaultDB();
  return new Promise((resolve, reject) => {
    const req = db.transaction('blobs', 'readwrite').objectStore('blobs').put({ path, blob });
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function idbGetLocalBlob(path: string): Promise<Blob | null> {
  const db = await openVaultDB();
  return new Promise((resolve, reject) => {
    const req = db.transaction('blobs').objectStore('blobs').get(path);
    req.onsuccess = () => {
      const rec = req.result as { path: string; blob: Blob } | undefined;
      resolve(rec ? rec.blob : null);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function idbDeleteLocalBlob(path: string): Promise<void> {
  const db = await openVaultDB();
  return new Promise((resolve, reject) => {
    const req = db.transaction('blobs', 'readwrite').objectStore('blobs').delete(path);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}
