'use client';

import { useT, useLocale } from '@/i18n/use-translator';

import { useId, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Send } from 'lucide-react';
import { apiRequest } from '@/lib/client-api';
import { useToast } from '@/components/providers/ToastProvider';
import { Button } from '@/components/ui/Button';

export function StudioTrackActions({
  trackId,
  canSubmit,
}: {
  trackId: string;
  canSubmit: boolean;
}) {
  const t = useT();
  const ar = useLocale() === 'ar';
  const router = useRouter();
  const { toast } = useToast();
  const [pending, setPending] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const dialogTitleId = useId();

  if (!canSubmit) return null;

  async function onClick() {
    if (pending) return;
    setConfirmOpen(false);
    setPending(true);
    try {
      await apiRequest(`/api/studio/tracks/${trackId}/submit`, { method: 'POST' });
      toast(t('studio.submittedReview'), 'success');
      router.refresh();
    } catch {
      toast(
        ar
          ? 'تعذر إرسال الأغنية للمراجعة. جرّب مرة تانية أو راجع حالة الأغنية.'
          : 'Could not submit track for review. Try again or check the track status.',
        'error',
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Button
        size="sm"
        variant="outline"
        onClick={() => setConfirmOpen(true)}
        loading={pending}
        disabled={pending}
      >
        <Send className="h-3.5 w-3.5" />
        {t('studio.submitReview')}
      </Button>
      {confirmOpen ? (
        <div
          className="fixed inset-0 z-[350] grid place-items-center bg-black/80 p-4 backdrop-blur-sm"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setConfirmOpen(false);
          }}
        >
          <section
            role="alertdialog"
            aria-modal="true"
            aria-labelledby={dialogTitleId}
            dir={ar ? 'rtl' : 'ltr'}
            className="w-full max-w-md rounded-[20px] border border-[#484848] bg-[#171717] p-5 text-white shadow-2xl sm:p-6"
            onKeyDown={(event) => {
              if (event.key === 'Escape') setConfirmOpen(false);
            }}
          >
            <h2 id={dialogTitleId} className="text-lg font-black">
              {ar ? 'إرسال الأغنية للمراجعة؟' : 'Send track for review?'}
            </h2>
            <p className="mt-3 text-sm leading-6 text-[#eeeeee]">
              {ar
                ? 'هيتم إرسال الأغنية لفريق المراجعة. تأكد من بياناتها وحقوق استخدامها قبل التأكيد.'
                : 'This sends your track to the moderation team. Check its details and distribution rights first.'}
            </p>
            <div className="mt-6 flex flex-wrap justify-end gap-3">
              <button
                type="button"
                autoFocus
                onClick={() => setConfirmOpen(false)}
                className="min-h-11 rounded-xl border border-[#484848] bg-[#262626] px-4 text-sm font-bold text-white"
              >
                {ar ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => void onClick()}
                className="min-h-11 rounded-xl bg-cyan px-4 text-sm font-semibold text-background hover:bg-primary-strong disabled:opacity-50"
              >
                {ar ? 'تأكيد الإرسال' : 'Confirm submission'}
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </>
  );
}

export function VerificationButton({ artistId }: { artistId: string }) {
  const t = useT();
  const ar = useLocale() === 'ar';
  const router = useRouter();
  const { toast } = useToast();
  const [pending, setPending] = useState(false);

  async function onClick() {
    if (pending) return;
    setPending(true);
    try {
      await apiRequest('/api/studio/verification', {
        method: 'POST',
        body: JSON.stringify({ artistId }),
      });
      toast(t('studio.verificationPending'), 'success');
      router.refresh();
    } catch {
      toast(
        ar
          ? 'تعذر إرسال طلب التوثيق. جرّب مرة تانية.'
          : 'Could not request verification. Please try again.',
        'error',
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <Button
      size="sm"
      variant="outline"
      onClick={onClick}
      loading={pending}
      disabled={pending}
    >
      {t('studio.requestVerification')}
    </Button>
  );
}
