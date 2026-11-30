import { registerPlugin } from '@capacitor/core';
import { authorize, assetUrl } from './api.mjs';
const audio = registerPlugin('OddioAudio');
let revision = 0;
let selected = null;
let playing = false;
let queue = [];
const $ = id => document.getElementById(id);
const error = message => { $('player-error').textContent = message; };
function time(seconds) {
  const n = Math.max(0, Math.floor(seconds || 0));
  return Math.floor(n/60)+':'+String(n%60).padStart(2,'0');
}
export async function playTrack(track, tracks) {
  const current=++revision;
  queue=tracks;
  error('');
  try {
    const permission=await authorize(track.id);
    if(current!==revision)return;
    const url=assetUrl(permission.streamUrl);
    if(!url)throw new Error('No stream available');
    await audio.play({id:track.id,url,title:track.title,artist:track.artist?.name || ''});
    if(current!==revision)return;
    selected=track;
    $('player').hidden=false;
    $('player-title').textContent=track.title;
    $('player-artist').textContent=track.artist?.name || '';
  } catch(e) {if(current===revision)error(e.message || 'Playback unavailable');}
}
function next(offset) {
  if(!selected)return;
  const index=queue.findIndex(t=>t.id===selected.id)+offset;
  if(index>=0&&index<queue.length)void playTrack(queue[index],queue);
}
export async function initPlayer() {
  await audio.addListener('state', s=>{
    if(s.id!==selected?.id)return;
    playing=s.playing;
    $('toggle').textContent=playing?'Pause':'Play';
    $('position').max=String(Math.max(1,s.duration));
    if(document.activeElement!==$('position'))$('position').value=String(s.position);
    $('elapsed').textContent=time(s.position)+' / '+time(s.duration);
  });
  await audio.addListener('ended', s=>{if(s.id===selected?.id)next(1);});
  await audio.addListener('failed', s=>{if(s.id===selected?.id){error('Track unavailable.');next(1);}});
  $('toggle').addEventListener('click',async()=>{try{await (playing?audio.pause():audio.resume());}catch(e){error(e.message);}});
  $('position').addEventListener('change',()=>audio.seek({seconds:Number($('position').value)}).catch(e=>error(e.message)));
  $('previous').addEventListener('click',()=>next(-1));
  $('next').addEventListener('click',()=>next(1));
}
