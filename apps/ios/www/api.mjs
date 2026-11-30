import { CapacitorHttp } from '@capacitor/core';
const origin = 'https://oddio.online';
export function assetUrl(path) {
  if (!path) return null;
  const url = new URL(path, origin);
  return url.protocol === 'https:' ? url.href : null;
}
export async function request(path, method = 'GET') {
  if (!path.startsWith('/api/') || path.startsWith('//')) throw new Error('Invalid API path');
  const url = new URL(path, origin);
  if (url.origin !== origin || !url.pathname.startsWith('/api/')) throw new Error('Invalid API origin');
  const response = await CapacitorHttp.request({url: url.href, method, headers: {Accept:'application/json'}, connectTimeout: 15000, readTimeout: 20000});
  if (response.status < 200 || response.status >= 300 || response.data?.error) throw new Error(response.data?.error?.message || 'Request failed');
  if (!response.data || !('data' in response.data)) throw new Error('Invalid server response');
  return response.data.data;
}
export const home = () => request('/api/home');
export const search = q => request('/api/search?' + new URLSearchParams({q,limit:'20'}));
export const authorize = id => request('/api/tracks/' + encodeURIComponent(id) + '/playback', 'POST');
