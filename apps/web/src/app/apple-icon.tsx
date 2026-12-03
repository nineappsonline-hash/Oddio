import { ImageResponse } from 'next/og';

export const size = { width: 180, height: 180 };
export const contentType = 'image/png';
export const alt = 'Oddio on carbon black';

export default async function AppleIcon({ request }: { request: Request }) {
  // iOS needs a fully opaque touch icon: transparent logos can disappear
  // against the home-screen background. Preserve the actual Oddio play mark.
  const sourceUrl = new URL('/glossy-gradient-play-loop-logo.png', request.url);
  const source = await fetch(sourceUrl, { cache: 'force-cache' });
  if (!source.ok) throw new Error('Oddio home-screen logo is unavailable');
  const logoBytes = await source.arrayBuffer();
  const logo = `data:image/png;base64,${Buffer.from(logoBytes).toString('base64')}`;

  return new ImageResponse(
    (
      <div
        style={{
          display: 'flex',
          width: '100%',
          height: '100%',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
          background: 'linear-gradient(145deg, #20272b 0%, #111719 35%, #080b0d 100%)',
        }}
      >
        <div
          style={{
            position: 'absolute',
            left: 14,
            top: 13,
            width: 152,
            height: 152,
            borderRadius: 36,
            background: 'radial-gradient(circle, rgba(10,67,83,0.24) 0%, rgba(8,13,16,0) 72%)',
            display: 'flex',
          }}
        />
        {/* Safe margin keeps the official glossy symbol inside iOS's rounded crop. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={logo}
          alt=""
          width={146}
          height={146}
          style={{ objectFit: 'contain', position: 'relative' }}
        />
      </div>
    ),
    { ...size },
  );
}
