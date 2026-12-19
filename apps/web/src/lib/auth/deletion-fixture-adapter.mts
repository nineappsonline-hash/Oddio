// Fixture execution only. Never import production credentials or storage clients here.
type Task = {
  id: string;
  lease_token: string;
  lease_until: string;
  status: string;
  provider: string;
  bucket: string;
  object_key: string;
};
type Adapter = (bucket: string, key: string) => Promise<{ status: number }>;
type Ledger = {
  claim: () => Promise<Task | null>;
  finish: (
    id: string,
    token: string,
    success: boolean,
    retryable: boolean,
  ) => Promise<boolean>;
};
export async function runFixtureCleanup(
  ledger: Ledger,
  adapters: { r2: Adapter; supabase: Adapter },
  now = Date.now(),
) {
  const task = await ledger.claim();
  if (!task) return 'idle';
  if (
    task.status !== 'processing' ||
    !task.id ||
    !task.lease_token ||
    !(Date.parse(task.lease_until) > now) ||
    task.bucket !== 'oddio-deletion-fixture' ||
    !/^fixture\/[a-zA-Z0-9_-]+\.[a-zA-Z0-9]+$/.test(task.object_key) ||
    (task.provider !== 'r2' && task.provider !== 'supabase')
  )
    return 'blocked';
  let success = false,
    retryable = false;
  try {
    const result = await adapters[task.provider](task.bucket, task.object_key);
    success = (result.status >= 200 && result.status < 300) || result.status === 404;
    retryable = [408, 429, 500, 502, 503, 504].includes(result.status);
  } catch {
    retryable = true;
  }
  const accepted = await ledger.finish(task.id, task.lease_token, success, retryable);
  return !accepted ? 'stale' : success ? 'completed' : retryable ? 'retry' : 'failed';
}
