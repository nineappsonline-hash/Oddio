'use client';

import { useT } from '@/i18n/use-translator';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle2, XCircle, AlertCircle, ShieldCheck } from 'lucide-react';
import { apiRequest } from '@/lib/client-api';
import { useToast } from '@/components/providers/ToastProvider';
import { Button } from '@/components/ui/Button';

type ConfirmAction = { title: string; body: string; confirmLabel: string; tone?: 'danger' | 'normal'; onConfirm: () => void };
function AdminConfirm({action, onClose}: {action: ConfirmAction | null; onClose: () => void}) {
  if (!action) return null;
  return (
    <div className="fixed inset-0 z-[350] grid place-items-center bg-[#01090dd9] p-4 backdrop-blur-md" onMouseDown={(event) => {if(event.target === event.currentTarget) onClose()}}>
      <section role="alertdialog" aria-modal="true" aria-labelledby="admin-confirm-title" aria-describedby="admin-confirm-description"
        onKeyDown={(event) => {if(event.key === 'Escape') onClose()}}
        className="w-full max-w-md rounded-[22px] border border-[#456b7a] bg-[linear-gradient(140deg,#213740,#101d23)] p-6 text-white shadow-[0_35px_100px_rgba(0,0,0,.8)]">
        <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl border border-[#386374] bg-[#214452] text-[#b8e1ed]"><ShieldCheck size={22}/></div>
        <h2 id="admin-confirm-title" className="text-xl font-black">{action.title}</h2>
        <p id="admin-confirm-description" className="mt-3 text-sm leading-6 text-[#afc8d1]">{action.body}</p>
        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <button autoFocus type="button" onClick={onClose} className="min-h-10 rounded-xl border border-[#4b6671] bg-[#243840] px-4 text-sm font-bold text-white">{'Cancel'}</button>
          <button type="button" onClick={() => {const run=action.onConfirm;onClose();run();}} className={`min-h-10 rounded-xl border px-4 text-sm font-extrabold text-white ${action.tone === 'danger' ? 'border-[#a26267] bg-[#803f49] hover:bg-[#974c58]' : 'border-[#4d91a6] bg-[#16607a] hover:bg-[#247992]'}`}>{action.confirmLabel}</button>
        </div>
      </section>
    </div>
  );
}

type Decision = 'approve' | 'reject' | 'request_changes';

export function AdminTrackDecision({
  trackId,
  audioReady = false,
}: {
  trackId: string;
  audioReady?: boolean;
}) {
  const t = useT();
  const router = useRouter();
  const { toast } = useToast();
  const [confirmation, setConfirmation] = useState<ConfirmAction | null>(null);
  const [reason, setReason] = useState('');
  const [pending, setPending] = useState<Decision | null>(null);

  async function decide(decision: Decision) {
    if (decision !== 'approve' && reason.trim().length < 10) {
      toast('Please provide a clear explanation (at least 10 characters).', 'error');
      return;
    }
    setPending(decision);
    try {
      await apiRequest(`/api/admin/tracks/${trackId}/decision`, {
        method: 'POST',
        body: JSON.stringify({ decision, reason }),
      });
      toast(t('admin.decisionRecorded'), 'success');
      router.refresh();
    } catch (error) {
      toast(
        error instanceof Error ? error.message : 'Could not record the decision.',
        'error',
      );
    } finally {
      setPending(null);
    }
  }

  return (
    <>
    <div className="space-y-2">
      <textarea
        value={reason}
        onChange={(event) => setReason(event.target.value)}
        maxLength={2000}
        placeholder={t('admin.reason')}
        className="input min-h-16 text-xs"
        aria-label={t('admin.reason')}
      />
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          onClick={() => setConfirmation({title:'Approve track?', body:'This publishes the reviewed song. Confirm that the audio and metadata have been checked.', confirmLabel:'Approve track', onConfirm:() => void decide('approve')})}
          loading={pending === 'approve'}
          disabled={pending !== null || !audioReady}
          title={!audioReady ? 'Audio processing must finish before approval' : undefined}
        >
          <CheckCircle2 className="h-4 w-4" />
          {t('admin.approve')}
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => setConfirmation({title:'Request changes?', body:'The artist will be asked to address the explanation you provided before resubmitting.', confirmLabel:'Request changes', onConfirm:() => void decide('request_changes')})}
          loading={pending === 'request_changes'}
          disabled={pending !== null}
        >
          <AlertCircle className="h-4 w-4" />
          {t('admin.requestChanges')}
        </Button>
        <Button
          size="sm"
          variant="danger"
          onClick={() => setConfirmation({title:'Reject this track?', body:'The track will be rejected with the explanation you entered. Review your decision before continuing.', confirmLabel:'Reject track', tone:'danger', onConfirm:() => void decide('reject')})}
          loading={pending === 'reject'}
          disabled={pending !== null}
        >
          <XCircle className="h-4 w-4" />
          {t('admin.reject')}
        </Button>
      </div>
    </div>
      <AdminConfirm action={confirmation} onClose={() => setConfirmation(null)}/>
    </>
  );
}

