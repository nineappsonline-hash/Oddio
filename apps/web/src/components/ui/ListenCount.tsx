import { Headphones } from 'lucide-react';

export function ListenCount({
  count,
  locale,
  className = '',
}: {
  count: number;
  locale: 'ar' | 'en';
  className?: string;
}) {
  const safeCount = Math.max(0, Math.trunc(Number.isFinite(count) ? count : 0));
  const formatted = new Intl.NumberFormat(locale === 'ar' ? 'ar-EG' : 'en-US').format(
    safeCount,
  );
  return (
    <span
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      className={`inline-flex min-w-0 items-center gap-1.5 text-[11px] font-medium tabular-nums text-[#a0b8bf] ${className}`}
      aria-label={locale === 'ar' ? `${formatted} مرة استماع` : `${formatted} listens`}
    >
      <Headphones size={13} className="shrink-0 text-[#5796a6]" aria-hidden="true" />
      <span>{formatted}</span>
      <span>{locale === 'ar' ? 'استماع' : 'listens'}</span>
    </span>
  );
}
