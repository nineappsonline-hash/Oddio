import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const source = (path: string) =>
  readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

describe('Oddio compact visual system', () => {
  it('filters unpublished tracks by real publication state', () => {
    const tracks = source('app/[locale]/studio/tracks/page.tsx');
    expect(tracks).toContain(
      "status === 'unpublished' ? track.publishStatus !== 'published'",
    );
    expect(tracks).toContain("{key: 'unpublished'");
    expect(tracks).toContain('<option value="unpublished">');
  });

  it('keeps mini player menus and annual rewind off the legacy purple palette', () => {
    const mini = source('components/player/PlayerBar.tsx');
    const rewind = source('app/[locale]/library/rewind/page.tsx');
    expect(mini).not.toContain('#24202d');
    expect(rewind).not.toMatch(/violet-[0-9]/);
  });

  it('applies compact workspaces to both protected dashboards and podcast publishing', () => {
    expect(source('app/[locale]/admin/layout.tsx')).toContain('oddio-compact-workspace');
    expect(source('app/[locale]/studio/layout.tsx')).toContain('oddio-compact-workspace');
    expect(source('app/[locale]/podcasts/manage/page.tsx')).toContain(
      'oddio-compact-workspace',
    );
  });

  it('keeps liked tracks navigation anchored to the relevant library section', () => {
    const account = source('components/settings/AccountChrome.tsx');
    expect(account).toContain("{href:'/library#liked',en:'Liked tracks'");
  });
  it('uses shared compact tokens and keeps public podcast discovery on the petroleum palette', () => {
    const css = source('app/globals.css');
    const creators = source('app/[locale]/podcasts/creators/page.tsx');
    const category = source('app/[locale]/podcasts/categories/[slug]/page.tsx');
    expect(css).toContain('--oddio-density-row:56px');
    expect(css).toContain('.oddio-ui-surface');
    expect(creators).not.toContain('#241b2d');
    expect(category).not.toContain('#382444');
    expect(source('app/[locale]/studio/page.tsx')).toContain('oddio-ui-list-row');
  });
});
