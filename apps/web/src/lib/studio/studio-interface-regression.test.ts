import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const fromSource = (path: string) =>
  readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

describe('Creator workspace visual shell integration', () => {
  it('replaces the legacy site chrome and listening rail on every studio route', () => {
    const shell = fromSource('components/layout/AppShell.tsx');
    const css = fromSource('components/layout/magicpath-home-shell.css');
    const studio = fromSource('app/[locale]/studio/layout.tsx');
    expect(shell).toContain('pathname.startsWith(`/${locale}/studio/`)');
    expect(shell).toContain('adminMode || studioMode ? null');
    expect(shell).toContain('studio-live-workspace');
    expect(shell).toContain('workspace="studio"');
    expect(shell).toContain('studio-player-dock');
    expect(shell).toContain('!adminMode && !studioMode');
    expect(css).toContain('.studio-live-workspace .studio-player-dock .mp2-player');
    expect(studio).toContain('<StudioNavigation locale={locale}/>');
  });
});

describe('Artist Studio access, data and navigation regressions', () => {
  it('requires artist manager role to access Studio content', () => {
    const shell = fromSource('app/[locale]/studio/layout.tsx');
    expect(shell).toContain('if(!user.isArtistManager)');
    const dashboard = fromSource('app/[locale]/studio/page.tsx');
    expect(dashboard).toContain('if (!user.isArtistManager) redirect');
  });

  it.each(['artists', 'albums', 'analytics', 'verification'])(
    '%s uses Supabase rather than demo JSON in production',
    (page) => {
      const source = fromSource(`app/[locale]/studio/${page}/page.tsx`);
      expect(source).toContain('loadDbFromSupabase');
      expect(source).toMatch(
        /demoMode\s*\?\s*readDb\(\)\s*:\s*await loadDbFromSupabase\(\)/,
      );
    },
  );

  it('makes upload, podcasts, artist insights and verification discoverable', () => {
    const navigation = fromSource('components/studio/StudioNavigation.tsx');
    expect(navigation).toContain("href:'/studio/tracks/new'");
    expect(navigation).toContain("href:'/podcasts/manage'");
    expect(navigation).toContain("href:'/studio/insights'");
    expect(navigation).toContain("href:'/studio/verification'");
  });

  it('preserves preview and submission controls for real tracks', () => {
    const dashboard = fromSource('app/[locale]/studio/page.tsx');
    expect(dashboard).toContain('StudioTrackActions');
    expect(dashboard).toContain('/api/studio/tracks/${track.id}/preview');
  });

  it('does not display migration failure when only the artist profile is missing', () => {
    const podcast = fromSource('app/[locale]/podcasts/manage/page.tsx');
    expect(podcast).toContain(') : !ready ? (');
  });

  it('uses the official Oddio logo and no purple defaults in new artist uploads', () => {
    const navigation = fromSource('components/studio/StudioNavigation.tsx');
    const form = fromSource('components/studio/StudioForms.tsx');
    const upload = fromSource('components/studio/UploadForm.tsx');
    expect(navigation).toContain('/oddio-gradient-play-logo.png');
    expect(form).toContain('#084C61');
    expect(upload).toContain('#084C61');
  });
  it('keeps the final upload action accessible with a daily quota guard', () => {
    const upload = fromSource('components/studio/UploadForm.tsx');
    expect(upload).toContain('quotaRemaining <= 0');
    expect(upload).toContain('Confirm & upload track');
    expect(upload).toContain('step === 3 ? (');
  });

  it('validates creator profile links before saving', () => {
    const form = fromSource('components/studio/StudioForms.tsx');
    expect(form).toContain('customSlug');
    expect(form).toContain('setSlug(slugify(event.target.value))');
    expect(form).toContain('malformedSocial');
    expect(form).toContain('normalizedSlug');
  });

  it('does not bypass upload steps when Enter submits the form', () => {
    const upload = fromSource('components/studio/UploadForm.tsx');
    expect(upload).toContain('if (step === 1) {');
    expect(upload).toContain('if (step === 2) {');
    expect(upload).toContain('if (!title.trim() || !selectedGenres.length)');
    expect(upload).toContain('setStep(3)');
  });

  it('filters music library by review status and preserves localized track links', () => {
    const page = fromSource('app/[locale]/studio/tracks/page.tsx');
    expect(page).toContain('filteredTracks');
    expect(page).toContain('name="status"');
    expect(page).toContain('name="sort"');
    expect(page).toContain('href={`/${locale}/tracks/${track.id}-${track.slug}`}');
  });

  it('explains resumable upload limits and avoids duplicate submit buttons', () => {
    const form = fromSource('components/studio/UploadForm.tsx');
    expect(form).toContain('beforeunload');
    expect(form).toContain("window.addEventListener('offline', syncNetwork)");
    expect(form).toContain('Files under 8 MB restart from the beginning');
    expect(form).toContain('isOffline || quotaRemaining <= 0');
    expect(form).toContain('Confirm & upload track');
    expect(form).not.toContain("{t('studio.upload')}");
  });

  it('requires explicit confirmation before sending music for review', () => {
    const actions = fromSource('components/studio/StudioTrackActions.tsx');
    expect(actions).toContain('role="alertdialog"');
    expect(actions).toContain('Confirm submission');
    expect(actions).toContain('setConfirmOpen(true)');
  });

  it('persists artist review submissions to Supabase outside demo mode', () => {
    const route = fromSource('app/api/studio/tracks/[id]/submit/route.ts');
    expect(route).toContain('if (demoMode)');
    expect(route).toContain('submitTrackForReview(after, user, id)');
    expect(route).toContain('await persistChanges(before, after)');
    expect(route).toContain('assertSameOrigin(request)');
  });

  it('shows artist-specific next steps for review decisions', () => {
    const tracks = fromSource('app/[locale]/studio/tracks/page.tsx');
    expect(tracks).toContain('Next step');
    expect(tracks).toContain("track.reviewStatus === 'changes_requested'");
    expect(tracks).toContain("track.reviewStatus === 'pending_review'");
    expect(tracks).toContain("track.reviewStatus === 'rejected'");
  });

  it('keeps podcast publisher in petroleum palette', () => {
    const publisher = fromSource('components/podcasts/PodcastPublisher.tsx');
    expect(publisher).toContain('#16586e');
    expect(publisher).not.toContain('#7c4dff');
  });
});
