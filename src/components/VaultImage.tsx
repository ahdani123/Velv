import React, { useEffect, useState } from 'react';
import { ImageOff } from 'lucide-react';
import { fetchDecryptedImageUrl } from '../lib/webdav';
import type { VaultConfig } from '../types/vault';

interface VaultImageProps {
  cfg: VaultConfig;
  relPath: string;
  alt: string;
  className?: string;
}

export const VaultImage: React.FC<VaultImageProps> = ({ cfg, relPath, alt, className = '' }) => {
  const [src, setSrc] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [failed, setFailed] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setFailed(false);

    fetchDecryptedImageUrl(cfg, relPath)
      .then((url) => {
        if (!active) return;
        if (url) {
          setSrc(url);
        } else {
          setFailed(true);
        }
      })
      .catch(() => {
        if (active) setFailed(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [cfg, relPath]);

  if (loading) {
    return (
      <div
        className={`flex h-full w-full items-center justify-center bg-[#0D0F17] text-xs text-[#6B728A] ${className}`}
      >
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-[#262B3D] border-t-[#E11D48]" />
      </div>
    );
  }

  if (failed || !src) {
    return (
      <div
        className={`flex h-full w-full flex-col items-center justify-center gap-2 bg-[#0D0F17] p-4 text-center text-[#6B728A] ${className}`}
      >
        <ImageOff className="h-6 w-6 opacity-60" />
        <span className="max-w-[180px] truncate text-xs">{alt || 'Media tidak tersedia'}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`vault-media-img transition-[filter,transform] duration-200 ${className}`}
    />
  );
};
