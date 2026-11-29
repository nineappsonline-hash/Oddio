import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const read = (path: string) =>
  readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

describe('Oddio Account Center production integration', () => {
  it('replaces legacy layout for account settings without replacing the live player', () => {
    const shell = read('components/layout/AppShell.tsx');
    expect(shell).toContain('pathname === `/${locale}/settings`');
    expect(shell).toContain('<AccountSidebar locale={locale} user={user} />');
    expect(shell).toContain(
      '<AccountHeader locale={locale} user={user} contentLanguage={contentLanguage} />',
    );
    expect(shell).toContain(
      '<MagicPathHomeBottomPlayer locale={locale} podcastMode={podcastMode} />',
    );
    expect(shell).toContain('<DeferredFullPlayer />');
  });

  it('preserves real authenticated profile saving and favorite genres persistence', () => {
    const page = read('app/[locale]/settings/page.tsx');
    const tabs = read('components/settings/AccountSections.tsx');
    const settings = read('components/settings/SettingsForm.tsx');
    expect(page).toContain('getSessionUser()');
    expect(page).toContain('if(!user) redirect');
    expect(tabs).toContain('<SettingsForm user={user} locale={locale} />');
    expect(tabs).toContain('<FavoriteGenresSelector userId={user.id} locale={locale} />');
    expect(settings).toContain("apiRequest('/api/settings/profile'");
  });

  it('offers bilingual sign-out from the account header and mobile navigation', () => {
    const chrome = read('components/settings/AccountChrome.tsx');
    const logout = read('components/layout/LogoutButton.tsx');
    expect(chrome).toContain('<LogoutButton variant="account-menu" />');
    expect(logout).toContain("apiRequest('/api/auth/logout'");
    expect(logout).toContain("'Sign out'");
    expect(logout).toContain("'تسجيل الخروج'");
    expect(logout).toContain('window.location.assign');
  });

  it('keeps shortcuts permission-aware and palette matte black', () => {
    const tabs = read('components/settings/AccountSections.tsx');
    const sidebar = read('components/settings/AccountChrome.tsx');
    const style = read('components/layout/magicpath-home-shell.css');
    expect(tabs).toContain('user.isArtistManager');
    expect(tabs).toContain("['admin','super_admin','moderator'].includes(role)");
    expect(sidebar).toContain('bg-[#0e1113]');
    expect(style).toContain('.ac-live-workspace');
    expect(style).toContain('background: #090b0d');
  });
});
