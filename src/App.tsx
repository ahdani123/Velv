import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Eye,
  EyeOff,
  FolderUp,
  Grid,
  Lock,
  RefreshCw,
  Search,
  Settings,
  Smartphone,
  Sparkles,
  Star,
} from 'lucide-react';
import { GalleryFeed } from './components/GalleryFeed';
import { GalleryGrid } from './components/GalleryGrid';
import { LightboxModal } from './components/LightboxModal';
import { LockScreen } from './components/LockScreen';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { PromptPasswordModal } from './components/PromptPasswordModal';
import { SettingsModal } from './components/SettingsModal';
import {
  bytesToBase64,
  deriveKey,
  encryptJsonWithMaster,
  hashCheck,
  isTVaultEncrypted,
  tVaultCrypt,
} from './lib/crypto';
import {
  idbAllEntries,
  idbDeleteEntry,
  idbDeleteLocalBlob,
  idbPutEntry,
  idbPutLocalBlob,
  openVaultDB,
} from './lib/db';
import {
  clearImageCacheStorage,
  detectAiHeuristic,
  fetchDecryptedImageUrl,
  koofrReady,
  revokeAllObjectUrls,
  syncKoofrVault,
  writeVaultBack,
} from './lib/webdav';
import {
  GENDER_LABELS,
  type AiFilter,
  type GenderKey,
  type VaultConfig,
  type VaultEntry,
  type ViewMode,
} from './types/vault';

