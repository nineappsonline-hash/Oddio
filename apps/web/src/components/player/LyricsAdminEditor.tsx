'use client';

import { useEffect, useState } from 'react';
import { Pencil, Save, X } from 'lucide-react';

type Cue = { start: number; end: number; text: string };
type Props = {
  trackId: string;
  srt: string | null;
  plainText: string | null;
  cues: Cue[];
  rtl: boolean;
  onSaved: (srt: string | null, text: string | null) => void;
};

export function LyricsAdminEditor({
  trackId,
  srt,
  plainText,
  cues,
  rtl,
  onSaved,
}: Props) {
  const [editing, setEditing] = useState(false);
  const [selected, setSelected] = useState(0);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    setEditing(false);
    setSelected(0);
    setNotice('');
  }, [trackId]);

  const timed = Boolean(srt && cues.length);
  const choose = (index: number) => {
    setSelected(index);
    setDraft(cues[index]?.text || '');
    setNotice('');
  };
  const open = () => {
    choose(0);
    if (!timed) setDraft(plainText || '');
    setEditing(true);
  };
  const save = async () => {
    if (!draft.trim() || saving) return;
    setSaving(true);
    setNotice('');
    try {
      const response = await fetch(
        `/api/tracks/${encodeURIComponent(trackId)}/synced-lyrics`,
        {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            originalSrt: srt,
            originalText: plainText,
            ...(timed ? { cueIndex: selected } : {}),
            text: draft.trim(),
          }),
        },
      );
      const result = await response.json();
      if (!response.ok)
        throw new Error(result?.error?.message || 'Unable to save lyrics');
      onSaved(result.data.srt, result.data.text);
      setEditing(false);
      setNotice(rtl ? 'تم حفظ التعديل' : 'Lyrics saved');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Unable to save lyrics');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      {!editing ? (
        <div className="flex flex-col items-center gap-1">
          <button
            type="button"
            onClick={open}
            className="inline-flex min-h-9 items-center gap-2 rounded-full border border-[#6da9b8]/40 bg-[#164757]/70 px-3 text-xs font-bold text-white hover:bg-[#1a596b]"
            aria-label={rtl ? 'تعديل كلمات الأغنية (أدمن)' : 'Edit song lyrics (admin)'}
          >
            <Pencil className="h-3.5 w-3.5" /> {rtl ? 'تعديل الكلمات' : 'Edit lyrics'}
          </button>
          {notice && (
            <span role="status" className="text-xs text-[#a4d7df]">
              {notice}
            </span>
          )}
        </div>
      ) : (
        <div className="fixed inset-x-3 bottom-[max(12px,env(safe-area-inset-bottom))] top-[max(12px,env(safe-area-inset-top))] z-[200] flex min-h-0 flex-col gap-3 overflow-hidden rounded-[24px] border border-[#6da9b8]/40 bg-[#0a1e27] p-3 text-start shadow-2xl lg:static lg:mt-3 lg:max-h-[420px]">
          <div className="flex shrink-0 items-center justify-between gap-2">
            <strong className="text-xs font-bold text-white">
              {rtl ? 'تعديل الكلمات' : 'Edit lyrics'}
            </strong>
            <button
              type="button"
              aria-label={rtl ? 'إلغاء' : 'Cancel'}
              onClick={() => setEditing(false)}
              className="grid h-9 w-9 place-items-center rounded-full border border-white/20 text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          {timed && (
            <div className="scroll-thin flex max-h-36 shrink-0 flex-col gap-1 overflow-y-auto">
              {cues.map((cue, index) => (
                <button
                  key={`${index}-${cue.start}`}
                  type="button"
                  onClick={() => choose(index)}
                  aria-pressed={selected === index}
                  dir="auto"
                  className={`rounded-lg px-2 py-1.5 text-start text-xs ${selected === index ? 'bg-[#20566a] text-white' : 'bg-white/5 text-white/70'}`}
                >
                  <span className="me-2 text-white/45">
                    {Math.floor(cue.start / 60)}:
                    {String(Math.floor(cue.start % 60)).padStart(2, '0')}
                  </span>
                  {cue.text}
                </button>
              ))}
            </div>
          )}
          <label className="flex min-h-0 flex-1 flex-col gap-1 text-xs font-semibold text-white/75">
            {timed
              ? rtl
                ? 'نص السطر المختار'
                : 'Selected line'
              : rtl
                ? 'نص الكلمات'
                : 'Lyrics text'}
            <textarea
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              dir="auto"
              maxLength={1500}
              rows={timed ? 3 : 7}
              className="min-h-[80px] w-full flex-1 resize-none rounded-xl border border-white/20 bg-[#09151b] p-3 text-sm text-white outline-none focus:border-[#89c2d0]"
            />
          </label>
          {notice && (
            <p role="alert" className="text-xs text-amber-200">
              {notice}
            </p>
          )}
          <button
            type="button"
            onClick={save}
            disabled={saving || !draft.trim()}
            className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-[#17647a] px-4 text-sm font-bold text-white disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {saving
              ? rtl
                ? 'جارٍ الحفظ…'
                : 'Saving…'
              : rtl
                ? 'حفظ التعديل'
                : 'Save change'}
          </button>
        </div>
      )}
    </>
  );
}
