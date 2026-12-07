import React, { useEffect, useState } from 'react';
import { Lock, ShieldCheck } from 'lucide-react';
import { deriveKey, encryptJsonWithMaster, hashCheck, decryptJsonWithMaster, bytesToBase64, base64ToBytes } from '../lib/crypto';
import type { VaultConfig } from '../types/vault';

interface LockScreenProps {
  onUnlock: (key: CryptoKey, cfg: VaultConfig) => void;
  onNotify: (msg: string) => void;
}

export const LockScreen: React.FC<LockScreenProps> = ({ onUnlock, onNotify }) => {
  const [hasExistingVault, setHasExistingVault] = useState<boolean>(() =>
    Boolean(localStorage.getItem('gv_pwd_hash'))
  );
  const [pwd1, setPwd1] = useState('');
  const [pwd2, setPwd2] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [lockoutLeftSec, setLockoutLeftSec] = useState(0);

  useEffect(() => {
    const syncLockout = () => {
      const waitUntil = Number(localStorage.getItem('gv_lockout') || 0);
      const diff = Math.ceil((waitUntil - Date.now()) / 1000);
      setLockoutLeftSec(diff > 0 ? diff : 0);
    };
    syncLockout();
    const id = window.setInterval(syncLockout, 1000);
    return () => window.clearInterval(id);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setErrorMsg('');

    if (!hasExistingVault) {
      if (pwd1.length < 4) {
        setErrorMsg('Master Password minimal 4 karakter.');
        return;
      }
      if (pwd1 !== pwd2) {
        setErrorMsg('Konfirmasi password tidak cocok.');
        return;
      }

      setBusy(true);
      try {
        const salt = crypto.getRandomValues(new Uint8Array(16));
        const saltB64 = bytesToBase64(salt);
        const hash = await hashCheck(pwd1, saltB64);
        const key = await deriveKey(pwd1, salt, 100000);
        const initialCfg: VaultConfig = {
          url: 'https://app.koofr.net/dav/Koofr/PromptVault',
          autoLock: 120000,
          blurOnHide: true,
        };
        localStorage.setItem('gv_pwd_salt', saltB64);
        localStorage.setItem('gv_pwd_hash', hash);
        localStorage.setItem('gv_vault_cfg', await encryptJsonWithMaster(initialCfg, key));
        setHasExistingVault(true);
        onNotify('Vault berhasil dibuat & dibuka');
        onUnlock(key, initialCfg);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Gagal membuat vault');
      } finally {
        setBusy(false);
      }
      return;
    }

    const waitUntil = Number(localStorage.getItem('gv_lockout') || 0);
    if (Date.now() < waitUntil) {
      const sec = Math.ceil((waitUntil - Date.now()) / 1000);
      setLockoutLeftSec(sec);
      setErrorMsg(`Tunggu ${sec} detik sebelum mencoba lagi.`);
      return;
    }

    setBusy(true);
    try {
      const savedHash = localStorage.getItem('gv_pwd_hash') || '';
      const saltB64 = localStorage.getItem('gv_pwd_salt') || '';
      const computedHash = await hashCheck(pwd1, saltB64);

      if (computedHash !== savedHash) {
        const fails = Number(localStorage.getItem('gv_fails') || 0) + 1;
        localStorage.setItem('gv_fails', String(fails));
        if (fails >= 5) {
          localStorage.setItem('gv_lockout', String(Date.now() + 30000));
          setLockoutLeftSec(30);
          setErrorMsg('Terlalu banyak percobaan salah. Tunggu 30 detik.');
        } else {
          setErrorMsg(`Password salah (${fails}/5)`);
        }
        setPwd1('');
        return;
      }

      localStorage.removeItem('gv_fails');
      localStorage.removeItem('gv_lockout');
      const salt = base64ToBytes(saltB64);
      const key = await deriveKey(pwd1, salt, 100000);
      const encCfg = localStorage.getItem('gv_vault_cfg');
      const cfg = encCfg ? await decryptJsonWithMaster<VaultConfig>(encCfg, key) : {};
      onUnlock(key, cfg);
    } catch {
      setErrorMsg('Gagal mendekripsi konfigurasi vault.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#090A0F] px-4 py-8">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(225,29,72,0.12),transparent_55%)]" />
      <form
        onSubmit={handleSubmit}
        className="relative w-full max-w-[390px] rounded-2xl border border-[#232738] bg-[#12141D] p-7 shadow-2xl"
      >
        <div className="mx-auto mb-5 flex h-13 w-13 items-center justify-center rounded-xl border border-[#2A2F44] bg-[#191D2B] text-[#FB7185]">
          {hasExistingVault ? <Lock className="h-6 w-6" /> : <ShieldCheck className="h-6 w-6" />}
        </div>

        <h1 className="text-center font-display text-xl font-bold tracking-tight text-[#F4F4F6]">
          {hasExistingVault ? 'Velvet Gallery Terkunci' : 'Buat Master Password'}
        </h1>
        <p className="mt-2 text-center text-sm leading-relaxed text-[#9499AD]">
          {hasExistingVault
            ? 'Masukkan Master Password untuk mendekripsi kredensial Koofr & isi galeri.'
            : 'Mengenkripsi kredensial Koofr dan vault lokal dengan AES-256 di perangkat ini (min. 4 karakter).'}
        </p>

        <div className="mt-6 space-y-3">
          <input
            type="password"
            value={pwd1}
            onChange={(e) => setPwd1(e.target.value)}
            placeholder="Master Password"
            autoComplete="off"
            autoFocus
            className="w-full rounded-xl border border-[#232738] bg-[#0B0D14] px-3.5 py-2.5 text-sm text-[#F4F4F6] placeholder-[#5B6278] outline-none transition-colors focus:border-[#E11D48]"
          />

          {!hasExistingVault && (
            <input
              type="password"
              value={pwd2}
              onChange={(e) => setPwd2(e.target.value)}
              placeholder="Ulangi Master Password"
              autoComplete="off"
              className="w-full rounded-xl border border-[#232738] bg-[#0B0D14] px-3.5 py-2.5 text-sm text-[#F4F4F6] placeholder-[#5B6278] outline-none transition-colors focus:border-[#E11D48]"
            />
          )}
        </div>

        <div className="mt-2 min-h-[20px] text-center text-xs font-medium text-[#FB7185]">
          {lockoutLeftSec > 0
            ? `Terkunci sementara — tunggu ${lockoutLeftSec} detik.`
            : errorMsg}
        </div>

        <button
          type="submit"
          disabled={busy || lockoutLeftSec > 0}
          className="mt-3 w-full min-h-[44px] rounded-xl bg-[#E11D48] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#BE123C] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
        >
          {busy ? 'Memproses...' : hasExistingVault ? 'Buka Vault' : 'Buat & Masuk'}
        </button>
      </form>
    </div>
  );
};
