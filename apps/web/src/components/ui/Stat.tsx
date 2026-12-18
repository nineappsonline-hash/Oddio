import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function Stat({
  label,
  value,
  hint,
  icon,
  className,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  icon?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('surface min-w-0 p-3 sm:p-4', className)}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-medium text-muted">
          {label}
        </p>
        {icon ? <span className="text-primary">{icon}</span> : null}
      </div>
      <p className="mt-2 break-words text-xl font-semibold tabular-nums tracking-tight text-ink sm:text-2xl">{value}</p>
      {hint ? <p className="mt-1 text-xs text-muted">{hint}</p> : null}
    </div>
  );
}
