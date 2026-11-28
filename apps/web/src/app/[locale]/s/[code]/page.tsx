import { notFound, redirect } from 'next/navigation';
import { isLocale } from '@/i18n/config';
import { decodeShortShareCode } from '@/lib/short-share-link';

export const dynamic = 'force-dynamic';

/** Redirect compact share links to existing canonical track/episode pages.
 * The destination page still controls publication, permissions, and OG metadata.
 */
export default async function ShortSharePage({
  params,
}: {
  params: Promise<{ locale: string; code: string }>;
}) {
  const { locale, code } = await params;
  if (!isLocale(locale)) notFound();
  const target = decodeShortShareCode(code);
  if (!target) notFound();
  if (target.kind === 'track') redirect(`/${locale}/tracks/${target.id}`);
  redirect(`/${locale}/podcasts/episodes/${target.id}`);
}
