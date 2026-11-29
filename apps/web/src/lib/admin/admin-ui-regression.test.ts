import { describe, expect, it } from 'vitest';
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
    expect(shell).toContain('pathname.startsWith(`/${locale}/admin/`)');
    expect(shell).toContain('adminMode || studioMode ? null : accountMode');
    expect(shell).toContain("'admin-live-workspace'");
    expect(shell).toContain('workspace="admin"');
    expect(shell).toContain(
      '<MagicPathHomeBottomPlayer locale={locale} podcastMode={podcastMode} />',
    );
    expect(admin).toContain('<AdminNavigation locale={locale} roles={user.roles} />');
    expect(css).toContain('.admin-live-workspace');
  });

  it('docks the live player inside admin workspace instead of overlaying reviews', () => {
    const shell = source('components/layout/AppShell.tsx');
    const css = source('components/layout/magicpath-home-shell.css');
    expect(shell).toContain("studioMode ? 'studio-player-dock' : 'admin-player-dock'");
    expect(shell).toContain('useMagicPathShell && !adminMode && !studioMode');
    expect(css).toContain('.admin-live-workspace .admin-player-dock .mp2-player');
    expect(css).toContain('position: relative');
  });

  it('keeps track decisions server restricted to admins', () => {
    const route = source('app/api/admin/tracks/[id]/decision/route.ts');
    expect(route).toContain("requireRole(['admin', 'super_admin'])");
    expect(route).not.toContain("requireRole(['moderator', 'admin', 'super_admin'])");
  });

  it('restricts role assignment to super admins on the server', () => {
    const route = source('app/api/admin/users/[id]/role/route.ts');
    expect(route).toContain("requireRole(['super_admin'])");
  });

  it('keeps comment moderation controls hidden for staff without permission', () => {
    const route = source('app/api/admin/comments/[id]/status/route.ts');
    const comments = source('app/[locale]/admin/comments/page.tsx');
    expect(route).toContain("requireRole(['admin', 'super_admin'])");
    expect(comments).toContain(
      "const canModerateComments = user.roles.includes('admin') || user.roles.includes('super_admin')",
    );
    expect(comments).toContain('{canModerateComments ? (');
    expect(comments).not.toContain('>${locale ===');
  });

  it('keeps audit events inaccessible to moderators', () => {
    const audit = source('app/[locale]/admin/audit/page.tsx');
    const shell = source('app/[locale]/admin/layout.tsx');
    expect(audit).toContain("role === 'admin' || role === 'super_admin'");
    expect(shell).toContain(
      "user.roles.some((role) => role === 'admin' || role === 'super_admin')",
    );
  });

  it('requires staff role for global search, and masks user results without admin', () => {
    const search = source('app/[locale]/admin/search/page.tsx');
    expect(search).toContain('if(user.roles.length===0) redirect');
    expect(search).toContain(
      "const canManage=user.roles.includes('admin')||user.roles.includes('super_admin')",
    );
    expect(search).toContain('const users=canManage&&query?');
  });

  it('disables duplicate verification decisions and confirms access changes', () => {
    const actions = source('components/admin/AdminActions.tsx');
    expect(actions).toContain(
      "loading={pending === 'approve'} disabled={pending !== null}",
    );
    expect(actions).toContain(
      "loading={pending === 'reject'} disabled={pending !== null}",
    );
    expect(actions).toContain('Change user access?');
    expect(actions).toContain('role === (currentRole ??');
  });
});
