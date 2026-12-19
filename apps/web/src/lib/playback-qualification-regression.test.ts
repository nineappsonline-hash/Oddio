import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { qualifiedPlayThresholdMs } from '@ai-music/contracts';

const read = (path: string) =>
  readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

describe('Oddio production qualified playback', () => {
  it('qualifies normal songs after 30s and short songs after their full duration', () => {
    expect(qualifiedPlayThresholdMs(180_000)).toBe(30_000);
    expect(qualifiedPlayThresholdMs(25_000)).toBe(25_000);
    expect(qualifiedPlayThresholdMs(0)).toBe(30_000);
    expect(qualifiedPlayThresholdMs(Number.NaN)).toBe(30_000);
  });

  it('persists events directly instead of loading the full application snapshot', () => {
    const route = read('app/api/playback/events/route.ts');
    expect(route).toContain(".from('playback_events').insert(");
    expect(route).toContain('session.anonymous_session_hash !== anonymousHash(request)');
    expect(route).toContain('evaluateTrackAccess');
    expect(route).toContain('qualifiedPlayThresholdMs');
    expect(route).not.toContain('loadDbFromSupabase');
    expect(route).not.toContain('persistChanges');
  });

  it('waits for database confirmation rather than showing a premature success toast', () => {
    const player = read('components/player/PlayerProvider.tsx');
    expect(player).toContain('Qualified play recorded.');
    expect(player).toContain('result.qualified || result.alreadyQualified');
    expect(player).not.toContain('Play counted after 30 seconds of listening.');
    expect(player).toContain('qualifiedPlayThresholdMs(state.track?.durationMs ?? 0)');
  });

  it('keeps the trigger as the only production counter writer', () => {
    const sql = readFileSync(
      new URL(
        '../../../../supabase/migrations/0002_functions_and_triggers.sql',
        import.meta.url,
      ),
      'utf8',
    );
    expect(sql).toContain('create trigger playback_qualified');
    expect(sql).toContain('set qualified_plays = qualified_plays + 1');
  });
});