export function AdminApplicationDecision({ applicationId }: { applicationId: string }) {
  const t = useT();
  const router = useRouter();
  const { toast } = useToast();
  const [confirmation, setConfirmation] = useState<ConfirmAction | null>(null);
  const [notes, setNotes] = useState('');
  const [pending, setPending] = useState<string | null>(null);

  async function decide(decision: 'approve' | 'reject' | 'request_information') {
    setPending(decision);
    try {
      await apiRequest(`/api/admin/artist-applications/${applicationId}/decision`, {
        method: 'POST',
        body: JSON.stringify({ decision, notes }),
      });
      toast(
        decision === 'approve'
          ? t('admin.applicationApproved')
          : t('admin.decisionRecorded'),
        'success',
      );
      router.refresh();
    } catch {
      toast('Could not record the decision.', 'error');
    } finally {
      setPending(null);
    }
  }

  return (
    <>
    <div className="space-y-2">
      <textarea
        value={notes}
        onChange={(event) => setNotes(event.target.value)}
        maxLength={2000}
        placeholder={t('admin.reason')}
        className="input min-h-16 text-xs"
        aria-label={t('admin.reason')}
      />
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          onClick={() => setConfirmation({title:'Approve artist application?', body:'This action approves the artist onboarding application.', confirmLabel:'Approve application', onConfirm:() => void decide('approve')})}
          loading={pending === 'approve'}
          disabled={pending !== null}
        >
          {t('admin.approve')}
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => setConfirmation({title:'Request additional information?', body:'The artist will receive a request to provide additional information.', confirmLabel:'Request information', onConfirm:() => void decide('request_information')})}
          loading={pending === 'request_information'}
          disabled={pending !== null}
        >
          {t('admin.requestInfo')}
        </Button>
        <Button
          size="sm"
          variant="danger"
          onClick={() => setConfirmation({title:'Reject artist application?', body:'The application will be rejected. Make sure your decision and notes are correct.', confirmLabel:'Reject application', tone:'danger', onConfirm:() => void decide('reject')})}
          loading={pending === 'reject'}
          disabled={pending !== null}
        >
          {t('admin.reject')}
        </Button>
      </div>
    </div>
      <AdminConfirm action={confirmation} onClose={() => setConfirmation(null)}/>
    </>
  );
}

