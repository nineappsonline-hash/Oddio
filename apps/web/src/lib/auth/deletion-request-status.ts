// Public API must expose only a known, non-sensitive state. A pending request
// does not mean that personal data or the Auth account has been deleted.
export type DeletionRequestStatus = 'pending' | 'processing' | 'failed' | 'completed';
export function safeDeletionStatus(value: unknown): DeletionRequestStatus | null {
  if (
    value === 'pending' ||
    value === 'processing' ||
    value === 'failed' ||
    value === 'completed'
  )
    return value;
  return null;
}
