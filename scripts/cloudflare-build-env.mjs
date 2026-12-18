// Inject public build-time configuration into the staging Worker config.
// Production secrets MUST be configured through Cloudflare Worker Secrets,
// never written to wrangler.jsonc or committed to Git.
import fs from 'node:fs';

const path =
  process.env.ODDIO_WRANGLER_CONFIG === 'oddio-account'
    ? 'apps/web/wrangler.oddio-account.jsonc'
    : 'apps/web/wrangler.jsonc';
const source = fs.readFileSync(path, 'utf8');
if (
  !source.includes('"name": "oddio-staging"') &&
  !source.includes('"name": "oddio-migration-staging"')
) {
  throw new Error('Refusing to modify a non-staging Worker config');
}
if (source.includes('"routes"') || source.includes('"route"')) {
  throw new Error('Refusing a Worker config with production domain routes');
}
const publicVars = ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY'];
let next = source;
for (const key of publicVars) {
  const value = process.env[key];
  if (!value) continue;
  const entry = `    "${key}": ${JSON.stringify(value)},\n`;
  if (next.includes(`"${key}"`)) {
    throw new Error(`Duplicate ${key} in staging configuration`);
  }
  next = next.replace('  "vars": {\n', '  "vars": {\n' + entry);
}
fs.writeFileSync(path, next);
console.log(
  'Prepared staging public configuration:',
  publicVars.filter((k) => !!process.env[k]).join(', ') || 'none',
);