export function AdminReportActions({ reportId }: { reportId: string }) {
  const t = useT();
  const router = useRouter();
  const { toast } = useToast();
  const [confirmation, setConfirmation] = useState<ConfirmAction | null>(null);
  const [notes, setNotes] = useState('');
  const [pending, setPending] = useState<'resolve' | 'dismiss' | null>(null);

  async function act(resolution: 'resolve' | 'dismiss') {
    if (notes.trim().length < 10) {
      toast(
        'Explain the decision (at least 10 characters) before closing a report.',
        'error',
      );
      return;
    }
    setPending(resolution);
    try {
      await apiRequest(`/api/admin/reports/${reportId}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ resolution, notes }),
      });
      toast(t('admin.reportResolved'), 'success');
      router.refresh();
    } catch {
      toast('Could not update the report.', 'error');
    } finally {
      setPending(null);
    }
  }

  return (
    <>
    <div className="space-y-2">
      <input
        value={notes}
        onChange={(event) => setNotes(event.target.value)}
        maxLength={2000}
        placeholder={t('admin.reason')}
        className="input h-9 text-xs"
        aria-label={t('admin.reason')}
      />
      <div className="flex gap-2">
        <Button
          size="sm"
          onClick={() => setConfirmation({title:'Resolve report?', body:'This closes the report as resolved, using your recorded explanation.', confirmLabel:'Resolve report', onConfirm:() => void act('resolve')})}
          loading={pending === 'resolve'}
          disabled={pending !== null}
        >
          {t('admin.resolve')}
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => setConfirmation({title:'Dismiss report?', body:'This closes the report without enforcement. Check the report and your notes before continuing.', confirmLabel:'Dismiss report', tone:'danger', onConfirm:() => void act('dismiss')})}
          loading={pending === 'dismiss'}
          disabled={pending !== null}
        >
          {t('admin.dismiss')}
        </Button>
      </div>
    </div>
      <AdminConfirm action={confirmation} onClose={() => setConfirmation(null)}/>
    </>
  );
}

export function AdminVerificationActions({ requestId }: { requestId: string }) {
  const t = useT();
  const router = useRouter();
  const { toast } = useToast();
  const [confirmation, setConfirmation] = useState<ConfirmAction | null>(null);
  const [notes, setNotes] = useState('');
  const [pending, setPending] = useState<'approve' | 'reject' | null>(null);

  async function decide(decision: 'approve' | 'reject') {
    setPending(decision);
    try {
      await apiRequest(`/api/admin/verification/${requestId}/decision`, {
        method: 'POST',
        body: JSON.stringify({ decision, notes }),
      });
      toast(
        decision === 'approve'
          ? t('admin.verificationApproved')
          : t('admin.verificationRejected'),
        'success',
      );
      router.refresh();
    } catch {
      toast('Could not record the decision.', 'error');
    } finally {
      setPending(null);
    }
  }

  return (
    <>
    <div className="flex flex-wrap items-center gap-2">
      <input
        value={notes}
        onChange={(event) => setNotes(event.target.value)}
        maxLength={2000}
        placeholder={t('admin.reason')}
        className="input h-9 min-w-40 flex-1 text-xs"
        aria-label={t('admin.reason')}
      />
      <Button size="sm" onClick={() => setConfirmation({title:'Approve verification?', body:'The submitted evidence has been reviewed and verified.', confirmLabel:'Approve verification', onConfirm:() => void decide('approve')})} loading={pending === 'approve'}>
        {t('admin.approve')}
      </Button>
      <Button
        size="sm"
        variant="outline"
        onClick={() => setConfirmation({title:'Reject verification?', body:'This declines the verification request. Verify the evidence before continuing.', confirmLabel:'Reject verification', tone:'danger', onConfirm:() => void decide('reject')})}
        loading={pending === 'reject'}
      >
        {t('admin.reject')}
      </Button>
    </div>
      <AdminConfirm action={confirmation} onClose={() => setConfirmation(null)}/>
    </>
  );
}

export function AdminCommentToggle({
  commentId,
  status,
}: {
  commentId: string;
  status: 'visible' | 'hidden' | 'pending';
}) {
  const t = useT();
  const router = useRouter();
  const { toast } = useToast();
  const [confirmation, setConfirmation] = useState<ConfirmAction | null>(null);
  const [pending, setPending] = useState(false);

  async function onClick(next: 'visible' | 'hidden') {
    setPending(true);
    try {
      await apiRequest(`/api/admin/comments/${commentId}/status`, {
        method: 'POST',
        body: JSON.stringify({ status: next }),
      });
      toast(
        next === 'hidden' ? t('admin.commentHidden') : t('admin.commentRestored'),
        'success',
      );
      router.refresh();
    } catch {
      toast('Could not update the comment.', 'error');
    } finally {
      setPending(false);
    }
  }

  return (
    <>
    <div className="flex flex-wrap gap-2">
      {status !== 'visible' ? (
        <Button
          size="sm"
          variant="outline"
          onClick={() => setConfirmation({title:'Show this comment?', body:'This makes the comment visible to the public.', confirmLabel:'Show comment', onConfirm:() => void onClick('visible')})}
          loading={pending}
        >
          {status === 'pending' ? 'Approve' : t('admin.unhideComment')}
        </Button>
      ) : null}
      {status !== 'hidden' ? (
        <Button
          size="sm"
          variant="outline"
          onClick={() => setConfirmation({title:'Hide this comment?', body:'This hides the comment from public view.', confirmLabel:'Hide comment', tone:'danger', onConfirm:() => void onClick('hidden')})}
          loading={pending}
        >
          {status === 'pending' ? 'Reject' : t('admin.hideComment')}
        </Button>
      ) : null}
    </div>
      <AdminConfirm action={confirmation} onClose={() => setConfirmation(null)}/>
    </>
  );
}

export function AdminQuotaForm({
  userId,
  currentLimit,
}: {
  userId: string;
  currentLimit: number;
}) {
  const t = useT();
  const router = useRouter();
  const { toast } = useToast();
  const [limit, setLimit] = useState(currentLimit);
  const [pending, setPending] = useState(false);

  async function save() {
    setPending(true);
    try {
      await apiRequest(`/api/admin/users/${userId}/quota`, {
        method: 'POST',
        body: JSON.stringify({ dailyLimit: Number(limit) }),
      });
      toast(t('admin.quotaSaved'), 'success');
      router.refresh();
    } catch {
      toast('Could not update the quota.', 'error');
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex items-center gap-1.5">
      <input
        type="number"
        min={1}
        max={100}
        value={limit}
        onChange={(event) => setLimit(Number(event.target.value))}
        className="input h-8 w-16 text-xs"
        aria-label={t('admin.setQuota')}
      />
      <Button size="sm" variant="outline" onClick={save} loading={pending}>
        {t('common.save')}
      </Button>
    </div>
  );
}

export function AdminRoleForm({
  userId,
  currentRole,
}: {
  userId: string;
  currentRole: string | null;
}) {
  const t = useT();
  const router = useRouter();
  const { toast } = useToast();
  const [role, setRole] = useState(currentRole ?? '');
  const [pending, setPending] = useState(false);

  async function save() {
    setPending(true);
    try {
      await apiRequest(`/api/admin/users/${userId}/role`, {
        method: 'POST',
        body: JSON.stringify({ role: role || null }),
      });
      toast(t('admin.decisionRecorded'), 'success');
      router.refresh();
    } catch {
      toast('Only a super admin can change roles.', 'error');
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex items-center gap-1.5">
      <select
        value={role}
        onChange={(event) => setRole(event.target.value)}
        className="input h-8 w-28 text-xs"
        aria-label={t('admin.role')}
      >
        <option value="">{t('admin.role.listener')}</option>
        <option value="moderator">{t('admin.role.moderator')}</option>
        <option value="admin">{t('admin.role.admin')}</option>
        <option value="super_admin">{t('admin.role.super_admin')}</option>
      </select>
      <Button size="sm" variant="outline" onClick={save} loading={pending}>
        {t('common.save')}
      </Button>
    </div>
  );
}
