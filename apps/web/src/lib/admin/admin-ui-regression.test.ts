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
import { fileURLToPath } from 'node:url';

const web = fileURLToPath(new URL('../../', import.meta.url));
function source(relativePath: string) {
  return readFileSync(new URL(relativePath, `file://${web}/`), 'utf8');
}

describe('Oddio admin interface safety regressions', () => {
  it('isolates the admin console from consumer sidebars and listening rail', () => {
    const shell = source('components/layout/AppShell.tsx');
    const admin = source('app/[locale]/admin/layout.tsx');
    const css = source('components/layout/magicpath-home-shell.css');
    expectCode(shell).toContain('pathname.startsWith(`/${locale}/admin/`)');
    expectCode(shell).toContain('const staffMode = adminMode || studioMode;');
    expectCode(shell).toContain('staffMode ? null : accountMode');
    expectCode(shell).toContain("'admin-live-workspace'");
    expectCode(shell).toContain(
      "const workspace = studioMode ? 'studio' : adminMode ? 'admin' : 'account';",
    );
    expectCode(shell).toContain('workspace={workspace}');
    expectCode(shell).toContain(
      '<MagicPathHomeBottomPlayer locale={locale} podcastMode={podcastMode} />',
    );
    expectCode(admin).toContain('<AdminNavigation locale={locale} roles={user.roles} />');
    expectCode(css).toContain('.admin-live-workspace');
  });

  it('docks the live player inside admin workspace instead of overlaying reviews', () => {
    const shell = source('components/layout/AppShell.tsx');
    const css = source('components/layout/magicpath-home-shell.css');
    expectCode(shell).toContain(
      "studioMode ? 'studio-player-dock' : 'admin-player-dock'",
    );
    expectCode(shell).toContain('useMagicPathShell && !staffMode');
    expectCode(css).toContain('.admin-live-workspace .admin-player-dock .mp2-player');
    expectCode(css).toContain('position: relative');
  });

  it('keeps track decisions server restricted to admins', () => {
    const route = source('app/api/admin/tracks/[id]/decision/route.ts');
    expectCode(route).toContain("requireRole(['admin', 'super_admin'])");
    expectCode(route).not.toContain("requireRole(['moderator', 'admin', 'super_admin'])");
  });

  it('restricts role assignment to super admins on the server', () => {
    const route = source('app/api/admin/users/[id]/role/route.ts');
    expectCode(route).toContain("requireRole(['super_admin'])");
  });

  it('keeps comment moderation controls hidden for staff without permission', () => {
    const route = source('app/api/admin/comments/[id]/status/route.ts');
    const comments = source('app/[locale]/admin/comments/page.tsx');
    expectCode(route).toContain("requireRole(['admin', 'super_admin'])");
    expectCode(comments).toContain(
      "const canModerateComments = user.roles.includes('admin') || user.roles.includes('super_admin')",
    );
    expectCode(comments).toContain('{canModerateComments ? (');
    expectCode(comments).not.toContain('>${locale ===');
  });

  it('keeps audit events inaccessible to moderators', () => {
    const audit = source('app/[locale]/admin/audit/page.tsx');
    const shell = source('app/[locale]/admin/layout.tsx');
    expectCode(audit).toContain("role === 'admin' || role === 'super_admin'");
    expectCode(shell).toContain(
      "user.roles.some((role) => role === 'admin' || role === 'super_admin')",
    );
  });

  it('requires staff role for global search, and masks user results without admin', () => {
    const search = source('app/[locale]/admin/search/page.tsx');
    expectCode(search).toContain('if(user.roles.length===0) redirect');
    expectCode(search).toContain(
      "const canManage=user.roles.includes('admin')||user.roles.includes('super_admin')",
    );
    expectCode(search).toContain('const users=canManage&&query?');
  });

  it('disables duplicate verification decisions and confirms access changes', () => {
    const actions = source('components/admin/AdminActions.tsx');
    expectCode(actions).toContain(
      "loading={pending === 'approve'} disabled={pending !== null}",
    );
    expectCode(actions).toContain(
      "loading={pending === 'reject'} disabled={pending !== null}",
    );
    expectCode(actions).toContain('Change user access?');
    expectCode(actions).toContain('role === (currentRole ??');
  });
});
