import React, { useState } from 'react';
import { LockKeyhole, X } from 'lucide-react';

interface PromptPasswordModalProps {
  open: boolean;
  title: string;
  description: string;
  submitLabel: string;
  onCancel: () => void;
  onSubmit: (password: string) => void;
}

export const PromptPasswordModal: React.FC<PromptPasswordModalProps> = ({
  open,
  title,
  description,
  submitLabel,
  onCancel,
  onSubmit,
}) => {
  const [password, setPassword] = useState('');

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) return;
    const value = password;
    setPassword('');
    onSubmit(value);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      onClick={onCancel}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-2xl border border-[#232738] bg-[#12141D] p-6 shadow-2xl"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <LockKeyhole className="h-4 w-4 text-[#FB7185]" />
            <h3 className="font-display text-base font-semibold text-[#F4F4F6]">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Batal"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[#9499AD] hover:bg-[#1C1F2B] hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-2.5 text-xs leading-relaxed text-[#9499AD]">{description}</p>

        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Masukkan password file .tvault"
          autoFocus
          className="mt-4 w-full rounded-xl border border-[#232738] bg-[#0B0D14] px-3.5 py-2.5 text-sm text-[#F4F4F6] placeholder-[#5B6278] outline-none focus:border-[#E11D48]"
        />

        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[40px] rounded-xl border border-[#232738] px-4 py-2 text-xs font-medium text-[#9499AD] hover:text-white cursor-pointer"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={!password}
            className="min-h-[40px] rounded-xl bg-[#E11D48] px-4 py-2 text-xs font-semibold text-white hover:bg-[#BE123C] disabled:opacity-50 cursor-pointer"
          >
            {submitLabel}
          </button>
        </div>
      </form>
    </div>
  );
};
