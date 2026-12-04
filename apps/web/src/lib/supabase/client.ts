'use client';

import { createBrowserClient } from '@supabase/ssr';

// Keep the refresh token available for returning listeners; the short-lived
// access token is still refreshed and verified by Supabase.
const SESSION_COOKIE_MAX_AGE = 60 * 60 * 24 * 400;

export function getSupabaseBrowser() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createBrowserClient(url, key, {
    cookieOptions: {
      path: '/',
      sameSite: 'lax',
      secure: typeof window !== 'undefined' && window.location.protocol === 'https:',
      maxAge: SESSION_COOKIE_MAX_AGE,
    },
  });
}
