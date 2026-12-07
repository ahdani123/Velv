import React from 'react';
import { Layers, Star } from 'lucide-react';
import { detectAiHeuristic } from '../lib/webdav';
import type { VaultConfig, VaultEntry } from '../types/vault';
import { VaultImage } from './VaultImage';

interface GalleryGridProps {
  entries: VaultEntry[];
  cfg: VaultConfig;
  onToggleFav: (id: string) => void;
  onOpenLightbox: (id: string, idx: number) => void;
}

export const GalleryGrid: React.FC<GalleryGridProps> = ({
  entries,
  cfg,
  onToggleFav,
  onOpenLightbox,
}) => {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
      {entries.map((entry) => {
        const imgs = entry.images || [];
        const mt = detectAiHeuristic(entry);
        const typeLabel = mt === 'real' ? 'Foto Asli' : 'Gambar AI';

        return (
          <div
            key={entry.id}
            role="button"
            tabIndex={0}
            onClick={() => onOpenLightbox(entry.id, 0)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onOpenLightbox(entry.id, 0);
              }
            }}
            className="group relative aspect-square overflow-hidden rounded-2xl border border-[#1E2231] bg-[#12141D] text-left transition-colors hover:border-[#343B54] focus-visible:outline-2 focus-visible:outline-[#E11D48] cursor-pointer"
          >
            <VaultImage
              cfg={cfg}
              relPath={imgs[0]}
              alt={entry.title || 'Media'}
              className="h-full w-full object-cover"
            />

            <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent px-3 pb-2.5 pt-10">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#CBD2E5]">
                <span>{typeLabel}</span>
                {imgs.length > 1 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Layers className="h-3 w-3" />
                      {imgs.length}
                    </span>
                  </>
                )}
              </div>
              {entry.caption ? (
                <p className="vault-media-caption mt-0.5 line-clamp-2 text-xs leading-snug text-[#F4F4F6]">
                  {entry.caption}
                </p>
              ) : (
                <p className="mt-0.5 truncate text-xs font-medium text-[#F4F4F6]">
                  {entry.title || 'Untitled'}
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleFav(entry.id);
              }}
              aria-label={entry.starred ? 'Hapus dari favorit' : 'Tambah ke favorit'}
              className={`absolute right-1.5 top-1.5 flex h-11 w-11 items-center justify-center rounded-xl transition-colors cursor-pointer ${
                entry.starred
                  ? 'bg-black/70 text-amber-400'
                  : 'bg-black/45 text-white/75 opacity-85 hover:bg-black/75 hover:text-white group-hover:opacity-100'
              }`}
            >
              <Star className="h-4 w-4" fill={entry.starred ? 'currentColor' : 'none'} />
            </button>
          </div>
        );
      })}
    </div>
  );
};
