import React, { useEffect, useState } from 'react';
import { KeyRound, Trash2, X } from 'lucide-react';
import type { VaultConfig } from '../types/vault';

interface SettingsModalProps {
  open: boolean;
  cfg: VaultConfig;
  onClose: () => void;
  onSaveAndSync: (nextCfg: VaultConfig) => Promise<void>;
  onClearCache: () => Promise<void>;
  onChangeMasterPassword: (newPwd: string) => Promise<void>;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  cfg,
  onClose,
  onSaveAndSync,
  onClearCache,
  onChangeMasterPassword,
}) => {
  const [worker, setWorker] = useState(cfg.worker || '');
  const [url, setUrl] = useState(cfg.url || 'https://app.koofr.net/dav/Koofr/PromptVault');
  const [user, setUser] = useState(cfg.user || '');
  const [pass, setPass] = useState(cfg.pass || '');
  const [enc, setEnc] = useState(cfg.enc || '');
  const [autoLock, setAutoLock] = useState(String(cfg.autoLock ?? 120000));
  const [blurOnHide, setBlurOnHide] = useState(cfg.blurOnHide !== false);

  const [showPwdForm, setShowPwdForm] = useState(false);
  const [newMasterPwd, setNewMasterPwd] = useState('');
  const [confirmMasterPwd, setConfirmMasterPwd] = useState('');
  const [pwdError, setPwdError] = useState('');

  useEffect(() => {
    if (!open) return;
    setWorker(cfg.worker || '');
    setUrl(cfg.url || 'https://app.koofr.net/dav/Koofr/PromptVault');
    setUser(cfg.user || '');
    setPass(cfg.pass || '');
    setEnc(cfg.enc || '');
    setAutoLock(String(cfg.autoLock ?? 120000));
    setBlurOnHide(cfg.blurOnHide !== false);
    setShowPwdForm(false);
    setNewMasterPwd('');
    setConfirmMasterPwd('');
    setPwdError('');
  }, [open, cfg]);

  if (!open) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveAndSync({
      worker: worker.trim().replace(/\/+$/, ''),
      url: url.trim().replace(/\/+$/, ''),
      user: user.trim(),
      pass,
      enc,
      autoLock: Number(autoLock),
      blurOnHide,
    });
  };

  const handleUpdateMaster = async () => {
    setPwdError('');
    if (newMasterPwd.length < 4) {
      setPwdError('Master Password minimal 4 karakter.');
      return;
    }
    if (newMasterPwd !== confirmMasterPwd) {
      setPwdError('Konfirmasi password tidak cocok.');
      return;
    }
    await onChangeMasterPassword(newMasterPwd);
    setShowPwdForm(false);
    setNewMasterPwd('');
    setConfirmMasterPwd('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#232738] bg-[#12141D] p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 border-b border-[#1E2231] pb-4">
          <div>
            <h2 className="font-display text-lg font-bold text-[#F4F4F6]">
              Pengaturan Koofr &amp; Keamanan
            </h2>
            <p className="mt-0.5 text-xs text-[#9499AD]">
              Semua kredensial dienkripsi AES-256 secara lokal menggunakan Master Password.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Pengaturan"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#232738] bg-[#171A26] text-[#9499AD] hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="mt-5 space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#CBD2E5]">
              URL Folder WebDAV Koofr
            </label>
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://app.koofr.net/dav/Koofr/PromptVault"
              className="w-full rounded-xl border border-[#232738] bg-[#0B0D14] px-3.5 py-2.5 text-sm text-[#F4F4F6] placeholder-[#5B6278] outline-none focus:border-[#E11D48]"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#CBD2E5]">
                Email Koofr
              </label>
              <input
                value={user}
                onChange={(e) => setUser(e.target.value)}
                placeholder="email@example.com"
                className="w-full rounded-xl border border-[#232738] bg-[#0B0D14] px-3.5 py-2.5 text-sm text-[#F4F4F6] placeholder-[#5B6278] outline-none focus:border-[#E11D48]"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#CBD2E5]">
                App Password WebDAV
              </label>
              <input
                type="password"
                value={pass}
                onChange={(e) => setPass(e.target.value)}
                placeholder="••••••••••••"
                className="w-full rounded-xl border border-[#232738] bg-[#0B0D14] px-3.5 py-2.5 text-sm text-[#F4F4F6] placeholder-[#5B6278] outline-none focus:border-[#E11D48]"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#CBD2E5]">
              Password Enkripsi File (TVAULT1)
            </label>
            <input
              type="password"
              value={enc}
              onChange={(e) => setEnc(e.target.value)}
              placeholder="Password untuk dekripsi/enkripsi .tvault"
              className="w-full rounded-xl border border-[#232738] bg-[#0B0D14] px-3.5 py-2.5 text-sm text-[#F4F4F6] placeholder-[#5B6278] outline-none focus:border-[#E11D48]"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#CBD2E5]">
              URL Cloudflare Worker Proxy (Opsional)
            </label>
            <input
              value={worker}
              onChange={(e) => setWorker(e.target.value)}
              placeholder="Kosongkan untuk menggunakan proxy server bawaan (/api/webdav)"
              className="w-full rounded-xl border border-[#232738] bg-[#0B0D14] px-3.5 py-2.5 text-sm text-[#F4F4F6] placeholder-[#5B6278] outline-none focus:border-[#E11D48]"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:items-center">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#CBD2E5]">
                Auto-Lock saat diam
              </label>
              <select
                value={autoLock}
                onChange={(e) => setAutoLock(e.target.value)}
                className="w-full rounded-xl border border-[#232738] bg-[#0B0D14] px-3.5 py-2.5 text-sm text-[#F4F4F6] outline-none focus:border-[#E11D48]"
              >
                <option value="120000">2 menit</option>
                <option value="300000">5 menit</option>
                <option value="0">Nonaktif</option>
              </select>
            </div>

            <label className="mt-2 flex cursor-pointer items-center gap-2.5 text-xs text-[#CBD2E5] sm:mt-5">
              <input
                type="checkbox"
                checked={blurOnHide}
                onChange={(e) => setBlurOnHide(e.target.checked)}
                className="h-4 w-4 accent-[#E11D48]"
              />
              Otomatis Blur saat pindah tab
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-[#1E2231] pt-4">
            <button
              type="submit"
              className="min-h-[42px] rounded-xl bg-[#E11D48] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#BE123C] cursor-pointer"
            >
              Simpan &amp; Sync
            </button>
            <button
              type="button"
              onClick={onClearCache}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#262B3D] bg-[#171A26] px-3.5 py-2 text-xs font-medium text-[#CBD2E5] transition-colors hover:text-white cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Hapus Cache Gambar
            </button>
            <button
              type="button"
              onClick={() => setShowPwdForm((v) => !v)}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#45232C] bg-[#221117] px-3.5 py-2 text-xs font-medium text-[#FB7185] transition-colors hover:bg-[#331620] cursor-pointer"
            >
              <KeyRound className="h-3.5 w-3.5" />
              Ganti Master Password
            </button>
          </div>
        </form>

        {showPwdForm && (
          <div className="mt-4 space-y-3 rounded-xl border border-[#262B3D] bg-[#0B0D14] p-4">
            <div className="text-xs font-semibold text-[#F4F4F6]">
              Perbarui Master Password Vault
            </div>
            <input
              type="password"
              value={newMasterPwd}
              onChange={(e) => setNewMasterPwd(e.target.value)}
              placeholder="Master Password baru (min. 4 karakter)"
              className="w-full rounded-lg border border-[#232738] bg-[#12141D] px-3 py-2 text-sm text-[#F4F4F6] outline-none focus:border-[#E11D48]"
            />
            <input
              type="password"
              value={confirmMasterPwd}
              onChange={(e) => setConfirmMasterPwd(e.target.value)}
              placeholder="Ulangi Master Password baru"
              className="w-full rounded-lg border border-[#232738] bg-[#12141D] px-3 py-2 text-sm text-[#F4F4F6] outline-none focus:border-[#E11D48]"
            />
            {pwdError && <p className="text-xs text-[#FB7185]">{pwdError}</p>}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleUpdateMaster}
                className="rounded-lg bg-[#E11D48] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#BE123C] cursor-pointer"
              >
                Simpan Password Baru
              </button>
              <button
                type="button"
                onClick={() => setShowPwdForm(false)}
                className="rounded-lg border border-[#232738] px-3.5 py-2 text-xs font-medium text-[#9499AD] hover:text-white cursor-pointer"
              >
                Batal
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
