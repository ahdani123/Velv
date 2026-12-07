import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, LockKeyhole, Star, Trash2, X } from 'lucide-react';
import { detectAiHeuristic } from '../lib/webdav';
import { GENDER_LABELS, type GenderKey, type VaultConfig, type VaultEntry } from '../types/vault';
import { VaultImage } from './VaultImage';

interface LightboxModalProps {
  entry: VaultEntry | null;
  initialIdx: number;
  cfg: VaultConfig;
  onClose: () => void;
  onToggleFav: (id: string) => void;
  onToggleMediaType: (id: string) => void;
  onDownloadPlain: (id: string, idx: number) => void;
  onDownloadEncrypted: (id: string, idx: number) => void;
  onDeleteLocal?: (id: string) => void;
}

export const LightboxModal: React.FC<LightboxModalProps> = ({
  entry,
  initialIdx,
  cfg,
  onClose,
  onToggleFav,
  onToggleMediaType,
  onDownloadPlain,
  onDownloadEncrypted,
  onDeleteLocal,
}) => {
  const [idx, setIdx] = useState(initialIdx);

  useEffect(() => {
    setIdx(initialIdx);
  }, [entry?.id, initialIdx]);

  useEffect(() => {
    if (!entry) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft' && entry.images.length > 1) {
        setIdx((cur) => (cur - 1 + entry.images.length) % entry.images.length);
      }
      if (e.key === 'ArrowRight' && entry.images.length > 1) {
        setIdx((cur) => (cur + 1) % entry.images.length);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [entry, onClose]);

  if (!entry) return null;

  const imgs = entry.images || [];
  const safeIdx = Math.min(idx, Math.max(imgs.length - 1, 0));
  const mt = detectAiHeuristic(entry);
  const typeLabel = mt === 'real' ? 'Foto Asli' : 'Gambar AI';
  const genderLabel =
    entry.gender && entry.gender in GENDER_LABELS
      ? GENDER_LABELS[entry.gender as GenderKey]
      : null;
  const isLocal = imgs.some((p) => p.startsWith('local:'));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/88 p-4 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#232738] bg-[#12141D] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 border-b border-[#1E2231] px-5 py-3.5">
          <div className="min-w-0">
            <h3 className="truncate font-display text-base font-semibold text-[#F4F4F6]">
              {entry.title || 'Untitled'}
            </h3>
            <div className="mt-0.5 flex items-center gap-1.5 text-xs text-[#9499AD] tabular-nums">
              <span>{typeLabel}</span>
              {genderLabel && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{genderLabel}</span>
                </>
              )}
              {imgs.length > 1 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    {safeIdx + 1} / {imgs.length}
                  </span>
                </>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Lightbox"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#232738] bg-[#171A26] text-[#CBD2E5] transition-colors hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="relative flex min-h-[260px] flex-1 items-center justify-center overflow-hidden bg-[#06070B] p-3">
          <VaultImage
            cfg={cfg}
            relPath={imgs[safeIdx]}
            alt={entry.title || 'Preview'}
            className="max-h-[60vh] w-full rounded-lg object-contain"
          />

          {imgs.length > 1 && (
            <>
              <button
                type="button"
                onClick={() => setIdx((cur) => (cur - 1 + imgs.length) % imgs.length)}
                aria-label="Gambar sebelumnya"
                className="absolute left-3 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl bg-black/70 text-white backdrop-blur-sm hover:bg-black/90 cursor-pointer"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => setIdx((cur) => (cur + 1) % imgs.length)}
                aria-label="Gambar berikutnya"
                className="absolute right-3 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl bg-black/70 text-white backdrop-blur-sm hover:bg-black/90 cursor-pointer"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </>
          )}
        </div>

        <div className="space-y-3 border-t border-[#1E2231] p-4 sm:p-5">
          {entry.caption && (
            <p className="vault-media-caption text-sm leading-relaxed text-[#E4E7F2]">
              {entry.caption}
            </p>
          )}
          {entry.prompt && (
            <p className="vault-media-caption max-h-20 overflow-y-auto rounded-xl border border-[#1E2231] bg-[#0B0D14] p-3 font-mono text-xs leading-relaxed text-[#9499AD]">
              {entry.prompt}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onDownloadPlain(entry.id, safeIdx)}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#E11D48] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#BE123C] whitespace-nowrap cursor-pointer"
            >
              <Download className="h-4 w-4" />
              Download
            </button>

            <button
              type="button"
              onClick={() => onDownloadEncrypted(entry.id, safeIdx)}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-[#262B3D] bg-[#171A26] px-3.5 py-2 text-xs font-medium text-[#F4F4F6] transition-colors hover:border-[#E11D48]/50 whitespace-nowrap cursor-pointer"
            >
              <LockKeyhole className="h-4 w-4 text-[#FB7185]" />
              Download Tersembunyi (.tvault)
            </button>

            <button
              type="button"
              onClick={() => onToggleMediaType(entry.id)}
              className="inline-flex min-h-[42px] items-center rounded-xl border border-[#262B3D] bg-[#171A26] px-3.5 py-2 text-xs font-medium text-[#CBD2E5] transition-colors hover:text-white whitespace-nowrap cursor-pointer"
            >
              Status: {typeLabel}
            </button>

            <button
              type="button"
              onClick={() => onToggleFav(entry.id)}
              className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                entry.starred
                  ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                  : 'border-[#262B3D] bg-[#171A26] text-[#CBD2E5] hover:text-white'
              }`}
            >
              <Star className="h-4 w-4" fill={entry.starred ? 'currentColor' : 'none'} />
              {entry.starred ? 'Favorit' : 'Tandai Favorit'}
            </button>

            {isLocal && onDeleteLocal && (
              <button
                type="button"
                onClick={() => onDeleteLocal(entry.id)}
                className="ml-auto inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#45232C] bg-[#221117] px-3.5 py-2 text-xs font-medium text-[#FB7185] transition-colors hover:bg-[#331620] whitespace-nowrap cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
                Hapus Lokal
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
