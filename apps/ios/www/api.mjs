import { registerPlugin } from '@capacitor/core';
const native = registerPlugin('OddioAudio');
const origin = 'https://oddio.online';
export function assetUrl(path) {
  if (!path) return null;
  const url = new URL(path, origin);
  return url.protocol === 'https:' ? url.href : null;
}
export async function request(path, method = 'GET', body) {
  if (!path.startsWith('/api/') || path.startsWith('//')) throw new Error('Invalid API path');
  const url = new URL(path, origin);
  if (url.origin !== origin || !url.pathname.startsWith('/api/')) throw new Error('Invalid API origin');
  const response = await native.apiRequest({path: url.pathname+url.search, method, ...(body === undefined ? {} : {body: JSON.stringify(body)})});
  return response.data;
}
export const home = () => request('/api/home');
export const search = q => request('/api/search?' + new URLSearchParams({q,limit:'20'}));
export const authorize = id => request('/api/tracks/' + encodeURIComponent(id) + '/playback', 'POST');
