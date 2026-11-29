import { describe, expect, it } from 'vitest';

// Compare source snippets without depending on Prettier's whitespace choices.
// Regex assertions still run against the original source text.
function expectCode(actual: string) {
  const condensed = (value: string) => value.replace(/\s+/g, '');
  return {
    toContain(fragment: string) {
      expect(condensed(actual)).toContain(condensed(fragment));
    },
    toMatch(pattern: RegExp) {
      expect(actual).toMatch(pattern);
    },
    not: {
      toContain(fragment: string) {
        expect(condensed(actual)).not.toContain(condensed(fragment));
      },
      toMatch(pattern: RegExp) {
        expect(actual).not.toMatch(pattern);
      },
    },
  };
}

import { readFileSync } from 'node:fs';

const fromSource = (path: string) =>
  readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

describe('Creator workspace visual shell integration', () => {
  it('replaces the legacy site chrome and listening rail on every studio route', () => {
    const shell = fromSource('components/layout/AppShell.tsx');
    const css = fromSource('components/layout/magicpath-home-shell.css');
    const studio = fromSource('app/[locale]/studio/layout.tsx');
    expectCode(shell).toContain('pathname.startsWith(`/${locale}/studio/`)');
    expectCode(shell).toContain('adminMode || studioMode ? null');
    expectCode(shell).toContain('studio-live-workspace');
    expectCode(shell).toContain('workspace="studio"');
    expectCode(shell).toContain('studio-player-dock');
    expectCode(shell).toContain('!adminMode && !studioMode');
    expectCode(css).toContain('.studio-live-workspace .studio-player-dock .mp2-player');
    expectCode(studio).toContain('<StudioNavigation locale={locale}/>');
  });
});

describe('Artist Studio access, data and navigation regressions', () => {
  it('requires artist manager role to access Studio content', () => {
    const shell = fromSource('app/[locale]/studio/layout.tsx');
    expectCode(shell).toContain('if(!user.isArtistManager)');
    const dashboard = fromSource('app/[locale]/studio/page.tsx');
    expectCode(dashboard).toContain('if (!user.isArtistManager) redirect');
  });

  it.each(['artists', 'albums', 'analytics', 'verification'])(
    '%s uses Supabase rather than demo JSON in production',
    (page) => {
      const source = fromSource(`app/[locale]/studio/${page}/page.tsx`);
      expectCode(source).toContain('loadDbFromSupabase');
      expectCode(source).toMatch(
        /demoMode\s*\?\s*readDb\(\)\s*:\s*await loadDbFromSupabase\(\)/,
      );
    },
  );

  it('makes upload, podcasts, artist insights and verification discoverable', () => {
    const navigation = fromSource('components/studio/StudioNavigation.tsx');
    expectCode(navigation).toContain("href:'/studio/tracks/new'");
    expectCode(navigation).toContain("href:'/podcasts/manage'");
    expectCode(navigation).toContain("href:'/studio/insights'");
    expectCode(navigation).toContain("href:'/studio/verification'");
  });

  it('preserves preview and submission controls for real tracks', () => {
    const dashboard = fromSource('app/[locale]/studio/page.tsx');
    expectCode(dashboard).toContain('StudioTrackActions');
    expectCode(dashboard).toContain('/api/studio/tracks/${track.id}/preview');
  });

  it('does not display migration failure when only the artist profile is missing', () => {
    const podcast = fromSource('app/[locale]/podcasts/manage/page.tsx');
    expectCode(podcast).toContain(') : !ready ? (');
  });

  it('uses the official Oddio logo and no purple defaults in new artist uploads', () => {
    const navigation = fromSource('components/studio/StudioNavigation.tsx');
    const form = fromSource('components/studio/StudioForms.tsx');
    const upload = fromSource('components/studio/UploadForm.tsx');
    expectCode(navigation).toContain('/oddio-gradient-play-logo.png');
    expectCode(form).toContain('#084C61');
    expectCode(upload).toContain('#084C61');
  });
  it('keeps the final upload action accessible with a daily quota guard', () => {
    const upload = fromSource('components/studio/UploadForm.tsx');
    expectCode(upload).toContain('quotaRemaining <= 0');
    expectCode(upload).toContain('Confirm & upload track');
    expectCode(upload).toContain('step === 3 ? (');
  });

  it('validates creator profile links before saving', () => {
    const form = fromSource('components/studio/StudioForms.tsx');
    expectCode(form).toContain('customSlug');
    expectCode(form).toContain('setSlug(slugify(event.target.value))');
    expectCode(form).toContain('malformedSocial');
    expectCode(form).toContain('normalizedSlug');
  });

  it('does not bypass upload steps when Enter submits the form', () => {
    const upload = fromSource('components/studio/UploadForm.tsx');
    expectCode(upload).toContain('if (step === 1) {');
    expectCode(upload).toContain('if (step === 2) {');
    expectCode(upload).toContain('if (!title.trim() || !selectedGenres.length)');
    expectCode(upload).toContain('setStep(3)');
  });

  it('filters music library by review status and preserves localized track links', () => {
    const page = fromSource('app/[locale]/studio/tracks/page.tsx');
    expectCode(page).toContain('filteredTracks');
    expectCode(page).toContain('name="status"');
    expectCode(page).toContain('name="sort"');
    expectCode(page).toContain('href={`/${locale}/tracks/${track.id}-${track.slug}`}');
  });

  it('explains resumable upload limits and avoids duplicate submit buttons', () => {
    const form = fromSource('components/studio/UploadForm.tsx');
    expectCode(form).toContain('beforeunload');
    expectCode(form).toContain("window.addEventListener('offline', syncNetwork)");
    expectCode(form).toContain('Files under 8 MB restart from the beginning');
    expectCode(form).toContain('isOffline || quotaRemaining <= 0');
    expectCode(form).toContain('Confirm & upload track');
    expectCode(form).not.toContain("{t('studio.upload')}");
  });

  it('requires explicit confirmation before sending music for review', () => {
    const actions = fromSource('components/studio/StudioTrackActions.tsx');
    expectCode(actions).toContain('role="alertdialog"');
    expectCode(actions).toContain('Confirm submission');
    expectCode(actions).toContain('setConfirmOpen(true)');
  });

  it('persists artist review submissions to Supabase outside demo mode', () => {
    const route = fromSource('app/api/studio/tracks/[id]/submit/route.ts');
    expectCode(route).toContain('if (demoMode)');
    expectCode(route).toContain('submitTrackForReview(after, user, id)');
    expectCode(route).toContain('await persistChanges(before, after)');
    expectCode(route).toContain('assertSameOrigin(request)');
  });

  it('shows artist-specific next steps for review decisions', () => {
    const tracks = fromSource('app/[locale]/studio/tracks/page.tsx');
    expectCode(tracks).toContain('Next step');
    expectCode(tracks).toContain("track.reviewStatus === 'changes_requested'");
    expectCode(tracks).toContain("track.reviewStatus === 'pending_review'");
    expectCode(tracks).toContain("track.reviewStatus === 'rejected'");
  });

  it('keeps podcast publisher in petroleum palette', () => {
    const publisher = fromSource('components/podcasts/PodcastPublisher.tsx');
    expectCode(publisher).toContain('#16586e');
    expectCode(publisher).not.toContain('#7c4dff');
  });
});
