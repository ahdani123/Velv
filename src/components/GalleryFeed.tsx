import React, { useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Info, LockKeyhole, Star } from 'lucide-react';
import { detectAiHeuristic } from '../lib/webdav';
import { GENDER_LABELS, type GenderKey, type VaultConfig, type VaultEntry } from '../types/vault';
import { VaultImage } from './VaultImage';

interface GalleryFeedProps {
  entries: VaultEntry[];
  cfg: VaultConfig;
  onToggleFav: (id: string) => void;
  onToggleMediaType: (id: string) => void;
  onDownloadPlain: (id: string, idx: number) => void;
  onDownloadEncrypted: (id: string, idx: number) => void;
  onOpenLightbox: (id: string, idx: number) => void;
}

export const GalleryFeed: React.FC<GalleryFeedProps> = ({
  entries,
  cfg,
  onToggleFav,
  onToggleMediaType,
  onDownloadPlain,
  onDownloadEncrypted,
  onOpenLightbox,
}) => {
  const [slideMap, setSlideMap] = useState<Record<string, number>>({});

  const stepSlide = (id: string, total: number, delta: number) => {
    setSlideMap((prev) => {
      const cur = prev[id] || 0;
      return { ...prev, [id]: (cur + delta + total) % total };
    });
  };

  return (
    <div className="mx-auto flex max-w-[560px] flex-col gap-6">
      {entries.map((entry) => {
        const imgs = entry.images || [];
        const idx = Math.min(slideMap[entry.id] || 0, Math.max(imgs.length - 1, 0));
        const mt = detectAiHeuristic(entry);
        const typeLabel = mt === 'real' ? 'Foto Asli' : 'Gambar AI';
        const genderLabel =
          entry.gender && entry.gender in GENDER_LABELS
            ? GENDER_LABELS[entry.gender as GenderKey]
            : null;
        const dateStr = new Date(entry.createdAt || Date.now()).toLocaleDateString('id-ID', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        });

        return (
          <article
            key={entry.id}
            className="overflow-hidden rounded-2xl border border-[#1E2231] bg-[#12141D]"
          >
            <header className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <h2 className="truncate font-display text-sm font-semibold text-[#F4F4F6]">
                  {entry.title || 'Untitled'}
                </h2>
                <div className="mt-0.5 flex items-center gap-1.5 text-xs text-[#9499AD] tabular-nums">
                  <span>{typeLabel}</span>
                  {genderLabel && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{genderLabel}</span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span>{dateStr}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onToggleFav(entry.id)}
                aria-label={entry.starred ? 'Hapus dari favorit' : 'Tambah ke favorit'}
                className={`flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border transition-colors cursor-pointer ${
                  entry.starred
                    ? 'border-amber-500/40 bg-amber-500/10 text-amber-400'
                    : 'border-[#232738] bg-[#171A26] text-[#9499AD] hover:text-white'
                }`}
              >
                <Star className="h-4 w-4" fill={entry.starred ? 'currentColor' : 'none'} />
              </button>
            </header>

            <div className="relative flex min-h-[280px] items-center justify-center overflow-hidden bg-[#06070B]">
              <button
                type="button"
                onClick={() => onOpenLightbox(entry.id, idx)}
                className="block w-full cursor-pointer"
              >
                <VaultImage
                  cfg={cfg}
                  relPath={imgs[idx]}
                  alt={entry.title || 'Media vault'}
                  className="mx-auto max-h-[74vh] w-full object-contain"
                />
              </button>

              {imgs.length > 1 && (
                <>
                  <span className="pointer-events-none absolute top-3 right-3 rounded-md bg-black/75 px-2.5 py-1 font-mono text-[11px] font-medium text-white tabular-nums">
                    {idx + 1}/{imgs.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => stepSlide(entry.id, imgs.length, -1)}
                    aria-label="Sebelumnya"
                    className="absolute left-2.5 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl bg-black/65 text-white backdrop-blur-sm transition hover:bg-black/85 cursor-pointer"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => stepSlide(entry.id, imgs.length, 1)}
                    aria-label="Berikutnya"
                    className="absolute right-2.5 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl bg-black/65 text-white backdrop-blur-sm transition hover:bg-black/85 cursor-pointer"
                  >
                    <ChevronRight className="h-5 w-5" />
                  </button>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#1C2030] px-3 py-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onDownloadPlain(entry.id, idx)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#232738] bg-[#171A26] px-3 py-1.5 text-xs font-medium text-[#F4F4F6] transition-colors hover:border-[#373E57] whitespace-nowrap cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5 text-[#9499AD]" />
                  Simpan
                </button>
                <button
                  type="button"
                  onClick={() => onDownloadEncrypted(entry.id, idx)}
                  title="Simpan terenkripsi (.tvault) agar tersembunyi dari galeri sistem"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#232738] bg-[#171A26] px-3 py-1.5 text-xs font-medium text-[#F4F4F6] transition-colors hover:border-[#E11D48]/50 whitespace-nowrap cursor-pointer"
                >
                  <LockKeyhole className="h-3.5 w-3.5 text-[#FB7185]" />
                  Tersembunyi (.tvault)
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onToggleMediaType(entry.id)}
                  className="inline-flex min-h-[40px] items-center rounded-lg border border-[#232738] bg-[#171A26] px-3 py-1.5 text-xs font-medium text-[#9499AD] transition-colors hover:text-white whitespace-nowrap cursor-pointer"
                >
                  {typeLabel}
                </button>
                <button
                  type="button"
                  onClick={() => onOpenLightbox(entry.id, idx)}
                  aria-label="Detail & Lightbox"
                  className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-[#232738] bg-[#171A26] text-[#9499AD] transition-colors hover:text-white cursor-pointer"
                >
                  <Info className="h-4 w-4" />
                </button>
              </div>
            </div>

            {entry.caption && (
              <div className="vault-media-caption px-4 pb-4 text-sm leading-relaxed text-[#D8DCE9]">
                {entry.caption}
              </div>
            )}
          </article>
        );
      })}
    </div>
  );
};
