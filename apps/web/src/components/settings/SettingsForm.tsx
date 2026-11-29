'use client';

import { useT } from '@/i18n/use-translator';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Locale, SessionUser } from '@ai-music/contracts';
import { apiRequest } from '@/lib/client-api';
import { useToast } from '@/components/providers/ToastProvider';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { LogoutButton } from '@/components/layout/LogoutButton';

export function SettingsForm({ user, locale }: { user: SessionUser; locale: Locale }) {
  const t = useT();
  const ar = locale === 'ar';
  const router = useRouter();
  const { toast } = useToast();
  const [displayName, setDisplayName] = useState(user.displayName);
  const [uiLocale, setUiLocale] = useState<Locale>(user.locale);
  const [country, setCountry] = useState(user.country);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (pending || !displayName.trim()) return;
    setPending(true);
    try {
      await apiRequest('/api/settings/profile', {
        method: 'POST',
        body: JSON.stringify({ displayName, locale: uiLocale, country }),
      });
      toast(t('settings.saved'), 'success');
      if (uiLocale !== locale) {
        document.cookie = `aim_locale=${uiLocale}; path=/; max-age=31536000; samesite=lax`;
      }
      router.refresh();
    } catch {
      toast(
        ar
          ? 'تعذر حفظ الإعدادات. جرّب مرة تانية.'
          : 'Could not save settings. Please try again.',
        'error',
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="min-w-0 space-y-5">
      <Field label={t('settings.displayName')} htmlFor="settings-name">
        <input
          id="settings-name"
          className="input min-h-11 w-full rounded-xl border border-[#456977] bg-[#102630] px-3 text-white outline-none focus:border-[#8dc9dc]"
          value={displayName}
          maxLength={80}
          minLength={2}
          required
          onChange={(event) => setDisplayName(event.target.value)}
        />
      </Field>
      <Field label={t('auth.email')} htmlFor="settings-email">
        <input
          id="settings-email"
          className="input"
          value={user.email}
          disabled
          readOnly
        />
      </Field>
      <Field label={t('settings.locale')} htmlFor="settings-locale">
        <select
          id="settings-locale"
          className="input"
          value={uiLocale}
          onChange={(event) => setUiLocale(event.target.value as Locale)}
        >
          <option value="en">English</option>
          <option value="ar">العربية</option>
        </select>
      </Field>
      <Field
        label={t('settings.country')}
        hint={
          ar
            ? 'اختياري: رمز البلد من حرفين بالإنجليزي'
            : 'Optional: two-letter country code'
        }
        htmlFor="settings-country"
      >
        <input
          id="settings-country"
          className="input min-h-11 w-full rounded-xl border border-[#456977] bg-[#102630] px-3 uppercase text-white outline-none focus:border-[#8dc9dc]"
          maxLength={2}
          value={country}
          onChange={(event) => setCountry(event.target.value.toUpperCase())}
        />
      </Field>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#345766] pt-5">
        <Button
          type="submit"
          loading={pending}
          disabled={pending || displayName.trim().length < 2}
        >
          {t('common.save')}
        </Button>
        <LogoutButton />
      </div>
    </form>
  );
}
