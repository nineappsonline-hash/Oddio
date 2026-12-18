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
import { readMp3Genre, matchMp3Genre } from '@/lib/mp3-genre';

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
  const [genreDetection, setGenreDetection] = useState<
    'idle' | 'reading' | 'found' | 'missing'
  >('idle');
  const genreScanId = useRef(0);
  const autoGenreId = useRef<string | null>(null);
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
    void fetch('/api/studio/uploads/policy', { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error('Upload policy unavailable');
        return (await response.json()) as { maxUploadBytes: number };
      })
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
    autoGenreId.current = null;
    setGenreDetection('idle');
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
    const scan = ++genreScanId.current;
    setAudioFile(file);
    const previouslyAutomatic = autoGenreId.current;
    autoGenreId.current = null;
    if (previouslyAutomatic) {
      setSelectedGenres((current) => current.filter((id) => id !== previouslyAutomatic));
      setGenreId((current) => (current === previouslyAutomatic ? '' : current));
    }
    if (!file) {
      setGenreDetection('idle');
      return;
    }
    if (!title.trim())
      setTitle(
        file.name
          .replace(/\.mp3$/i, '')
          .replace(/[_-]+/g, ' ')
          .trim()
          .slice(0, 160),
      );
    setGenreDetection('reading');
    void readMp3Genre(file)
      .then((raw) => {
        if (scan !== genreScanId.current) return;
        const genre = raw ? matchMp3Genre(raw, genres) : null;
        if (!genre) {
          setGenreDetection('missing');
          return;
        }
        if (selectedGenres.length && !previouslyAutomatic) {
          setGenreDetection('idle');
          return;
        }
        autoGenreId.current = genre.id;
        setSelectedGenres([genre.id]);
        setGenreId(genre.id);
        setGenreDetection('found');
        setGenreSearch('');
      })
      .catch(() => {
        if (scan === genreScanId.current) setGenreDetection('missing');
      });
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
    if (!artistId || !title.trim()) {
      toast(
        locale === 'ar'
          ? 'راجع اسم الفنان واسم الأغنية.'
          : 'Review the artist and track title.',
        'error',
      );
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
    <form
      onSubmit={onSubmit}
      className="studio-upload-simple mx-auto max-w-4xl space-y-5"
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[.14em] text-[#a9a9a9]">
            {locale === 'ar' ? 'ارفع أغنيتك' : 'NEW RELEASE'}
          </p>
          <h2 className="mt-2 text-2xl font-extrabold text-white">
            {locale === 'ar' ? 'ارفع أغنيتك بسهولة' : 'Get your track ready'}
          </h2>
          <p className="mt-2 text-sm text-muted">
            {locale === 'ar'
              ? 'الملف، اسم الأغنية، النوع والحقوق. والباقي اختياري.'
              : 'Just the audio, a few basics and your confirmation.'}
          </p>
        </div>
        <span className="rounded-full border border-[#424242] bg-[#222] px-3 py-2 text-xs text-[#c7c7c7]">
          {locale === 'ar'
            ? `متاح ${quotaRemaining} رفع اليوم`
            : `${quotaRemaining} uploads left today`}
        </span>
      </header>
      {quotaRemaining <= 0 && (
        <p
          role="alert"
          className="rounded-xl border border-[#75614a] bg-[#34291f] p-3 text-sm text-[#e8d2b1]"
        >
          {locale === 'ar'
            ? 'وصلت لحد الرفع اليومي. تقدر تكمل البيانات وتستنى تجديد الحصة.'
            : 'Daily upload limit reached. You can prepare the details, but cannot submit yet.'}
        </p>
      )}
      {isOffline && (
        <p
          role="alert"
          className="rounded-xl border border-[#755a4c] bg-[#30221f] p-3 text-sm text-[#eed0c3]"
        >
          {locale === 'ar'
            ? 'مفيش إنترنت حاليًا. البيانات محفوظة على جهازك؛ حاول بعد الاتصال.'
            : 'You are offline. Your text details are saved on this device.'}
        </p>
      )}
      <section
        className="rounded-xl border border-line bg-surface p-3 sm:p-5"
        aria-labelledby="studio-upload-audio-heading"
      >
        <div className="mb-4 flex items-center gap-3">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-raised text-sm font-semibold text-cyan">
            1
          </span>
          <h3 id="studio-upload-audio-heading" className="text-lg font-bold text-white">
            {locale === 'ar' ? 'اختار ملف الأغنية' : 'Choose your audio'}
          </h3>
        </div>
        <Field
          label={t('studio.audioFile')}
          hint={
            locale === 'ar'
              ? `MP3 فقط · لحد ${Math.floor(maxUploadBytes / 1024 / 1024)} ميجابايت`
              : `MP3 · up to ${Math.floor(maxUploadBytes / 1024 / 1024)} MB`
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
        {audioFile && (
          <div className="mt-4 rounded-xl border border-[#404040] bg-[#242424] p-3">
            <p className="truncate text-sm font-semibold text-white">{audioFile.name}</p>
            <p className="mt-1 text-xs text-muted">
              {(audioFile.size / 1024 / 1024).toFixed(1)} MB
            </p>
            {audioPreviewUrl && (
              <audio
                controls
                preload="metadata"
                src={audioPreviewUrl}
                className="mt-3 w-full"
              />
            )}
          </div>
        )}
      </section>
      <section
        className="rounded-xl border border-line bg-surface p-3 sm:p-5"
        aria-labelledby="studio-upload-basics-heading"
      >
        <div className="mb-5 flex items-center gap-3">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-raised text-sm font-semibold text-cyan">
            2
          </span>
          <h3 id="studio-upload-basics-heading" className="text-lg font-bold text-white">
            {locale === 'ar' ? 'معلومات أساسية' : 'Track basics'}
          </h3>
        </div>
        <div className="space-y-5">
          <Field label={t('studio.trackTitle')} htmlFor="upload-title">
            <input
              id="upload-title"
              required
              maxLength={160}
              className="input min-h-11 w-full"
              placeholder={locale === 'ar' ? 'اسم الأغنية' : 'Track title'}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </Field>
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
            <Field
              label={t('studio.genre')}
              hint={
                locale === 'ar' ? 'اختار نوع واحد على الأقل' : 'Choose at least one genre'
              }
            >
              <input
                type="search"
                className="input mb-2 w-full"
                value={genreSearch}
                onChange={(e) => setGenreSearch(e.target.value)}
                placeholder={locale === 'ar' ? 'ابحث عن النوع…' : 'Search genres…'}
                aria-label={locale === 'ar' ? 'بحث في الأنواع' : 'Search genres'}
              />
              {audioFile && (
                <p role="status" className="mb-2 text-xs text-[#c4c4c4]">
                  {genreDetection === 'reading'
                    ? locale === 'ar'
                      ? 'بنفحص بيانات الأغنية لتحديد النوع تلقائيًا…'
                      : 'Checking the MP3 genre tag…'
                    : genreDetection === 'found'
                      ? locale === 'ar'
                        ? '✓ النوع اتحدد من بيانات ملف MP3. تقدر تغيّره.'
                        : '✓ Auto-filled from MP3 metadata. You can change it.'
                      : genreDetection === 'missing'
                        ? locale === 'ar'
                          ? 'الملف مفيهوش Genre معروف. اختار النوع بنفسك.'
                          : 'No recognized genre tag found. Please choose a genre.'
                        : locale === 'ar'
                          ? 'تقدر تغيّر النوع المختار.'
                          : 'You can adjust the selected genre.'}
                </p>
              )}
              <div className="flex max-h-32 flex-wrap gap-2 overflow-y-auto rounded-xl border border-line bg-background p-3">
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
                        className={`min-h-9 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${active ? 'border-cyan bg-cyan/20 text-ink' : 'border-line bg-raised text-ink hover:bg-white/10'}`}
                      >
                        {active ? '✓ ' : '+ '}
                        {locale === 'ar' ? genre.labelAr : genre.labelEn}
                      </button>
                    );
                  })}
              </div>
            </Field>
          </div>
        </div>
      </section>
      <details className="studio-upload-optional rounded-xl border border-line bg-surface p-3 sm:p-5">
        <summary className="cursor-pointer text-sm font-bold text-[#e3e3e3]">
          {locale === 'ar' ? 'تفاصيل إضافية (اختياري)' : 'More options (optional)'}
        </summary>
        <div className="mt-5 space-y-5 border-t border-line pt-5">
          <div className="grid gap-4 sm:grid-cols-2">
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
          <Field label={t('studio.artworkFile')} hint="PNG, JPEG, WEBP, GIF · under 5 MB">
            <FileDropzone
              kind="image"
              file={artworkFile}
              onFile={setArtworkFile}
              locale={locale}
            />
          </Field>
          {artworkPreviewUrl && (
            <img
              src={artworkPreviewUrl}
              alt={locale === 'ar' ? 'معاينة الغلاف' : 'Artwork preview'}
              className="h-24 w-24 rounded-xl object-cover"
            />
          )}
          <Field label={t('studio.description')} htmlFor="upload-description">
            <textarea
              id="upload-description"
              className="input min-h-20 w-full"
              maxLength={2000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </Field>
          <Field
            label={t('studio.moods')}
            hint={locale === 'ar' ? 'اختار لحد 5 حالات مزاجية' : 'Choose up to 5 moods'}
          >
            <input
              type="search"
              className="input mb-2 w-full"
              value={moodSearch}
              onChange={(e) => setMoodSearch(e.target.value)}
              placeholder={locale === 'ar' ? 'ابحث عن المود…' : 'Search moods…'}
              aria-label={locale === 'ar' ? 'بحث في المود' : 'Search moods'}
            />
            <div className="flex max-h-40 flex-wrap gap-2 overflow-y-auto">
              {moods
                .filter((mood) =>
                  `${mood.labelAr} ${mood.labelEn}`
                    .toLocaleLowerCase()
                    .includes(moodSearch.trim().toLocaleLowerCase()),
                )
                .map((mood) => (
                  <button
                    key={mood.id}
                    type="button"
                    onClick={() => toggleMood(mood.id)}
                    aria-pressed={selectedMoods.includes(mood.id)}
                    className={`min-h-9 rounded-full border px-3 py-1.5 text-xs ${selectedMoods.includes(mood.id) ? 'border-cyan bg-cyan/20 text-ink' : 'border-line bg-raised text-ink'}`}
                  >
                    {locale === 'ar' ? mood.labelAr : mood.labelEn}
                  </button>
                ))}
            </div>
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
                onChange={(e) => setCountryCode(e.target.value.toUpperCase())}
                placeholder="EG"
              />
            </Field>
          </div>
          <Field label={t('studio.aiTools')} htmlFor="upload-tools">
            <input
              id="upload-tools"
              className="input w-full"
              maxLength={300}
              value={aiTools}
              onChange={(e) => setAiTools(e.target.value)}
              placeholder="Suno, Udio…"
            />
          </Field>
          <Field label={t('studio.lyrics')} htmlFor="upload-lyrics">
            <textarea
              id="upload-lyrics"
              className="input min-h-24 w-full"
              value={lyrics}
              onChange={(e) => setLyrics(e.target.value)}
            />
          </Field>
          <Field label={t('studio.credits')} htmlFor="upload-credits">
            <textarea
              id="upload-credits"
              className="input min-h-20 w-full"
              value={credits}
              onChange={(e) => setCredits(e.target.value)}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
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
                className="input w-full"
                value={releaseAt}
                onChange={(e) => setReleaseAt(e.target.value)}
              />
            </Field>
          </div>
          <Field label={t('studio.accent')} htmlFor="upload-accent">
            <input
              id="upload-accent"
              type="color"
              className="input h-11 w-20 p-1"
              value={artworkAccent}
              onChange={(e) => setArtworkAccent(e.target.value)}
            />
          </Field>
        </div>
      </details>
      <section
        className="rounded-xl border border-line bg-surface p-3 sm:p-5"
        aria-labelledby="studio-upload-rights-heading"
      >
        <div className="mb-4 flex items-center gap-3">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-raised text-sm font-semibold text-cyan">
            3
          </span>
          <h3 id="studio-upload-rights-heading" className="text-lg font-bold text-white">
            {locale === 'ar' ? 'تأكيد الحقوق' : 'Confirm your rights'}
          </h3>
        </div>
        <div className="space-y-4">
          <label className="flex cursor-pointer items-start gap-3 text-sm leading-6 text-[#ededed]">
            <input
              type="checkbox"
              className="mt-1 h-5 w-5 shrink-0 accent-cyan"
              checked={rightsConfirmed}
              onChange={(e) => setRightsConfirmed(e.target.checked)}
              required
            />
            <span>
              {locale === 'ar'
                ? 'بأكد إن معايا الحق في نشر الأغنية والكلمات والغلاف وكل المواد المستخدمة.'
                : 'I have the rights to publish this track, lyrics, artwork and other assets.'}
            </span>
          </label>
          <label className="flex cursor-pointer items-start gap-3 text-sm leading-6 text-[#ededed]">
            <input
              type="checkbox"
              className="mt-1 h-5 w-5 shrink-0 accent-cyan"
              checked={voiceConfirmed}
              onChange={(e) => setVoiceConfirmed(e.target.checked)}
              required
            />
            <span>
              {locale === 'ar'
                ? 'بأكد إني ما استخدمتش صوت أو شكل شخص حقيقي بدون موافقته.'
                : 'I have consent for any recognizable real person’s voice or likeness.'}
            </span>
          </label>
          <p className="text-xs leading-5 text-muted">
            {locale === 'ar'
              ? 'الأغنية بتتراجع قبل النشر، والإقرار مش إثبات تلقائي للترخيص.'
              : 'Submissions are reviewed before publishing. Confirmation does not prove licensing.'}
          </p>
        </div>
      </section>
      {uploadPercent !== null && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-xl border border-[#424242] bg-[#222] p-4"
        >
          <div className="flex justify-between gap-3 text-sm">
            <span>
              {locale === 'ar'
                ? 'جار رفع الملف إلى Cloudflare R2'
                : 'Uploading to Cloudflare R2'}
            </span>
            <span>{uploadPercent}%</span>
          </div>
          <progress className="mt-3 h-2 w-full" max={100} value={uploadPercent} />
          {uploadRequest.current && uploadPercent < 100 && (
            <button
              type="button"
              onClick={() => uploadRequest.current?.abort()}
              className="mt-2 min-h-10 rounded-xl border border-[#777] px-4 text-xs"
            >
              {locale === 'ar' ? 'إلغاء الرفع' : 'Cancel upload'}
            </button>
          )}
        </div>
      )}
      <div className="rounded-xl border border-line bg-surface p-3">
        <button
          type="submit"
          disabled={
            pending ||
            isOffline ||
            quotaRemaining <= 0 ||
            !audioFile ||
            !artistId ||
            !title.trim() ||
            !selectedGenres.length ||
            !rightsConfirmed ||
            !voiceConfirmed
          }
          className="min-h-12 w-full rounded-xl bg-cyan px-5 text-sm font-semibold text-background transition-colors hover:bg-primary-strong disabled:cursor-not-allowed disabled:opacity-40"
        >
          {pending
            ? locale === 'ar'
              ? 'جار الرفع…'
              : 'Uploading…'
            : locale === 'ar'
              ? 'ارفع الأغنية للمراجعة'
              : 'Submit track for review'}
        </button>
        <p className="mt-2 text-center text-[11px] text-muted">
          {locale === 'ar'
            ? 'بياناتك محفوظة تلقائيًا على الجهاز. الملف لازم تختاره تاني لو قفلت الصفحة.'
            : 'Details autosave on this device. Files must be reselected after reloading.'}
        </p>
      </div>
    </form>
  );
}
