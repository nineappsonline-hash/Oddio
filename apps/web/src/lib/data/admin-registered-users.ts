import 'server-only';
import type { User } from '@supabase/supabase-js';
import type { DemoDb, DemoUser } from './types';
import { serviceClient } from './supabase-store';

export type RegisteredUser = {
  id: string;
  email: string;
  displayName: string;
  handle: string;
  createdAt: string;
  lastSignInAt: string | null;
  emailConfirmed: boolean;
  roles: DemoUser['roles'];
  hasProfile: boolean;
  isArtist: boolean;
};

/**
 * Auth is the source of truth for registrations. Profiles alone can omit
 * recently registered users when profile creation fails.
 *
 * Call this only AFTER checking admin/super_admin on the server. This uses
 * the service-role client and must never be invoked from client components.
 */
export async function getRegisteredUsers(
  db: DemoDb,
  demo: boolean,
): Promise<RegisteredUser[]> {
  const byId = new Map(db.users.map((person) => [person.id, person]));
  const artistOwnerIds = new Set(db.artists.map((artist) => artist.ownerUserId));
  const approvedArtists = new Set(
    db.applications
      .filter((application) => application.status === 'approved')
      .map((application) => application.applicantId),
  );
  const fromProfile = (person: DemoUser): RegisteredUser => ({
    id: person.id,
    email: person.email,
    displayName: person.displayName || person.handle || 'Listener',
    handle: person.handle,
    createdAt: person.createdAt,
    lastSignInAt: null,
    emailConfirmed: false,
    roles: person.roles,
    hasProfile: true,
    isArtist: artistOwnerIds.has(person.id) || approvedArtists.has(person.id),
  });

  if (demo) return db.users.map(fromProfile);

  const authUsers: User[] = [];
  const perPage = 1000;
  // Explicit limit avoids an unbounded auth-admin API loop.
  for (let page = 1; page <= 100; page += 1) {
    const { data, error } = await serviceClient().auth.admin.listUsers({
      page,
      perPage,
    });
    if (error) throw new Error('Unable to list registered user accounts');
    authUsers.push(...data.users);
    if (data.users.length < perPage) break;
    if (page === 100) {
      throw new Error('Registered user directory is too large for the current listing');
    }
  }

  return authUsers
    .map((authUser): RegisteredUser => {
      const profile = byId.get(authUser.id);
      const fallbackName =
        typeof authUser.user_metadata?.display_name === 'string'
          ? authUser.user_metadata.display_name
          : 'Listener';
      return {
        id: authUser.id,
        email: authUser.email ?? profile?.email ?? '',
        displayName: profile?.displayName || fallbackName,
        handle: profile?.handle ?? '',
        createdAt: authUser.created_at,
        lastSignInAt: authUser.last_sign_in_at ?? null,
        emailConfirmed: Boolean(authUser.email_confirmed_at),
        roles: profile?.roles ?? [],
        hasProfile: Boolean(profile),
        isArtist: artistOwnerIds.has(authUser.id) || approvedArtists.has(authUser.id),
      };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
