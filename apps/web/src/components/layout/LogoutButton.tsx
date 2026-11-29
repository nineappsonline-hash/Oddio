'use client';

import { useState } from 'react';
import { LogOut } from 'lucide-react';
import { apiRequest } from '@/lib/client-api';
import { useLocalePath } from '@/lib/use-locale-path';

export function LogoutButton({
  variant = 'default',
}: {
  variant?: 'default' | 'account-menu';
}) {
  const { locale } = useLocalePath();
  const ar = locale === 'ar';
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);

  async function onClick() {
    if (pending) return;
    setPending(true);
    setError(false);
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
      // Full navigation clears the authenticated UI and stops session-bound playback.
      window.location.assign(`/${locale}`);
    } catch {
      setError(true);
      setPending(false);
    }
  }

  return (
    <div className="w-full">
      <button
        type="button"
        onClick={() => void onClick()}
        disabled={pending}
        className={
          variant === 'account-menu'
            ? 'flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2 text-start text-xs font-bold text-[#e2b1ac] transition hover:bg-[#3b2425] hover:text-white disabled:cursor-wait disabled:opacity-60'
            : 'flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2 text-start text-sm text-muted transition hover:bg-danger/10 hover:text-danger disabled:cursor-wait disabled:opacity-60'
        }
      >
        <LogOut className="h-4 w-4 shrink-0" />
        {pending
          ? ar
            ? 'جار تسجيل الخروج...'
            : 'Signing out...'
          : ar
            ? 'تسجيل الخروج'
            : 'Sign out'}
      </button>
      {error ? (
        <p role="alert" className="px-3 py-2 text-xs text-[#f0b8af]">
          {ar
            ? 'تعذر تسجيل الخروج. حاول مرة أخرى.'
            : 'Could not sign out. Please try again.'}
        </p>
      ) : null}
    </div>
  );
}
