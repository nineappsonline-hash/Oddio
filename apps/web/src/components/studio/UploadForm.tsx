'use client';

import { useT } from '@/i18n/use-translator';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Artist, Genre, Locale, Mood } from '@ai-music/contracts';
import { apiRequest } from '@/lib/client-api';
import { uploadAudioWithProgress } from '@/lib/upload-audio-progress';
import {
  MULTIPART_THRESHOLD,
  clearCompletedMultipartDraft,
  uploadAudioMultipart,
} from '@/lib/upload-audio-multipart';
import { useToast } from '@/components/providers/ToastProvider';
import { Field } from '@/components/ui/Field';
import { SearchableSelect } from '@/components/ui/SearchableSelect';
import { FileDropzone } from '@/components/ui/FileDropzone';

export function UploadForm({
  artists,
  albums,
  genres,
  moods,
  quotaRemaining,
  locale,
  production = false,
}: {
  artists: Artist[];
  albums: Array<{ id: string; artistId: string; title: string }>;
  genres: Genre[];
  moods: Mood[];
  quotaRemaining: number;
  locale: Locale;
  production?: boolean;
}) {
  const t = useT();
  const router = useRouter();
  const { toast } = useToast();
  const [artistId, setArtistId] = useState(artists[0]?.id ?? '');
  const [albumId, setAlbumId] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [genreId, setGenreId] = useState('');
  const [selectedGenres, setSelectedGenres] = useState<string[]>([]);
  const [selectedMoods, setSelectedMoods] = useState<string[]>([]);
  const [genreSearch, setGenreSearch] = useState('');
  const [moodSearch, setMoodSearch] = useState('');
  const [languageCode, setLanguageCode] = useState('ar');
  const [countryCode, setCountryCode] = useState('');
  const [productionType, setProductionType] = useState<'fully_ai' | 'ai_assisted'>(
    'fully_ai',
  );
  const [aiTools, setAiTools] = useState('');
  const [lyrics, setLyrics] = useState('');
  const [credits, setCredits] = useState('');
  const [visibility, setVisibility] = useState<'public' | 'unlisted' | 'private'>(
    'public',
  );
  const [releaseAt, setReleaseAt] = useState('');
  const [artworkAccent, setArtworkAccent] = useState('#084C61');
  // Fail safely at the existing production cap if the policy endpoint is unavailable.
  const [maxUploadBytes, setMaxUploadBytes] = useState(25 * 1024 * 1024);
  useEffect(() => {
    if (!production) {
      setMaxUploadBytes(100 * 1024 * 1024);
      return;
    }
    let active = true;
    void apiRequest<{ maxUploadBytes: number }>('/api/studio/uploads/policy')
      .then(({ maxUploadBytes: limit }) => {
        if (
          active &&
          Number.isSafeInteger(limit) &&
          limit > 0 &&
          limit <= 100 * 1024 * 1024
        ) {
          setMaxUploadBytes(limit);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [production]);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [artworkFile, setArtworkFile] = useState<File | null>(null);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [pending, setPending] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [uploadPercent, setUploadPercent] = useState<number | null>(null);
  const uploadRequest = useRef<XMLHttpRequest | null>(null);
  useEffect(() => {
    const syncNetwork = () => setIsOffline(!navigator.onLine);
    syncNetwork();
    window.addEventListener('online', syncNetwork);
    window.addEventListener('offline', syncNetwork);
    return () => {
      window.removeEventListener('online', syncNetwork);
      window.removeEventListener('offline', syncNetwork);
    };
  }, []);
  useEffect(() => {
    if (!pending) return;
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warnBeforeLeaving);
    return () => window.removeEventListener('beforeunload', warnBeforeLeaving);
  }, [pending]);
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [voiceConfirmed, setVoiceConfirmed] = useState(false);

  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [audioPreviewUrl, setAudioPreviewUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!audioFile) {
      setAudioPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(audioFile);
    setAudioPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [audioFile]);
  const [draftLoaded, setDraftLoaded] = useState(false);
  const [artworkPreviewUrl, setArtworkPreviewUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!artworkFile) {
      setArtworkPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(artworkFile);
    setArtworkPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [artworkFile]);
  const draftKey = 'oddio-upload-draft-v1';
  useEffect(() => {
    try {
      const raw = localStorage.getItem(draftKey);
      if (raw) {
        const draft = JSON.parse(raw) as Record<string, unknown>;
        if (
          typeof draft.artistId === 'string' &&
          artists.some((a) => a.id === draft.artistId)
        )
          setArtistId(draft.artistId);
        if (typeof draft.title === 'string') setTitle(draft.title);
        if (
          typeof draft.albumId === 'string' &&
          albums.some((a) => a.id === draft.albumId && a.artistId === draft.artistId)
        )
          setAlbumId(draft.albumId);
        if (typeof draft.description === 'string') setDescription(draft.description);
        if (
          typeof draft.genreId === 'string' &&
          genres.some((g) => g.id === draft.genreId)
        )
          setGenreId(draft.genreId);
        if (Array.isArray(draft.selectedGenres)) {
          const restored = draft.selectedGenres
            .filter(
              (id): id is string =>
                typeof id === 'string' && genres.some((genre) => genre.id === id),
            )
            .slice(0, 5);
          const primary = restored[0];
          if (primary) {
            setSelectedGenres(restored);
            setGenreId(primary);
          }
        } else if (
          typeof draft.genreId === 'string' &&
          genres.some((genre) => genre.id === draft.genreId)
        )
          setSelectedGenres([draft.genreId]);
        if (Array.isArray(draft.selectedMoods))
          setSelectedMoods(
            draft.selectedMoods
              .filter((v): v is string => typeof v === 'string')
              .slice(0, 5),
          );
        if (typeof draft.languageCode === 'string') setLanguageCode(draft.languageCode);
        if (typeof draft.countryCode === 'string') setCountryCode(draft.countryCode);
        if (draft.productionType === 'fully_ai' || draft.productionType === 'ai_assisted')
          setProductionType(draft.productionType);
        if (typeof draft.aiTools === 'string') setAiTools(draft.aiTools);
        if (typeof draft.lyrics === 'string') setLyrics(draft.lyrics);
        if (typeof draft.credits === 'string') setCredits(draft.credits);
        if (
          draft.visibility === 'public' ||
          draft.visibility === 'unlisted' ||
          draft.visibility === 'private'
        )
          setVisibility(draft.visibility);
        if (typeof draft.releaseAt === 'string') setReleaseAt(draft.releaseAt);
        if (
          typeof draft.artworkAccent === 'string' &&
          /^#[0-9a-f]{6}$/i.test(draft.artworkAccent)
        )
          setArtworkAccent(draft.artworkAccent);
      }
    } catch {
      /* ignore malformed local draft */
    }
    setDraftLoaded(true);
  }, [artists, albums, genres]);
  useEffect(() => {
    if (!draftLoaded) return;
    try {
      localStorage.setItem(
        draftKey,
        JSON.stringify({
          artistId,
          albumId,
          title,
          description,
          genreId,
          selectedGenres,
          selectedMoods,
          languageCode,
          countryCode,
          productionType,
          aiTools,
          lyrics,
          credits,
          visibility,
          releaseAt,
          artworkAccent,
        }),
      );
    } catch {
      /* storage may be unavailable */
    }
  }, [
    draftLoaded,
    artistId,
    albumId,
    title,
    description,
    genreId,
    selectedGenres,
    selectedMoods,
    languageCode,
    countryCode,
    productionType,
    aiTools,
    lyrics,
    credits,
    visibility,
    releaseAt,
    artworkAccent,
  ]);
  const artistAlbums = albums.filter((album) => album.artistId === artistId);

  function toggleGenre(id: string) {
    setSelectedGenres((current) => {
      const next = current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id].slice(0, 5);
      setGenreId(next[0] ?? '');
      return next;
    });
  }

  function toggleMood(id: string) {
    setSelectedMoods((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id].slice(0, 5),
    );
  }

  function handleAudioFile(file: File | null) {
    setAudioFile(file);
    if (file && !title.trim())
      setTitle(
        file.name
          .replace(/\.mp3$/i, '')
          .replace(/[_-]+/g, ' ')
          .trim()
          .slice(0, 160),
      );
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (pending) return;
    if (isOffline) {
      toast(
        locale === 'ar'
          ? 'الاتصال بالإنترنت مقطوع. احتفظ بالملف وجرّب بعد رجوع الاتصال.'
          : 'You are offline. Keep your audio file selected and retry when connected.',
        'error',
      );
      return;
    }
    // Enter in an early wizard field must never skip the remaining review steps.
    if (step === 1) {
      if (!artistId) {
        toast(
          locale === 'ar' ? 'اختار الفنان أولًا.' : 'Choose an artist first.',
          'error',
        );
        return;
      }
      setStep(2);
      return;
    }
    if (step === 2) {
      if (!title.trim() || !selectedGenres.length) {
        toast(
          locale === 'ar'
            ? 'اكتب اسم الأغنية وحدد نوعًا موسيقيًا.'
            : 'Enter a title and choose a genre.',
          'error',
        );
        return;
      }
      setStep(3);
      return;
    }
    if (!artistId || !title.trim()) {
      toast(
        locale === 'ar'
          ? 'راجع اسم الفنان واسم الأغنية.'
          : 'Review the artist and track title.',
        'error',
      );
      setStep(!artistId ? 1 : 2);
      return;
    }
    if (quotaRemaining <= 0) {
      toast(
        locale === 'ar'
          ? 'استهلكت حد الرفع اليومي. ارجع بعد تجديد الحصة.'
          : 'Your daily upload quota is exhausted. Please try again after it resets.',
        'error',
      );
      return;
    }
    if (!rightsConfirmed || !voiceConfirmed) {
      toast(
        locale === 'ar'
          ? 'لازم تأكد حقوق النشر وموافقة استخدام الأصوات قبل الرفع.'
          : 'Confirm your distribution rights and voice consent before uploading.',
        'error',
      );
      return;
    }
    if (!audioFile) {
      toast(t('studio.audioRequired'), 'error');
      return;
    }
    if (
      !/\.mp3$/i.test(audioFile.name) ||
      !['audio/mpeg', 'audio/mp3', ''].includes(audioFile.type)
    ) {
      toast(
        locale === 'ar' ? 'مسموح بملفات MP3 فقط.' : 'Only MP3 audio files are allowed.',
        'error',
      );
      return;
    }
    if (audioFile.size > maxUploadBytes) {
      toast(
        locale === 'ar'
          ? `الحد الأقصى لملف MP3 حاليًا ${Math.floor(maxUploadBytes / 1024 / 1024)} ميجابايت.`
          : `MP3 file must be ${Math.floor(maxUploadBytes / 1024 / 1024)} MiB or smaller.`,
        'error',
      );
      return;
    }
    if (!selectedGenres.length) {
      toast(
        locale === 'ar'
          ? 'اختار نوع موسيقي واحد على الأقل.'
          : 'Select at least one genre.',
        'error',
      );
      setStep(2);
      return;
    }
    const form = new FormData();
    form.set('artistId', artistId);
    form.set('rightsConfirmed', 'yes');
    form.set('voiceConfirmed', 'yes');
    if (albumId) form.set('albumId', albumId);
    form.set('title', title);
    form.set('description', description);
    form.set('genreId', genreId);
    form.set('genres', selectedGenres.join(','));
    form.set('moods', selectedMoods.join(','));
    form.set('languageCode', languageCode);
    form.set('countryCode', countryCode);
    form.set('productionType', productionType);
    form.set('aiTools', aiTools);
    form.set('lyrics', lyrics);
    form.set('credits', credits);
    form.set('visibility', visibility);
    form.set('artworkAccent', artworkAccent);
    if (releaseAt) form.set('releaseAt', new Date(releaseAt).toISOString());
    form.set('audio', audioFile);
    if (artworkFile) form.set('artwork', artworkFile);
    setPending(true);
    setUploadPercent(null);
    try {
      let artworkFailed = false;
      if (production) {
        if (audioFile.size >= MULTIPART_THRESHOLD) {
          setUploadPercent(0);
          const completed = await uploadAudioMultipart(audioFile, {
            progress: setUploadPercent,
            onRequest: (request) => {
              uploadRequest.current = request;
            },
          });
          form.delete('audio');
          form.delete('artwork');
          form.set('objectKey', completed.objectKey);
          form.set('bytes', String(audioFile.size));
          form.set('contentType', 'audio/mpeg');
          const finalized = await apiRequest<{ id: string }>(
            '/api/studio/uploads/finalize',
            { method: 'POST', body: form },
          );
          clearCompletedMultipartDraft(completed.objectKey);
          if (artworkFile) {
            const artworkForm = new FormData();
            artworkForm.set('artwork', artworkFile);
            try {
              await apiRequest(`/api/studio/tracks/${finalized.id}/artwork`, {
                method: 'POST',
                body: artworkForm,
              });
            } catch {
              artworkFailed = true;
            }
          }
        } else {
          const grant = await apiRequest<{
            uploadUrl: string;
            objectKey: string;
            headers: Record<string, string>;
          }>('/api/studio/uploads/authorize', {
            method: 'POST',
            body: JSON.stringify({
              filename: audioFile.name,
              contentType: audioFile.type || 'audio/mpeg',
              bytes: audioFile.size,
            }),
            headers: { 'Content-Type': 'application/json' },
          });
          setUploadPercent(0);
          await uploadAudioWithProgress(
            grant.uploadUrl,
            audioFile,
            grant.headers,
            setUploadPercent,
            (request) => {
              uploadRequest.current = request;
            },
          );
          form.delete('audio');
          form.delete('artwork');
          form.set('objectKey', grant.objectKey);
          form.set('bytes', String(audioFile.size));
          form.set('contentType', audioFile.type || 'audio/mpeg');
          const finalized = await apiRequest<{ id: string }>(
            '/api/studio/uploads/finalize',
            { method: 'POST', body: form },
          );
          if (artworkFile) {
            const artworkForm = new FormData();
            artworkForm.set('artwork', artworkFile);
            try {
              await apiRequest(`/api/studio/tracks/${finalized.id}/artwork`, {
                method: 'POST',
                body: artworkForm,
              });
            } catch {
              artworkFailed = true;
            }
          }
        }
      } else {
        await apiRequest('/api/studio/tracks', { method: 'POST', body: form });
      }
      try {
        localStorage.removeItem(draftKey);
      } catch {
        /* storage unavailable */
      }
      toast(
        artworkFailed
          ? locale === 'ar'
            ? 'تم إرسال الأغنية لكن تعذّر حفظ الغلاف. تواصل مع الدعم.'
            : 'Track submitted, but artwork could not be saved. Contact support.'
          : t('studio.uploadSuccess'),
        artworkFailed ? 'error' : 'success',
      );
      router.push(`/${locale}/studio/tracks`);
      router.refresh();
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : t('studio.uploadFailed');
      toast(message, 'error');
    } finally {
      uploadRequest.current = null;
      setUploadPercent(null);
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="mx-auto max-w-5xl space-y-3">
      <div className="oddio-ui-surface p-3 sm:p-4">
        <p className="text-xs font-bold tracking-[.2em] text-[#a5d9e5]">
          ODDIO / CREATOR STUDIO
        </p>
        <h2 className="mt-1 text-xl font-black text-white">
          {locale === 'ar'
            ? ['اختار الفنان', 'تفاصيل الأغنية', 'ارفع وراجع'][step - 1]
            : ['Choose your artist', 'Track details', 'Upload & review'][step - 1]}
        </h2>
        <p className="mt-2 text-sm text-white/60">
          {locale === 'ar'
            ? '3 خطوات بسيطة لإرسال أغنيتك للمراجعة'
            : 'Three simple steps to send your track for review.'}
        </p>
        <div className="mt-3 flex gap-2">
          {[1, 2, 3].map((n) => (
            <span
              key={n}
              className={
                n <= step
                  ? 'h-1.5 flex-1 rounded-full bg-[#4e9db4]'
                  : 'h-1.5 flex-1 rounded-full bg-white/15'
              }
            />
          ))}
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-[#a8c7d2]">
          <span>{step} / 3</span>
          <span
            className={
              quotaRemaining > 0
                ? 'rounded-full border border-[#377262] bg-[#183c36] px-3 py-1 text-[#9bdac8]'
                : 'rounded-full border border-[#865754] bg-[#3a2727] px-3 py-1 text-[#edb5af]'
            }
          >
            {locale === 'ar'
              ? `متاح ${quotaRemaining} رفع اليوم`
              : `${quotaRemaining} uploads available today`}
          </span>
        </div>
        {quotaRemaining <= 0 ? (
          <p
            role="alert"
            className="mt-3 rounded-lg border border-[#8d5a53] bg-[#392a28] px-3 py-2 text-xs text-[#f5c3bd]"
          >
            {locale === 'ar'
              ? 'وصلت للحد اليومي. تقدر تراجع التفاصيل، لكن مش هتقدر ترفع قبل تجديد الحصة.'
              : 'Daily upload limit reached. You can review the form but cannot submit until your quota renews.'}
          </p>
        ) : null}
      </div>
      {isOffline ? (
        <div
          role="alert"
          className="rounded-xl border border-[#93674e] bg-[#3c3028] p-4 text-sm leading-6 text-[#f4cbab]"
        >
          {locale === 'ar'
            ? 'أنت غير متصل بالإنترنت حاليًا. مسودتك المكتوبة محفوظة على الجهاز. بعد رجوع الاتصال، اختار ملف MP3 مرة تانية لو الصفحة اتحدثت.'
            : 'You are offline. Text details are saved locally. After reconnecting, reselect your MP3 if this page was reloaded.'}
        </div>
      ) : null}
      <fieldset disabled={step !== 1} className={step === 1 ? 'space-y-5' : 'hidden'}>
        <div className="card relative space-y-4 p-5 has-[button[aria-expanded=true]]:z-50">
          <h2 className="text-sm font-bold uppercase tracking-wide text-muted">
            {t('studio.selectArtist')}
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('studio.selectArtist')} htmlFor="upload-artist">
              <SearchableSelect
                id="upload-artist"
                locale={locale}
                value={artistId}
                onChange={(next) => {
                  setArtistId(next);
                  setAlbumId('');
                }}
                options={artists.map((artist) => ({
                  value: artist.id,
                  label: artist.name,
                }))}
                required
              />
            </Field>
            <Field label={t('studio.album')} htmlFor="upload-album">
              <SearchableSelect
                id="upload-album"
                locale={locale}
                value={albumId}
                onChange={setAlbumId}
                options={[
                  { value: '', label: t('studio.noAlbum') },
                  ...artistAlbums.map((album) => ({
                    value: album.id,
                    label: album.title,
                  })),
                ]}
              />
            </Field>
          </div>
        </div>
      </fieldset>
      <fieldset disabled={step !== 2} className={step === 2 ? 'space-y-5' : 'hidden'}>
        <div className="card relative space-y-4 p-5 has-[button[aria-expanded=true]]:z-50">
          <h2 className="text-sm font-bold uppercase tracking-wide text-muted">
            {t('studio.metadata')}
          </h2>
          <Field label={t('studio.trackTitle')} htmlFor="upload-title">
            <input
              id="upload-title"
              required
              maxLength={160}
              className="input"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </Field>
          <Field label={t('studio.description')} htmlFor="upload-description">
            <textarea
              id="upload-description"
              className="input min-h-20"
              maxLength={2000}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label={t('studio.genre')}
              hint={
                locale === 'ar' ? 'اختار لحد 5 أنواع موسيقية' : 'Select up to 5 genres'
              }
            >
              <input
                type="search"
                value={genreSearch}
                onChange={(event) => setGenreSearch(event.target.value)}
                className="input mb-2 w-full"
                placeholder={locale === 'ar' ? 'ابحث عن نوع موسيقي…' : 'Search genres…'}
                aria-label={
                  locale === 'ar' ? 'بحث في الأنواع الموسيقية' : 'Search genres'
                }
              />
              <div className="flex max-h-48 flex-wrap gap-2 overflow-y-auto rounded-xl border border-white/10 bg-white/[0.03] p-3">
                {genres
                  .filter(
                    (genre) =>
                      genre.active &&
                      `${genre.labelAr} ${genre.labelEn}`
                        .toLocaleLowerCase()
                        .includes(genreSearch.trim().toLocaleLowerCase()),
                  )
                  .map((genre) => {
                    const active = selectedGenres.includes(genre.id);
                    return (
                      <button
                        key={genre.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleGenre(genre.id)}
                        className={`rounded-full border px-3 py-2 text-xs font-semibold transition ${active ? 'border-[#5ca0b5] bg-[#225568] text-white' : 'border-white/15 bg-white/5 text-muted hover:border-[#5c9aad]/70'}`}
                      >
                        {active ? '✓ ' : '+ '}
                        {locale === 'ar' ? genre.labelAr : genre.labelEn}
                      </button>
                    );
                  })}
              </div>
              <p className="mt-2 text-xs text-[#a5d9e5]">
                {selectedGenres.length}/5{' '}
                {locale === 'ar'
                  ? 'أنواع مختارة · أول نوع هو الأساسي'
                  : 'selected · first is primary'}
              </p>
            </Field>
            <Field label={t('studio.language')} htmlFor="upload-language">
              <SearchableSelect
                id="upload-language"
                locale={locale}
                value={languageCode}
                onChange={setLanguageCode}
                options={[
                  { value: 'ar', label: 'العربية' },
                  { value: 'en', label: 'English' },
                  { value: 'fr', label: 'Français' },
                  { value: 'es', label: 'Español' },
                ]}
              />
            </Field>
          </div>
          <Field
            label={t('studio.moods')}
            hint={locale === 'ar' ? 'اختار لحد 5 حالات مزاجية' : 'Select up to 5 moods'}
          >
            <input
              type="search"
              value={moodSearch}
              onChange={(event) => setMoodSearch(event.target.value)}
              className="input mb-2 w-full"
              placeholder={locale === 'ar' ? 'ابحث عن حالة مزاجية…' : 'Search moods…'}
              aria-label={locale === 'ar' ? 'بحث في الحالات المزاجية' : 'Search moods'}
            />
            <div className="flex max-h-48 flex-wrap gap-2 overflow-y-auto">
              {moods
                .filter((mood) =>
                  `${mood.labelAr} ${mood.labelEn}`
                    .toLocaleLowerCase()
                    .includes(moodSearch.trim().toLocaleLowerCase()),
                )
                .map((mood) => {
                  const active = selectedMoods.includes(mood.id);
                  return (
                    <button
                      key={mood.id}
                      type="button"
                      onClick={() => toggleMood(mood.id)}
                      aria-pressed={active}
                      className={`rounded-pill border px-3 py-1.5 text-xs transition ${
                        active
                          ? 'border-primary bg-primary/20 text-ink'
                          : 'border-white/10 bg-white/5 text-muted hover:text-ink'
                      }`}
                    >
                      {locale === 'ar' ? mood.labelAr : mood.labelEn}
                    </button>
                  );
                })}
            </div>
            <p className="mt-2 text-xs text-[#a5d9e5]">
              {selectedMoods.length}/5{' '}
              {locale === 'ar' ? 'حالات مختارة' : 'moods selected'}
            </p>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('studio.productionType')} htmlFor="upload-production">
              <SearchableSelect
                id="upload-production"
                locale={locale}
                value={productionType}
                onChange={(next) => setProductionType(next as 'fully_ai' | 'ai_assisted')}
                options={[
                  { value: 'fully_ai', label: t('studio.fullyAi') },
                  { value: 'ai_assisted', label: t('studio.aiAssisted') },
                ]}
              />
            </Field>
            <Field label={t('studio.country')} htmlFor="upload-country">
              <input
                id="upload-country"
                className="input uppercase"
                maxLength={2}
                value={countryCode}
                onChange={(event) => setCountryCode(event.target.value.toUpperCase())}
                placeholder="EG"
              />
            </Field>
          </div>
          <button
            type="button"
            aria-expanded={advancedOpen}
            onClick={() => setAdvancedOpen(!advancedOpen)}
            className="flex w-full items-center justify-between rounded-xl border border-[#3c6e80]/60 bg-white/5 p-4 text-sm font-semibold text-[#c4e7ef]"
          >
            {locale === 'ar' ? 'تفاصيل إضافية (اختياري)' : 'Advanced details (optional)'}
            <span>{advancedOpen ? '−' : '+'}</span>
          </button>
          <div className={advancedOpen ? 'space-y-4' : 'hidden'}>
            <Field label={t('studio.aiTools')} htmlFor="upload-tools">
              <input
                id="upload-tools"
                className="input"
                maxLength={300}
                value={aiTools}
                onChange={(event) => setAiTools(event.target.value)}
                placeholder="Suno, Udio, custom model…"
              />
            </Field>
            <Field label={t('studio.lyrics')} htmlFor="upload-lyrics">
              <textarea
                id="upload-lyrics"
                className="input min-h-24 font-mono text-xs"
                value={lyrics}
                onChange={(event) => setLyrics(event.target.value)}
              />
            </Field>
            <Field label={t('studio.credits')} htmlFor="upload-credits">
              <textarea
                id="upload-credits"
                className="input min-h-16"
                value={credits}
                onChange={(event) => setCredits(event.target.value)}
              />
            </Field>
          </div>
        </div>
      </fieldset>
      <fieldset disabled={step !== 3} className={step === 3 ? 'space-y-5' : 'hidden'}>
        <div className="card relative space-y-4 p-5 has-[button[aria-expanded=true]]:z-50">
          <h2 className="text-sm font-bold uppercase tracking-wide text-muted">
            {t('studio.audioFile')}
          </h2>
          <Field
            label={t('studio.audioFile')}
            hint={
              locale === 'ar'
                ? `MP3 فقط · حتى ${Math.floor(maxUploadBytes / 1024 / 1024)} ميجابايت · المدة القصوى 15 دقيقة`
                : `MP3 only · up to ${Math.floor(maxUploadBytes / 1024 / 1024)} MB · max 15 min`
            }
          >
            <FileDropzone
              kind="audio"
              file={audioFile}
              onFile={handleAudioFile}
              locale={locale}
              required
            />
          </Field>
          <Field
            label={t('studio.artworkFile')}
            hint="PNG, JPEG, WEBP or GIF · under 5 MB"
          >
            <FileDropzone
              kind="image"
              file={artworkFile}
              onFile={setArtworkFile}
              locale={locale}
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-3">
            <Field label={t('studio.visibility')} htmlFor="upload-visibility">
              <SearchableSelect
                id="upload-visibility"
                locale={locale}
                value={visibility}
                onChange={(next) =>
                  setVisibility(next as 'public' | 'unlisted' | 'private')
                }
                options={[
                  { value: 'public', label: t('common.public') },
                  { value: 'unlisted', label: t('common.unlisted') },
                  { value: 'private', label: t('common.private') },
                ]}
              />
            </Field>
            <Field label={t('studio.releaseDate')} htmlFor="upload-release">
              <input
                id="upload-release"
                type="datetime-local"
                className="input"
                value={releaseAt}
                onChange={(event) => setReleaseAt(event.target.value)}
              />
            </Field>
            <Field label={t('studio.accent')} htmlFor="upload-accent">
              <input
                id="upload-accent"
                type="color"
                className="input h-10 p-1"
                value={artworkAccent}
                onChange={(event) => setArtworkAccent(event.target.value)}
              />
            </Field>
          </div>
          <div className="rounded-2xl border border-[#3c6e80]/60 bg-gradient-to-br from-[#1b3a46] to-[#152d39] p-4">
            <p className="mb-3 text-xs font-bold tracking-widest text-[#c4e7ef]">
              {locale === 'ar' ? 'معاينة الأغنية' : 'TRACK PREVIEW'}
            </p>
            <div className="flex items-center gap-4">
              <div
                className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-xl text-3xl text-white"
                style={{ backgroundColor: artworkAccent }}
              >
                {artworkPreviewUrl ? (
                  <img
                    src={artworkPreviewUrl}
                    alt={locale === 'ar' ? 'غلاف الأغنية' : 'Track artwork'}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  '♫'
                )}
              </div>
              <div className="min-w-0">
                <p className="truncate font-bold text-white">
                  {title || 'Untitled track'}
                </p>
                <p className="text-sm text-white/60">
                  {artists.find((a) => a.id === artistId)?.name || 'Oddio Artist'}
                </p>
                <p className="mt-1 text-xs text-[#c4e7ef]">
                  {audioFile
                    ? audioFile.name
                    : locale === 'ar'
                      ? 'ارفع ملف MP3 للمتابعة'
                      : 'Add an MP3 to continue'}
                </p>
              </div>
            </div>
            {audioPreviewUrl && (
              <audio className="mt-4 w-full" controls src={audioPreviewUrl} />
            )}
          </div>
          <fieldset className="space-y-3 rounded-2xl border border-primary/25 bg-primary/5 p-4">
            <legend className="px-1 text-sm font-bold text-ink">
              {locale === 'ar' ? 'إقرار حقوق المحتوى' : 'Creator rights declaration'}
            </legend>
            <label className="flex cursor-pointer items-start gap-3 text-sm leading-6 text-ink">
              <input
                type="checkbox"
                checked={rightsConfirmed}
                onChange={(event) => setRightsConfirmed(event.target.checked)}
                required
                className="mt-1 h-5 w-5 shrink-0 accent-primary"
              />
              <span>
                {locale === 'ar'
                  ? 'بأكد إن معايا حق نشر وتوزيع الأغنية والكلمات والصورة وأي مواد مستخدمة.'
                  : 'I confirm I have permission to publish and distribute this music, lyrics, artwork and every included asset.'}
              </span>
            </label>
            <label className="flex cursor-pointer items-start gap-3 text-sm leading-6 text-ink">
              <input
                type="checkbox"
                checked={voiceConfirmed}
                onChange={(event) => setVoiceConfirmed(event.target.checked)}
                required
                className="mt-1 h-5 w-5 shrink-0 accent-primary"
              />
              <span>
                {locale === 'ar'
                  ? 'بأكد إني ماقلدتش صوت أو شكل شخص حقيقي من غير إذنه، وإن عندي الموافقات اللازمة لو مستخدم شبهه أو صوته.'
                  : 'I confirm I have not impersonated a real person without permission and have the required consent for any recognizable voice or likeness.'}
              </span>
            </label>
            <p className="text-xs leading-5 text-muted">
              {locale === 'ar'
                ? 'الإقرار بيتسجل للمراجعة، لكنه مش إثبات تلقائي للترخيص. الأغنية هتخضع لمراجعة قبل النشر.'
                : 'This declaration is recorded for audit; it does not prove licensing. Every submission remains subject to moderation.'}
            </p>
          </fieldset>
          {uploadPercent !== null ? (
            <div
              className="space-y-2 rounded-xl border border-primary/25 bg-primary/5 p-3"
              role="status"
              aria-live="polite"
            >
              <div className="flex items-center justify-between gap-3 text-sm">
                <span>
                  {locale === 'ar'
                    ? 'رفع الصوت إلى Cloudflare R2'
                    : 'Uploading audio to Cloudflare R2'}
                </span>
                <span className="tabular-nums">{uploadPercent}%</span>
              </div>
              <progress
                className="h-2 w-full accent-primary"
                max={100}
                value={uploadPercent}
              />
              {uploadRequest.current && uploadPercent < 100 ? (
                <button
                  type="button"
                  onClick={() => uploadRequest.current?.abort()}
                  className="min-h-10 rounded-lg border border-rose-400/40 px-3 text-xs text-rose-200"
                >
                  {locale === 'ar' ? 'إلغاء الرفع' : 'Cancel upload'}
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      </fieldset>
      <p className="text-xs leading-relaxed text-muted">
        {locale === 'ar'
          ? 'التفاصيل بتتحفظ على الجهاز. لو رفع ملف MP3 بحجم 8 ميجابايت أو أكثر اتقطع، اختار نفس الملف تاني لاستكمال الأجزاء الناقصة لو جلسة الرفع لسه صالحة. الملفات الأقل من 8 ميجابايت بتبدأ من الأول. الغلاف لازم تختاره تاني.'
          : 'Details save on this device. For interrupted uploads of 8 MB or more, reselect the exact same MP3 to resume remaining R2 parts (if the session is still valid). Files under 8 MB restart from the beginning. Artwork must be selected again.'}
      </p>
      <div className="sticky bottom-3 z-20 flex w-full min-w-0 flex-nowrap items-stretch gap-3 rounded-2xl border border-[#3c6e80]/60 bg-[#142a33]/95 p-3 shadow-xl backdrop-blur">
        {step > 1 && (
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              setStep(step === 3 ? 2 : 1);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="min-h-11 shrink-0 rounded-xl border border-white/20 px-4 py-3 text-sm font-bold text-white sm:px-5"
          >
            {locale === 'ar' ? 'رجوع' : 'Back'}
          </button>
        )}
        {step === 3 ? (
          <button
            type="submit"
            disabled={
              pending ||
              isOffline ||
              quotaRemaining <= 0 ||
              !audioFile ||
              !rightsConfirmed ||
              !voiceConfirmed
            }
            className="min-h-11 min-w-0 flex-1 rounded-xl border border-[#579aaf] bg-[#1a6077] px-5 py-3 text-sm font-extrabold text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            {pending
              ? locale === 'ar'
                ? 'جار الرفع...'
                : 'Uploading...'
              : locale === 'ar'
                ? 'تأكيد رفع الأغنية'
                : 'Confirm & upload track'}
          </button>
        ) : null}
        {step < 3 && (
          <button
            type="button"
            onClick={() => {
              if (step === 1 && !artistId) {
                toast(
                  locale === 'ar' ? 'اختار الفنان أولًا' : 'Select an artist first',
                  'error',
                );
                return;
              }
              if (step === 2 && (!title.trim() || !genreId)) {
                toast(
                  locale === 'ar'
                    ? 'اكتب اسم الأغنية واختار نوع موسيقي واحد على الأقل.'
                    : 'Enter a track title and choose at least one genre.',
                  'error',
                );
                return;
              }
              setStep(step === 1 ? 2 : 3);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="min-h-11 min-w-0 flex-1 rounded-xl bg-gradient-to-r from-[#16536a] to-[#277a90] px-3 py-3 text-sm font-bold text-white sm:px-5"
          >
            {locale === 'ar' ? 'متابعة' : 'Continue →'}
          </button>
        )}
      </div>
    </form>
  );
}
