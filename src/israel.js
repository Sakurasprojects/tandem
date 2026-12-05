// Israel mode: a hidden theme toggle in Settings. Shows the flag behind the editor and
// loops a synthesized rendition of the traditional folk melody "Hava Nagila" (public domain).
// Audio is generated with Web Audio oscillators; no sound files or network access.
const KEY='israel-mode';
let ctx=null,master=null,timer=null,nextTime=0,step=0;

// Semitones from D4 in D freygish (D Eb F# G A Bb C). Durations in beats.
const D=0,Eb=1,Fs=4,G=5,A=7,Bb=8,C=10,D2=12,Eb2=13,Fs2=16,G2=17;
const partA=[[A,1],[A,1],[C,.5],[Bb,.5],[A,1], [Bb,1],[Bb,1],[D2,.5],[C,.5],[Bb,1],
  [C,1],[C,1],[Eb2,.5],[D2,.5],[C,1], [C,.5],[Bb,.5],[Bb,.5],[A,.5],[A,2]];
const partB=[[Fs,.5],[G,.5],[A,1],[A,1],[A,1], [G,.5],[Bb,.5],[A,.5],[G,.5],[Fs,2],
  [Fs,.5],[G,.5],[A,1],[A,1],[A,1], [G,.5],[Fs,.5],[Eb,.5],[Fs,.5],[D,2]];
const partC=[[A,.5],[A,.5],[D2,1],[D2,.5],[C,.5],[Bb,1], [Bb,.5],[Bb,.5],[C,.5],[Bb,.5],[A,2],
  [A,.5],[A,.5],[D2,1],[D2,.5],[C,.5],[Bb,1], [Bb,.5],[C,.5],[Bb,.5],[A,.5],[G,.5],[Fs,.5],[D,1]];
const coda=[[D2,.5],[Eb2,.5],[Fs2,.5],[G2,.5],[Fs2,1],[Eb2,1],[D2,2]];
const song=[...partA,...partA,...partB,...partB,...partC,...partC,...coda];
const BPM=150,beat=60/BPM;

function note(freq,start,dur,type,vol){
  const osc=ctx.createOscillator(),g=ctx.createGain();
  osc.type=type;osc.frequency.value=freq;
  g.gain.setValueAtTime(0,start);
  g.gain.linearRampToValueAtTime(vol,start+0.015);
  g.gain.exponentialRampToValueAtTime(0.001,start+Math.max(0.08,dur*0.92));
  osc.connect(g).connect(master);osc.start(start);osc.stop(start+dur+0.05);
}
const hz=semi=>293.66*Math.pow(2,semi/12);
function schedule(){
  // Look 3 s ahead so playback survives timer throttling when the window is in the background.
  while(nextTime<ctx.currentTime+3){
    const [semi,beats]=song[step];
    const dur=beats*beat;
    note(hz(semi),nextTime,dur,'triangle',0.32);
    note(hz(semi+12),nextTime,dur,'square',0.04);
    // Oom-pah accompaniment: bass on the beat, chord on the off-beat.
    for(let t=0;t<beats-1e-6;t+=0.5){
      const at=nextTime+t*beat,onBeat=Math.abs(t%1)<1e-6;
      if(onBeat)note(hz(D-12),at,beat*0.45,'sine',0.35);
      else for(const s of [Fs,A,D2])note(hz(s-12),at,beat*0.3,'triangle',0.06);
    }
    nextTime+=dur;step=(step+1)%song.length;
  }
}
function startMusic(){
  if(timer)return;
  ctx=ctx||new AudioContext();
  master=master||ctx.createGain();master.gain.value=0.18;master.connect(ctx.destination);
  ctx.resume().catch(()=>{});
  nextTime=ctx.currentTime+0.1;step=0;
  schedule();timer=setInterval(schedule,250);
}
function stopMusic(){
  clearInterval(timer);timer=null;
  if(ctx){ctx.close().catch(()=>{});ctx=null;master=null;}
}
// Chromium can still start the context suspended; resume on the first interaction.
addEventListener('pointerdown',()=>{if(ctx && ctx.state==='suspended')ctx.resume().catch(()=>{});},true);

export const israelOn=()=>localStorage.getItem(KEY)==='1';
export function setIsrael(on){
  localStorage.setItem(KEY,on?'1':'0');
  document.body.classList.toggle('israel',on);
  if(on)startMusic();else stopMusic();
}
export function initIsrael(){if(israelOn())setIsrael(true);}
export function israelRow(){
  return '<div class="secretRow"><span>Israel mode</span><button class="mcpSwitch" role="switch" aria-label="Israel mode" id="israelSwitch" aria-checked="'+israelOn()+'"><span></span></button></div>';
}
export function bindIsrael($){
  const s=$('israelSwitch');if(!s)return;
  s.onclick=()=>{const on=!israelOn();setIsrael(on);s.setAttribute('aria-checked',String(on));};
}
