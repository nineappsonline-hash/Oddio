import { registerPlugin } from '@capacitor/core';
const native=registerPlugin('OddioAudio');
const routes={track:'tracks',episode:'podcasts/episodes',series:'podcasts/shows',artist:'artists',album:'albums',playlist:'playlists'};
export async function shareContent(kind,id){
  if(!routes[kind]||!id)throw new Error('Invalid share target');
  return native.share({url:'https://oddio.online/en/'+routes[kind]+'/'+encodeURIComponent(id)});
}
export function haptic(){return native.haptic().catch(()=>{});}
export function shareButton(node,kind,id,onError){
  const b=node('button','Share');b.type='button';b.setAttribute('aria-label','Share '+kind);
  b.addEventListener('click',async()=>{b.disabled=true;try{await shareContent(kind,id);}catch(e){onError(e.message);}finally{b.disabled=false;}});
  return b;
}
