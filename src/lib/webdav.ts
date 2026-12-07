import type { MediaType, VaultConfig, VaultEntry } from '../types/vault';
import { tVaultCrypt } from './crypto';
import { idbClearEntries, idbGetLocalBlob, idbPutEntry } from './db';

export const IMG_CACHE_NAME = 'velvet_img_v1';
const urlCache = new Map<string, string>();
let vaultMetaExtra: Record<string, unknown> = {};

export function revokeAllObjectUrls(): void {
  for (const url of urlCache.values()) {
    if (url.startsWith('blob:')) {
      URL.revokeObjectURL(url);
    }
  }
  urlCache.clear();
}

export async function clearImageCacheStorage(): Promise<void> {
  revokeAllObjectUrls();
  if ('caches' in window) {
    await caches.delete(IMG_CACHE_NAME);
  }
}

export function koofrReady(cfg: VaultConfig): boolean {
  return Boolean(cfg.url && cfg.user && cfg.pass);
}

export function davBuildUrl(cfg: VaultConfig, relPath: string, isDir = false): string {
  const base = String(cfg.url || '').trim().replace(/\/+$/, '');
  const rel = String(relPath || '').replace(/^\/+|\/+$/g, '');
  if (!rel) return isDir ? `${base}/` : base;
  const enc = rel
    .split('/')
    .filter(Boolean)
    .map((s) => encodeURIComponent(s))
    .join('/');
  return isDir ? `${base}/${enc}/` : `${base}/${enc}`;
}

export async function davFetch(
  cfg: VaultConfig,
  targetUrl: string,
  opts: { method?: string; headers?: Record<string, string>; body?: BodyInit } = {}
): Promise<Response> {
  const method = opts.method || 'GET';
  const proxyBase = String(cfg.worker || '').trim().replace(/\/+$/, '') || '/api/webdav';
  const auth = 'Basic ' + btoa(unescape(encodeURIComponent(`${cfg.user || ''}:${cfg.pass || ''}`)));

  return fetch(`${proxyBase}?url=${encodeURIComponent(targetUrl)}`, {
    method: method === 'PROPFIND' || method === 'MKCOL' ? 'POST' : method,
    headers: {
      Authorization: auth,
      'X-Target-Url': targetUrl,
      'X-Dav-Method': method,
      ...(opts.headers || {}),
    },
    body: opts.body,
  });
}

export function detectAiHeuristic(entry: VaultEntry): MediaType {
  if (entry.mediaType === 'ai' || entry.mediaType === 'real') return entry.mediaType;
  const params = String(entry.params || '');
  const prompt = String(entry.prompt || '');
  const img0 = String((entry.images && entry.images[0]) || '');
  if (/Steps:\s*\d|CFG scale:|Sampler:|KSampler:|ADetailer|Model:\s*(?!-)/i.test(params)) {
    return 'ai';
  }
  if (
    entry.gen?.model ||
    entry.negativePrompt ||
    /<lora:|masterpiece|best quality|1girl|1boy/i.test(prompt)
  ) {
    return 'ai';
  }
  if (/^images\/.*\/?TA-\d{4}|ComfyUI/i.test(img0)) {
    return 'ai';
  }
  return 'unknown';
}

export async function fetchDecryptedImageUrl(cfg: VaultConfig, relPath: string): Promise<string> {
  if (!relPath) return '';
  if (relPath.startsWith('data:') || relPath.startsWith('blob:')) return relPath;
  if (urlCache.has(relPath)) return urlCache.get(relPath)!;

  if (relPath.startsWith('local:')) {
    const localBlob = await idbGetLocalBlob(relPath);
    if (!localBlob) return '';
    const objUrl = URL.createObjectURL(localBlob);
    urlCache.set(relPath, objUrl);
    return objUrl;
  }

  if (!koofrReady(cfg)) return '';
  const fu = davBuildUrl(cfg, relPath, false);
  const cache = 'caches' in window ? await caches.open(IMG_CACHE_NAME) : null;
  if (cache) {
    const hit = await cache.match(fu);
    if (hit) {
      const objUrl = URL.createObjectURL(await hit.blob());
      urlCache.set(relPath, objUrl);
      return objUrl;
    }
  }

  const res = await davFetch(cfg, fu);
  if (!res.ok) return '';

  const plain = await tVaultCrypt(new Uint8Array(await res.arrayBuffer()), cfg.enc || '', false);
  const lower = relPath.toLowerCase();
  const mime = lower.endsWith('.png')
    ? 'image/png'
    : lower.endsWith('.webp')
      ? 'image/webp'
      : lower.endsWith('.gif')
        ? 'image/gif'
        : 'image/jpeg';
  const blob = new Blob([plain as BlobPart], { type: mime });
  if (cache) {
    await cache.put(fu, new Response(blob, { headers: { 'Content-Type': mime } }));
  }
  const objUrl = URL.createObjectURL(blob);
  urlCache.set(relPath, objUrl);
  return objUrl;
}

