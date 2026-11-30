import { registerPlugin } from '@capacitor/core';
import { assetUrl } from './api.mjs';
const audio = registerPlugin('OddioAudio');
let playing = false;
const $ = id => document.getElementById(id);
const error = message => { $('player-error').textContent = message; };
function time(seconds) {
  const n = Math.max(0, Math.floor(seconds || 0));
  return Math.floor(n/60)+':'+String(n%60).padStart(2,'0');
}
export async function playTrack(track, tracks) {
  error('');
  try {
    const unique = [...new Map([track,...tracks].map(t=>[t.id,t])).values()];
    // Preserve shelf order when the selected track already belongs to it.
    const ordered = tracks.some(t=>t.id===track.id) ? [...new Map(tracks.map(t=>[t.id,t])).values()] : unique;
    const start = ordered.findIndex(t=>t.id===track.id);
    const window = ordered.slice(Math.max(0,start-49),Math.max(0,start-49)+100);
    await audio.setQueue({startId:track.id,tracks:window.map(t=>({id:t.id,title:t.title,artist:t.artist?.name || '',artwork:assetUrl(t.artwork?.url)}))});
  } catch(e) {error(e.message || 'Playback unavailable');}
}
async function action(fn) {try{await fn();}catch(e){error(e.message || 'Playback unavailable');}}
export async function initPlayer() {
  await audio.addListener('state', s=>{
    playing=s.playing;
    $('player').hidden=false;
    $('player-title').textContent=s.title;
    $('player-artist').textContent=s.artist;
    $('toggle').textContent=playing?'Pause':'Play';
    $('position').max=String(Math.max(1,s.duration));
    if(document.activeElement!==$('position'))$('position').value=String(s.position);
    $('elapsed').textContent=time(s.position)+' / '+time(s.duration);
    $('previous').disabled=s.index<=0;
    $('next').disabled=s.index>=s.count-1;
  });
  await audio.addListener('failed', s=>error(s.message || 'Track unavailable'));
  $('toggle').addEventListener('click',()=>action(()=>playing?audio.pause():audio.resume()));
  $('position').addEventListener('change',()=>action(()=>audio.seek({seconds:Number($('position').value)})));
  $('previous').addEventListener('click',()=>action(()=>audio.skip({offset:-1})));
  $('next').addEventListener('click',()=>action(()=>audio.skip({offset:1})));
}
