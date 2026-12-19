// Capacitor bridge notifications may be delivered after state changed.
// Associate failures with the currently displayed item, never a stale song.
export function shouldShowTrackFailure(event, currentId) {
  return (
    typeof currentId === 'string' &&
    currentId.length > 0 &&
    event != null &&
    typeof event.id === 'string' &&
    event.id === currentId
  );
}
