import { createRequestCoordinator } from './inflight.mjs';
const coordinator = createRequestCoordinator();
import { registerPlugin } from '@capacitor/core';
const native = registerPlugin('OddioAudio');
let origin = 'https://oddio.online';
let localSimulatorDebug = false;
export const isLocalSimulatorDebug = () => localSimulatorDebug;
export async function initBackend() {
  const config = await native.backendConfiguration();
  const url = new URL(config.origin);
  const localDebug =
    config.allowLocalDebug === true && config.origin === 'http://127.0.0.1:4317';
  if (
    !localDebug &&
    (url.protocol !== 'https:' ||
      url.origin !== config.origin ||
      url.username ||
      url.password ||
      !(url.hostname === 'oddio.online' || url.hostname.endsWith('.vercel.app')))
  )
    throw new Error('Invalid backend configuration');
  origin = url.origin;
  localSimulatorDebug = localDebug;
  coordinator.invalidate();
}
export function assetUrl(path) {
  if (!path) return null;
  const url = new URL(path, origin);
  if (
    (url.protocol !== 'https:' &&
      !(origin === 'http://127.0.0.1:4317' && url.origin === origin)) ||
    url.username ||
    url.password
  )
    return null;
  if (origin !== 'https://oddio.online' && url.origin !== origin) return null;
  return url.href;
}
export async function request(path, method = 'GET', body) {
  if (!path.startsWith('/api/') || path.startsWith('//'))
    throw new Error('Invalid API path');
  const url = new URL(path, origin);
  if (url.origin !== origin || !url.pathname.startsWith('/api/'))
    throw new Error('Invalid API origin');
  const key = url.pathname + url.search;
  const execute = async () => {
    const response = await native.apiRequest({
      path: key,
      method,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return response.data;
  };
  if (method === 'GET') return coordinator.read(key, execute);
  coordinator.invalidate();
  try {
    return await execute();
  } finally {
    coordinator.invalidate();
  }
}
export const home = () => request('/api/home');
export const search = (q) =>
  request('/api/search?' + new URLSearchParams({ q, limit: '20' }));
export const authorize = (id) =>
  request('/api/tracks/' + encodeURIComponent(id) + '/playback', 'POST');
