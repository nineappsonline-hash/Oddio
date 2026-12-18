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

const read = (path: string) =>
  readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

describe('Oddio Account Center production integration', () => {
  it('replaces legacy layout for account settings without replacing the live player', () => {
    const shell = read('components/layout/AppShell.tsx');
    expectCode(shell).toContain('pathname === `/${locale}/settings`');
    expectCode(shell).toContain('<AccountSidebar locale={locale} user={user} />');
    expectCode(shell).toContain(
      '<AccountHeader locale={locale} user={user} contentLanguage={contentLanguage} workspace={workspace} />',
    );
    expectCode(shell).toContain(
      '<MagicPathHomeBottomPlayer locale={locale} podcastMode={podcastMode} />',
    );
    expectCode(shell).toContain('<DeferredFullPlayer />');
  });

  it('preserves real authenticated profile saving and favorite genres persistence', () => {
    const page = read('app/[locale]/settings/page.tsx');
    const tabs = read('components/settings/AccountSections.tsx');
    const settings = read('components/settings/SettingsForm.tsx');
    expectCode(page).toContain('getSessionUser()');
    expectCode(page).toContain('if(!user) redirect');
    expectCode(tabs).toContain('<SettingsForm user={user} locale={locale} />');
    expectCode(tabs).toContain(
      '<FavoriteGenresSelector userId={user.id} locale={locale} />',
    );
    expectCode(settings).toContain("apiRequest('/api/settings/profile'");
  });

  it('offers bilingual sign-out from the account header and mobile navigation', () => {
    const chrome = read('components/settings/AccountChrome.tsx');
    const logout = read('components/layout/LogoutButton.tsx');
    expectCode(chrome).toContain('<LogoutButton variant="account-menu" />');
    expectCode(logout).toContain("apiRequest('/api/auth/logout'");
    expectCode(logout).toContain("'Sign out'");
    expectCode(logout).toContain("'تسجيل الخروج'");
    expectCode(logout).toContain('window.location.assign');
  });

  it('keeps shortcuts permission-aware and uses the shared charcoal palette', () => {
    const tabs = read('components/settings/AccountSections.tsx');
    const sidebar = read('components/settings/AccountChrome.tsx');
    const style = read('components/layout/magicpath-home-shell.css');
    expectCode(tabs).toContain('user.isArtistManager');
    expectCode(tabs).toContain("['admin','super_admin','moderator'].includes(role)");
    expectCode(sidebar).toContain('bg-surface');
    expectCode(style).toContain('.ac-live-workspace');
    expectCode(style).toContain('background: #111416');
  });
});
