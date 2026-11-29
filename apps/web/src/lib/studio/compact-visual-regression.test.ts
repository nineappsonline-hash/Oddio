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

const source = (path: string) =>
  readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

describe('Oddio compact visual system', () => {
  it('filters unpublished tracks by real publication state', () => {
    const tracks = source('app/[locale]/studio/tracks/page.tsx');
    expectCode(tracks).toContain(
      "status === 'unpublished' ? track.publishStatus !== 'published'",
    );
    expectCode(tracks).toContain("{key: 'unpublished'");
    expectCode(tracks).toContain('<option value="unpublished">');
  });

  it('keeps mini player menus and annual rewind off the legacy purple palette', () => {
    const mini = source('components/player/PlayerBar.tsx');
    const rewind = source('app/[locale]/library/rewind/page.tsx');
    expectCode(mini).not.toContain('#24202d');
    expectCode(rewind).not.toMatch(/violet-[0-9]/);
  });

  it('applies compact workspaces to both protected dashboards and podcast publishing', () => {
    expectCode(source('app/[locale]/admin/layout.tsx')).toContain(
      'oddio-compact-workspace',
    );
    expectCode(source('app/[locale]/studio/layout.tsx')).toContain(
      'oddio-compact-workspace',
    );
    expectCode(source('app/[locale]/podcasts/manage/page.tsx')).toContain(
      'oddio-compact-workspace',
    );
  });

  it('keeps liked tracks navigation anchored to the relevant library section', () => {
    const account = source('components/settings/AccountChrome.tsx');
    expectCode(account).toContain("{href:'/library#liked',en:'Liked tracks'");
  });
  it('uses shared compact tokens and keeps public podcast discovery on the petroleum palette', () => {
    const css = source('app/globals.css');
    const creators = source('app/[locale]/podcasts/creators/page.tsx');
    const category = source('app/[locale]/podcasts/categories/[slug]/page.tsx');
    expectCode(css).toContain('--oddio-density-row:56px');
    expectCode(css).toContain('.oddio-ui-surface');
    expectCode(creators).not.toContain('#241b2d');
    expectCode(category).not.toContain('#382444');
    expectCode(source('app/[locale]/studio/page.tsx')).toContain('oddio-ui-list-row');
  });
});
