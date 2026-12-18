import { z } from 'zod';
import {
  assertSameOrigin,
  jsonError,
  jsonOk,
  parseBody,
  requireRole,
} from '@/lib/api-helpers';
import { getSessionUser } from '@/lib/auth/session';
import { serviceClient } from '@/lib/data/supabase-store';
import { Errors } from '@/lib/errors';

export const runtime = 'nodejs';

const editInput = z.object({
  originalSrt: z.string().nullable(),
  originalText: z.string().nullable(),
  cueIndex: z.number().int().min(0).max(2999).optional(),
  text: z.string().trim().min(1).max(1500),
});

function splitSrt(source: string) {
  return source
    .replace(/\r/g, '')
    .trim()
    .split(/\n\s*\n/)
    .filter(Boolean);
}

function updateCue(source: string, cueIndex: number, replacement: string) {
  const blocks = splitSrt(source);
  const valid = blocks
    .map((block) => {
      const lines = block.split('\n');
      const time = lines.findIndex((line) =>
        /^\d{2}:\d{2}:\d{2},\d{3}\s*-->\s*\d{2}:\d{2}:\d{2},\d{3}/.test(line),
      );
      return { lines, time };
    })
    .filter(
      (block) =>
        block.time >= 0 &&
        block.lines
          .slice(block.time + 1)
          .join('')
          .trim(),
    );
  if (!valid[cueIndex]) throw Errors.invalid('Lyric line no longer exists.');
  const target = valid[cueIndex]!;
  target.lines = [...target.lines.slice(0, target.time + 1), replacement];
  return valid
    .map(
      ({ lines }, index) =>
        `${index + 1}\n${lines.find((line) => line.includes('-->'))}\n${lines.slice(lines.findIndex((line) => line.includes('-->')) + 1).join('\n')}`,
    )
    .join('\n\n');
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const user = await getSessionUser();
    const canEdit = Boolean(
      user?.roles.some((role) => role === 'admin' || role === 'super_admin'),
    );
    const { data, error } = await serviceClient()
      .from('tracks')
      .select('synced_lyrics_srt,lyrics_text,publish_status,visibility')
      .eq('id', id)
      .single();
    if (
      error ||
      !data ||
      ((data.publish_status !== 'published' || data.visibility !== 'public') && !canEdit)
    )
      return jsonOk({ srt: null, text: null, canEdit: false });
    return jsonOk({
      srt: data.synced_lyrics_srt || null,
      text: data.lyrics_text || null,
      canEdit,
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    assertSameOrigin(request);
    await requireRole(['admin', 'super_admin']);
    const { id } = await params;
    const input = await parseBody(request, editInput);
    const db = serviceClient();
    const { data: current, error } = await db
      .from('tracks')
      .select('synced_lyrics_srt,lyrics_text')
      .eq('id', id)
      .maybeSingle();
    if (error) throw error;
    if (!current) throw Errors.notFound('Track not found');
    if (
      (current.synced_lyrics_srt || null) !== input.originalSrt ||
      (current.lyrics_text || null) !== input.originalText
    )
      throw Errors.conflict(
        'Lyrics changed since you opened the editor. Reload them first.',
      );
    const editedSrt =
      input.cueIndex === undefined
        ? current.synced_lyrics_srt
        : updateCue(current.synced_lyrics_srt || '', input.cueIndex, input.text);
    const editedText = input.cueIndex === undefined ? input.text : current.lyrics_text; // SRT is authoritative when timed cues exist.
    if (input.cueIndex === undefined && current.synced_lyrics_srt)
      throw Errors.invalid('Select a timed lyric line.');
    const query = db
      .from('tracks')
      .update({
        synced_lyrics_srt: editedSrt,
        lyrics_text: editedText,
      })
      .eq('id', id);
    // Compare-and-swap guards a second admin editing during the request.
    const guardedSrt =
      input.originalSrt === null
        ? query.is('synced_lyrics_srt', null)
        : query.eq('synced_lyrics_srt', input.originalSrt);
    const guarded =
      input.originalText === null
        ? guardedSrt.is('lyrics_text', null)
        : guardedSrt.eq('lyrics_text', input.originalText);
    const { data: updated, error: saveError } = await guarded
      .select('synced_lyrics_srt,lyrics_text')
      .maybeSingle();
    if (saveError) throw saveError;
    if (!updated) throw Errors.conflict('Lyrics changed. Reload before saving again.');
    return jsonOk({
      srt: updated.synced_lyrics_srt || null,
      text: updated.lyrics_text || null,
    });
  } catch (error) {
    return jsonError(error);
  }
}