export default function App() {
  const [masterKey, setMasterKey] = useState<CryptoKey | null>(null);
  const [cfg, setCfg] = useState<VaultConfig>({});
  const [entries, setEntries] = useState<VaultEntry[]>([]);

  const [viewMode, setViewMode] = useState<ViewMode>(
    () => (localStorage.getItem('gv_mode') as ViewMode) || 'feed'
  );
  const [aiFilter, setAiFilter] = useState<AiFilter>('all');
  const [genderFilter, setGenderFilter] = useState<string>('');
  const [favOnly, setFavOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isBlurred, setIsBlurred] = useState(false);

  const [syncing, setSyncing] = useState(false);
  const [classifying, setClassifying] = useState(false);
  const [cloudConnected, setCloudConnected] = useState(false);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [lightboxState, setLightboxState] = useState<{ id: string; idx: number } | null>(null);
  const [pwdPrompt, setPwdPrompt] = useState<{
    title: string;
    description: string;
    submitLabel: string;
    resolve: (pwd: string | null) => void;
  } | null>(null);

  const [toastMsg, setToastMsg] = useState('');
  const toastTimerRef = useRef<number | null>(null);
  const idleTimerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const notify = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(''), 2800);
  }, []);

  const askPassword = useCallback(
    (title: string, description: string, submitLabel: string): Promise<string | null> => {
      return new Promise((resolve) => {
        setPwdPrompt({ title, description, submitLabel, resolve });
      });
    },
    []
  );

  const lockVault = useCallback(() => {
    setMasterKey(null);
    setCfg({});
    setEntries([]);
    setLightboxState(null);
    setSettingsOpen(false);
    setCloudConnected(false);
    revokeAllObjectUrls();
  }, []);

  useEffect(() => {
    if (!masterKey) return;
    const ms = Number(cfg.autoLock ?? 120000);
    if (ms <= 0) return;

    const resetIdle = () => {
      if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = window.setTimeout(() => {
        lockVault();
      }, ms);
    };

    resetIdle();
    const events: Array<keyof WindowEventMap> = ['click', 'touchstart', 'keydown', 'scroll'];
    events.forEach((ev) => window.addEventListener(ev, resetIdle, { passive: true }));
    return () => {
      if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
      events.forEach((ev) => window.removeEventListener(ev, resetIdle));
    };
  }, [masterKey, cfg.autoLock, lockVault]);

  useEffect(() => {
    if (!masterKey) return;
    const onVisibility = () => {
      if (document.hidden && cfg.blurOnHide !== false) {
        setIsBlurred(true);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [masterKey, cfg.blurOnHide]);

  const runSync = useCallback(
    async (activeCfg: VaultConfig, currentEntries: VaultEntry[], quiet = false) => {
      if (!koofrReady(activeCfg)) {
        if (!quiet) setSettingsOpen(true);
        return;
      }
      setSyncing(true);
      try {
        const result = await syncKoofrVault(activeCfg, currentEntries);
        setEntries(result.entries);
        setCloudConnected(true);
        if (!quiet) {
          notify(
            `Sync selesai · ${result.entries.length} kartu${
              result.newCount ? ` (+${result.newCount} baru)` : ''
            }`
          );
        }
      } catch (err) {
        setCloudConnected(false);
        if (!quiet) {
          const msg = err instanceof Error ? err.message : 'Sync gagal';
          notify(`Sync gagal: ${msg}`);
        }
      } finally {
        setSyncing(false);
      }
    },
    [notify]
  );

  const handleUnlock = useCallback(
    async (key: CryptoKey, loadedCfg: VaultConfig) => {
      setMasterKey(key);
      setCfg(loadedCfg);
      await openVaultDB();
      const stored = await idbAllEntries();
      setEntries(stored);
      if (koofrReady(loadedCfg)) {
        runSync(loadedCfg, stored, true);
      }
    },
    [runSync]
  );

  const handleSaveSettings = async (nextCfg: VaultConfig) => {
    if (!masterKey) return;
    setCfg(nextCfg);
    localStorage.setItem('gv_vault_cfg', await encryptJsonWithMaster(nextCfg, masterKey));
    setSettingsOpen(false);
    await runSync(nextCfg, entries, false);
  };

  const handleClearCache = async () => {
    await clearImageCacheStorage();
    notify('Cache gambar dibersihkan');
  };

  const handleChangeMasterPassword = async (newPwd: string) => {
    if (!masterKey) return;
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const saltB64 = bytesToBase64(salt);
    const hash = await hashCheck(newPwd, saltB64);
    const nextKey = await deriveKey(newPwd, salt, 100000);
    localStorage.setItem('gv_pwd_salt', saltB64);
    localStorage.setItem('gv_pwd_hash', hash);
    localStorage.setItem('gv_vault_cfg', await encryptJsonWithMaster(cfg, nextKey));
    setMasterKey(nextKey);
    notify('Master Password diperbarui');
  };

  const handleToggleFav = async (id: string) => {
    const target = entries.find((x) => x.id === id);
    if (!target) return;
    const updated: VaultEntry = {
      ...target,
      starred: !target.starred,
      updatedAt: Date.now(),
    };
    await idbPutEntry(updated);
    const next = entries.map((x) => (x.id === id ? updated : x));
    setEntries(next);
    if (koofrReady(cfg)) {
      await writeVaultBack(cfg, next).catch(() => {});
    }
  };

  const handleToggleMediaType = async (id: string) => {
    const target = entries.find((x) => x.id === id);
    if (!target) return;
    const cur = detectAiHeuristic(target);
    const nextType = cur === 'real' ? 'ai' : 'real';
    const updated: VaultEntry = {
      ...target,
      mediaType: nextType,
      updatedAt: Date.now(),
    };
    await idbPutEntry(updated);
    const next = entries.map((x) => (x.id === id ? updated : x));
    setEntries(next);
    if (koofrReady(cfg)) {
      await writeVaultBack(cfg, next).catch(() => {});
    }
    notify(nextType === 'real' ? 'Ditandai: Foto Asli' : 'Ditandai: Gambar AI');
  };

  const handleDeleteLocal = async (id: string) => {
    const target = entries.find((x) => x.id === id);
    if (!target) return;
    for (const imgPath of target.images || []) {
      if (imgPath.startsWith('local:')) {
        await idbDeleteLocalBlob(imgPath);
      }
    }
    await idbDeleteEntry(id);
    setEntries((prev) => prev.filter((x) => x.id !== id));
    setLightboxState(null);
    notify('Item lokal dihapus dari vault');
  };

  const handleDownloadPlain = async (id: string, idx: number) => {
    const entry = entries.find((x) => x.id === id);
    const relPath = entry?.images?.[idx];
    if (!entry || !relPath) return;
    const src = await fetchDecryptedImageUrl(cfg, relPath);
    if (!src) {
      notify('Gambar belum tersedia');
      return;
    }
    const cleanName = relPath.replace(/^local:/, '').split('/').pop() || `${entry.title || 'image'}.png`;
    const a = document.createElement('a');
    a.href = src;
    a.download = cleanName;
    a.click();
    notify('Gambar berhasil diunduh');
  };

  const handleDownloadEncrypted = async (id: string, idx: number) => {
    const entry = entries.find((x) => x.id === id);
    const relPath = entry?.images?.[idx];
    if (!entry || !relPath) return;
    const src = await fetchDecryptedImageUrl(cfg, relPath);
    if (!src) {
      notify('Gambar belum tersedia');
      return;
    }

    let pass = cfg.enc || '';
    if (!pass) {
      const entered = await askPassword(
        'Kunci File Tersembunyi',
        'Masukkan password untuk mengenkripsi file .tvault agar tidak terbaca oleh galeri sistem.',
        'Enkripsi & Simpan'
      );
      if (!entered) return;
      pass = entered;
    }

    const blob = await (await fetch(src)).blob();
    const plain = new Uint8Array(await blob.arrayBuffer());
    const encrypted = await tVaultCrypt(plain, pass, true);
    const url = URL.createObjectURL(
      new Blob([encrypted as BlobPart], { type: 'application/octet-stream' })
    );
    const baseName = relPath.replace(/^local:/, '').split('/').pop() || 'secret.png';
    const a = document.createElement('a');
    a.href = url;
    a.download = `${baseName}.tvault`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    notify('File terenkripsi (.tvault) disimpan');
  };

  const handleClassifyWithGemini = async () => {
    const targets = entries.filter(
      (e) => e.images?.length && detectAiHeuristic(e) === 'unknown'
    );
    if (!targets.length) {
      notify('Semua kartu sudah terklasifikasi (AI / Asli)');
      return;
    }

    setClassifying(true);
    let done = 0;
    const updatedList = [...entries];

    try {
      for (const entry of targets) {
        const src = await fetchDecryptedImageUrl(cfg, entry.images[0]);
        if (!src) continue;
        const blob = await (await fetch(src)).blob();
        const bytes = new Uint8Array(await blob.arrayBuffer());
        const imageBase64 = bytesToBase64(bytes);

        const res = await fetch('/api/classify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageBase64,
            mimeType: blob.type || 'image/jpeg',
          }),
        });

        if (!res.ok) {
          const errBody = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errBody.error || `HTTP ${res.status}`);
        }

        const data = (await res.json()) as { classification?: string };
        const mediaType = data.classification === 'real' ? 'real' : 'ai';

        const idx = updatedList.findIndex((x) => x.id === entry.id);
        if (idx >= 0) {
          const nextEntry: VaultEntry = {
            ...updatedList[idx],
            mediaType,
            updatedAt: Date.now(),
          };
          updatedList[idx] = nextEntry;
          await idbPutEntry(nextEntry);
          done++;
        }
      }

      setEntries(updatedList);
      if (koofrReady(cfg) && done > 0) {
        await writeVaultBack(cfg, updatedList).catch(() => {});
      }
      notify(`Klasifikasi selesai: ${done} gambar diperiksa`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Klasifikasi gagal';
      notify(`Gagal klasifikasi: ${msg}`);
    } finally {
      setClassifying(false);
    }
  };

  const handleImportLocalFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    let importedCount = 0;
    const added: VaultEntry[] = [];

    for (const file of Array.from(fileList)) {
      try {
        const rawBytes = new Uint8Array(await file.arrayBuffer());
        let finalBytes: Uint8Array = rawBytes;
        let cleanName = file.name;

        if (isTVaultEncrypted(rawBytes) || file.name.toLowerCase().endsWith('.tvault')) {
          let pass = cfg.enc || '';
          if (!pass) {
            const entered = await askPassword(
              `Buka File ${file.name}`,
              'Masukkan password enkripsi TVAULT1 untuk mendekripsi file ini ke vault lokal.',
              'Dekripsi & Impor'
            );
            if (!entered) continue;
            pass = entered;
          }
          finalBytes = await tVaultCrypt(rawBytes, pass, false);
          cleanName = cleanName.replace(/\.tvault$/i, '');
        }

        const lower = cleanName.toLowerCase();
        const mime = lower.endsWith('.png')
          ? 'image/png'
          : lower.endsWith('.webp')
            ? 'image/webp'
            : lower.endsWith('.gif')
              ? 'image/gif'
              : 'image/jpeg';

        const blob = new Blob([finalBytes as BlobPart], { type: mime });
        const id = 'loc_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
        const relPath = `local:${id}/${cleanName}`;

        await idbPutLocalBlob(relPath, blob);

        const entry: VaultEntry = {
          id,
          title: cleanName.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' '),
          images: [relPath],
          mediaType: 'unknown',
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        await idbPutEntry(entry);
        added.push(entry);
        importedCount++;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal impor file';
        notify(`${file.name}: ${msg}`);
      }
    }

    if (added.length > 0) {
      setEntries((prev) => [...added, ...prev]);
      notify(`${importedCount} media diimpor ke vault lokal`);
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const genderCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    Object.keys(GENDER_LABELS).forEach((k) => {
      counts[k] = 0;
    });
    entries.forEach((e) => {
      if (e.gender && e.gender in counts) counts[e.gender]++;
    });
    return counts;
  }, [entries]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries
      .filter((e) => {
        if (!e.images || e.images.length === 0) return false;
        if (favOnly && !e.starred) return false;
        const mt = detectAiHeuristic(e);
        if (aiFilter === 'ai' && mt !== 'ai' && mt !== 'unknown') return false;
        if (aiFilter === 'real' && mt !== 'real') return false;
        if (genderFilter && e.gender !== genderFilter) return false;
        if (q && !(e.title + ' ' + (e.caption || '') + ' ' + (e.prompt || '')).toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }, [entries, favOnly, aiFilter, genderFilter, searchQuery]);

  const activeLightboxEntry = useMemo(
    () => (lightboxState ? entries.find((e) => e.id === lightboxState.id) || null : null),
    [lightboxState, entries]
  );

  const switchViewMode = (mode: ViewMode) => {
    setViewMode(mode);
    localStorage.setItem('gv_mode', mode);
  };

  return (
    <div className={`min-h-screen bg-[#090A0F] text-[#F4F4F6] ${isBlurred ? 'privacy-blur-active' : ''}`}>
      {!masterKey ? (
        <LockScreen onUnlock={handleUnlock} onNotify={notify} />
      ) : (
        <>
          <header className="sticky top-0 z-40 h-14 border-b border-[#1A1D2A] bg-[#090A0F]/90 backdrop-blur-md">
            <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-4 px-4 sm:gap-8 sm:px-6">
              <span className="font-display text-base font-bold tracking-tight text-[#F4F4F6] whitespace-nowrap shrink-0">
                Velvet Gallery
              </span>

              <nav className="flex items-center gap-4 text-xs font-medium text-[#9499AD] sm:gap-6 sm:text-sm">
                <button
                  type="button"
                  onClick={() => switchViewMode('feed')}
                  className={`inline-flex items-center gap-1.5 py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    viewMode === 'feed'
                      ? 'text-[#F4F4F6] underline decoration-[#E11D48] decoration-2 underline-offset-8'
                      : 'hover:text-[#F4F4F6]'
                  }`}
                >
                  <Smartphone className="h-3.5 w-3.5" />
                  Feed
                </button>
                <button
                  type="button"
                  onClick={() => switchViewMode('grid')}
                  className={`inline-flex items-center gap-1.5 py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    viewMode === 'grid'
                      ? 'text-[#F4F4F6] underline decoration-[#E11D48] decoration-2 underline-offset-8'
                      : 'hover:text-[#F4F4F6]'
                  }`}
                >
                  <Grid className="h-3.5 w-3.5" />
                  Grid
                </button>
                <button
                  type="button"
                  onClick={() => runSync(cfg, entries, false)}
                  disabled={syncing}
                  className="inline-flex items-center gap-1.5 py-1 transition-colors hover:text-[#F4F4F6] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin text-[#FB7185]' : ''}`} />
                  {syncing ? 'Sync...' : 'Sync'}
                </button>
                <button
                  type="button"
                  onClick={() => setSettingsOpen(true)}
                  className="inline-flex items-center gap-1.5 py-1 transition-colors hover:text-[#F4F4F6] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Settings className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Pengaturan</span>
                </button>
              </nav>

              <div className="flex items-center gap-2 shrink-0">
                <PWAInstallButton />
                <button
                  type="button"
                  onClick={lockVault}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#E11D48] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#BE123C] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Lock className="h-3.5 w-3.5" />
                  <span>Kunci</span>
                </button>
              </div>
            </div>
          </header>

          <main className="mx-auto max-w-6xl px-4 pb-20 pt-5 sm:px-6">
            <section className="mb-6 space-y-3 border-b border-[#1A1D2A] pb-5">
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative min-w-[200px] flex-1">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B728A]" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari caption, judul, atau prompt..."
                    className="min-h-[42px] w-full rounded-xl border border-[#232738] bg-[#12141D] pl-10 pr-3.5 text-sm text-[#F4F4F6] placeholder-[#6B728A] outline-none transition-colors focus:border-[#E11D48]"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setIsBlurred((v) => !v)}
                  className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border px-3.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isBlurred
                      ? 'border-[#E11D48]/60 bg-[#E11D48]/15 text-[#FDA4AF]'
                      : 'border-[#232738] bg-[#12141D] text-[#CBD2E5] hover:border-[#373E57]'
                  }`}
                >
                  {isBlurred ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  {isBlurred ? 'Blur Aktif' : 'Blur'}
                </button>

                <button
                  type="button"
                  onClick={handleClassifyWithGemini}
                  disabled={classifying}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#232738] bg-[#12141D] px-3.5 text-xs font-medium text-[#CBD2E5] transition-colors hover:border-[#373E57] hover:text-white disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Sparkles className="h-4 w-4 text-[#FB7185]" />
                  {classifying ? 'Memeriksa...' : 'Cek Asli/AI'}
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#232738] bg-[#12141D] px-3.5 text-xs font-medium text-[#CBD2E5] transition-colors hover:border-[#373E57] hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <FolderUp className="h-4 w-4 text-[#9499AD]" />
                  Impor File
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept="image/*,.tvault"
                  className="hidden"
                  onChange={(e) => handleImportLocalFiles(e.target.files)}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1 rounded-xl border border-[#1E2231] bg-[#12141D] p-1">
                  {(
                    [
                      ['all', 'Semua'],
                      ['ai', 'Gambar AI'],
                      ['real', 'Foto Asli'],
                    ] as Array<[AiFilter, string]>
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setAiFilter(val)}
                      className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        aiFilter === val
                          ? 'bg-[#E11D48] text-white'
                          : 'text-[#9499AD] hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setFavOnly((v) => !v)}
                    className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      favOnly
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'text-[#9499AD] hover:text-white'
                    }`}
                  >
                    <Star className="h-3.5 w-3.5" fill={favOnly ? 'currentColor' : 'none'} />
                    Favorit
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs text-[#9499AD] tabular-nums">
                  <span>{filteredEntries.length} ditampilkan</span>
                  <span aria-hidden="true">·</span>
                  <span>{cloudConnected ? 'Koofr Tersambung' : 'Vault Lokal'}</span>
                </div>
              </div>

              {Object.values(genderCounts).some((c) => c > 0) && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setGenderFilter('')}
                    className={`min-h-[34px] rounded-lg border px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      genderFilter === ''
                        ? 'border-[#E11D48] bg-[#E11D48]/15 text-white'
                        : 'border-[#232738] bg-[#12141D] text-[#9499AD] hover:text-white'
                    }`}
                  >
                    Semua ({entries.length})
                  </button>
                  {(Object.entries(GENDER_LABELS) as Array<[GenderKey, string]>)
                    .filter(([k]) => genderCounts[k] > 0)
                    .map(([k, lbl]) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setGenderFilter(k)}
                        className={`min-h-[34px] rounded-lg border px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          genderFilter === k
                            ? 'border-[#E11D48] bg-[#E11D48]/15 text-white'
                            : 'border-[#232738] bg-[#12141D] text-[#9499AD] hover:text-white'
                        }`}
                      >
                        {lbl} ({genderCounts[k]})
                      </button>
                    ))}
                </div>
              )}
            </section>

            {filteredEntries.length === 0 ? (
              <div className="mx-auto max-w-xl rounded-2xl border border-dashed border-[#262B3D] bg-[#12141D]/60 px-6 py-16 text-center">
                <h2 className="font-display text-lg font-semibold text-[#F4F4F6]">
                  {entries.length === 0 ? 'Vault Masih Kosong' : 'Tidak Ada Hasil yang Cocok'}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-[#9499AD]">
                  {entries.length === 0
                    ? 'Sambungkan folder Koofr WebDAV di Pengaturan lalu tekan Sync, atau impor gambar / file terenkripsi (.tvault) langsung dari perangkat kamu.'
                    : 'Coba ubah kata kunci pencarian atau filter AI / Foto Asli di atas.'}
                </p>
                {entries.length === 0 && (
                  <div className="mt-6 flex flex-wrap justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => setSettingsOpen(true)}
                      className="min-h-[42px] rounded-xl bg-[#E11D48] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#BE123C] cursor-pointer"
                    >
                      Buka Pengaturan Koofr
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="min-h-[42px] rounded-xl border border-[#262B3D] bg-[#171A26] px-4 py-2 text-xs font-medium text-[#F4F4F6] transition-colors hover:border-[#3A425E] cursor-pointer"
                    >
                      Impor Gambar / .tvault
                    </button>
                  </div>
                )}
              </div>
            ) : viewMode === 'feed' ? (
              <GalleryFeed
                entries={filteredEntries}
                cfg={cfg}
                onToggleFav={handleToggleFav}
                onToggleMediaType={handleToggleMediaType}
                onDownloadPlain={handleDownloadPlain}
                onDownloadEncrypted={handleDownloadEncrypted}
                onOpenLightbox={(id, idx) => setLightboxState({ id, idx })}
              />
            ) : (
              <GalleryGrid
                entries={filteredEntries}
                cfg={cfg}
                onToggleFav={handleToggleFav}
                onOpenLightbox={(id, idx) => setLightboxState({ id, idx })}
              />
            )}
          </main>

          <LightboxModal
            entry={activeLightboxEntry}
            initialIdx={lightboxState?.idx ?? 0}
            cfg={cfg}
            onClose={() => setLightboxState(null)}
            onToggleFav={handleToggleFav}
            onToggleMediaType={handleToggleMediaType}
            onDownloadPlain={handleDownloadPlain}
            onDownloadEncrypted={handleDownloadEncrypted}
            onDeleteLocal={handleDeleteLocal}
          />

          <SettingsModal
            open={settingsOpen}
            cfg={cfg}
            onClose={() => setSettingsOpen(false)}
            onSaveAndSync={handleSaveSettings}
            onClearCache={handleClearCache}
            onChangeMasterPassword={handleChangeMasterPassword}
          />

          <PromptPasswordModal
            open={Boolean(pwdPrompt)}
            title={pwdPrompt?.title || ''}
            description={pwdPrompt?.description || ''}
            submitLabel={pwdPrompt?.submitLabel || 'Lanjutkan'}
            onCancel={() => {
              pwdPrompt?.resolve(null);
              setPwdPrompt(null);
            }}
            onSubmit={(pwd) => {
              pwdPrompt?.resolve(pwd);
              setPwdPrompt(null);
            }}
          />

          <OfflineIndicator />
        </>
      )}

      {toastMsg && (
        <div className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-xl border border-[#2B3146] bg-[#171A26] px-4 py-2.5 text-xs font-semibold text-[#F4F4F6] shadow-2xl">
          {toastMsg}
        </div>
      )}
    </div>
  );
}