function parseDavList(xml: string, dirUrl: string): Array<{ name: string; isDir: boolean }> {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const reqPath = decodeURIComponent(new URL(dirUrl).pathname).replace(/\/+$/, '');
  const out: Array<{ name: string; isDir: boolean }> = [];
  const responses = doc.getElementsByTagNameNS('*', 'response');
  for (let i = 0; i < responses.length; i++) {
    const resp = responses[i];
    const h = resp.getElementsByTagNameNS('*', 'href')[0];
    if (!h) continue;
    let p = (h.textContent || '').trim();
    if (/^https?:/i.test(p)) p = new URL(p).pathname;
    const dec = decodeURIComponent(p).replace(/\/+$/, '');
    if (!dec || dec === reqPath) continue;
    const name = dec.split('/').pop();
    if (!name || name === '.nomedia') continue;
    const isDir = resp.getElementsByTagNameNS('*', 'collection').length > 0;
    out.push({ name, isDir });
  }
  return out;
}

export async function writeVaultBack(cfg: VaultConfig, entries: VaultEntry[]): Promise<void> {
  if (!koofrReady(cfg)) return;
  const remoteEntries = entries.filter((e) => !e.images.some((img) => img.startsWith('local:')));
  const payloadObj = {
    app: 'tensor-art-prompt-vault',
    version: 3,
    updatedAt: new Date().toISOString(),
    ...vaultMetaExtra,
    entries: remoteEntries,
  };
  const plain = new TextEncoder().encode(JSON.stringify(payloadObj, null, 2));
  const body = cfg.enc ? await tVaultCrypt(plain, cfg.enc, true) : plain;
  await davFetch(cfg, davBuildUrl(cfg, 'vault.json', false), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: body as BodyInit,
  });
}

export async function syncKoofrVault(
  cfg: VaultConfig,
  existingEntries: VaultEntry[]
): Promise<{ entries: VaultEntry[]; newCount: number }> {
  const res = await davFetch(cfg, davBuildUrl(cfg, 'vault.json', false));
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} saat membaca vault.json`);
  }

  const plain = await tVaultCrypt(new Uint8Array(await res.arrayBuffer()), cfg.enc || '', false);
  const parsed = JSON.parse(new TextDecoder().decode(plain)) as
    | VaultEntry[]
    | { entries?: VaultEntry[]; [key: string]: unknown };

  let incoming: VaultEntry[] = [];
  if (Array.isArray(parsed)) {
    incoming = parsed;
    vaultMetaExtra = {};
  } else {
    const { entries: list, ...rest } = parsed;
    vaultMetaExtra = rest;
    incoming = Array.isArray(list) ? list : [];
  }

  const localOnly = existingEntries.filter((e) =>
    e.images.some((img) => img.startsWith('local:'))
  );

  await idbClearEntries();
  const nextEntries: VaultEntry[] = [];

  for (const item of incoming) {
    if (!item || !item.id) continue;
    const normalized: VaultEntry = {
      ...item,
      mediaType: item.mediaType || detectAiHeuristic(item),
    };
    await idbPutEntry(normalized);
    nextEntries.push(normalized);
  }

  for (const localItem of localOnly) {
    await idbPutEntry(localItem);
    nextEntries.push(localItem);
  }

  const PXML =
    '<?xml version="1.0" encoding="utf-8"?><D:propfind xmlns:D="DAV:"><D:prop><D:resourcetype/></D:prop></D:propfind>';
  const tracked = new Set<string>();
  nextEntries.forEach((e) => (e.images || []).forEach((p) => tracked.add(p)));

  const newImgs: Array<{ relPath: string; name: string }> = [];

  async function walkDav(relDir: string): Promise<void> {
    const du = davBuildUrl(cfg, relDir, true);
    const pr = await davFetch(cfg, du, {
      method: 'PROPFIND',
      headers: { Depth: '1', 'Content-Type': 'application/xml' },
      body: PXML,
    });
    if (pr.status !== 200 && pr.status !== 207) return;
    for (const item of parseDavList(await pr.text(), du)) {
      const nextRel = relDir ? `${relDir}/${item.name}` : item.name;
      if (item.isDir) {
        await walkDav(nextRel);
      } else if (/\.(png|jpe?g|webp|gif)$/i.test(item.name) && !tracked.has(nextRel)) {
        newImgs.push({ relPath: nextRel, name: item.name });
      }
    }
  }

  await walkDav('images');

  for (const ni of newImgs) {
    const entry: VaultEntry = {
      id: 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      title: ni.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' '),
      prompt: '',
      images: [ni.relPath],
      mediaType: 'unknown',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    await idbPutEntry(entry);
    nextEntries.push(entry);
  }

  if (newImgs.length > 0) {
    await writeVaultBack(cfg, nextEntries);
  }

  return { entries: nextEntries, newCount: newImgs.length };
}
