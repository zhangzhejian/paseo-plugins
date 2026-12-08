import {useEffect,useRef,useState} from 'react';
import {Platform,View} from 'react-native';
import {useComposer} from '@getpaseo/plugin/client';
import {isFast} from '../shared/fast-mode';

const STYLE_ID='pw-composer-glow-style',FAST='pw-fast-glow',VOICE='pw-voice-glow',PILL='pw-voice-pill';
// Shared ring: a conic gradient rotates inside the border. Fast mode breathes on its own; voice follows the mic level (--pw-voice, 0..1).
const CSS=`
@property --pw-glow-angle{syntax:'<angle>';inherits:false;initial-value:0deg}
.${FAST},.${VOICE}{overflow:visible!important}
.${FAST}::after,.${VOICE}::after{content:'';position:absolute;inset:0;border-radius:inherit;padding:2px;pointer-events:none;z-index:1;
 -webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude;
 animation:pw-glow-spin 3s linear infinite}
.${FAST}{animation:pw-fast-halo 2.4s ease-in-out infinite}
.${FAST}::after{background:conic-gradient(from var(--pw-glow-angle),#ffd24a,#ff6ad5,#8f6bff,#3fd3ff,#62f2b0,#ffd24a)}
.${VOICE}.${VOICE}{animation:none;transition:box-shadow .09s linear;
 box-shadow:0 0 calc(10px + 26px*var(--pw-voice,0)) calc(1px + 5px*var(--pw-voice,0)) rgba(64,140,255,calc(.4 + .45*var(--pw-voice,0))),
  0 0 calc(26px + 46px*var(--pw-voice,0)) calc(3px + 10px*var(--pw-voice,0)) rgba(214,72,255,calc(.22 + .4*var(--pw-voice,0)))}
.${VOICE}.${VOICE}::after{padding:calc(2px + 1.5px*var(--pw-voice,0));animation-duration:1.6s;
 background:conic-gradient(from var(--pw-glow-angle),#2f6bff,#22d3ee,#9b5cff,#ff4fd8,#ff8a4c,#2f6bff)}
.${PILL}{background:linear-gradient(100deg,#2f6bff,#22d3ee,#9b5cff,#ff4fd8,#2f6bff)!important;background-size:300% 100%!important;animation:pw-voice-flow 4s linear infinite}
@keyframes pw-glow-spin{to{--pw-glow-angle:360deg}}
@keyframes pw-voice-flow{to{background-position:300% 0}}
@keyframes pw-fast-halo{
 0%,100%{box-shadow:0 0 10px 1px rgba(255,106,213,.45),0 0 24px 4px rgba(143,107,255,.28)}
 33%{box-shadow:0 0 14px 2px rgba(63,211,255,.5),0 0 30px 6px rgba(98,242,176,.25)}
 66%{box-shadow:0 0 14px 2px rgba(255,210,74,.5),0 0 30px 6px rgba(255,106,213,.28)}}
@media(prefers-reduced-motion:reduce){.${FAST},.${FAST}::after,.${VOICE}::after,.${PILL}{animation:none}}
`;

/** The composer frame: the nearest rounded ancestor that also holds the prompt input. */
export function findComposerFrame(from:HTMLElement):HTMLElement|null{
  for(let el=from.parentElement;el&&el!==document.body;el=el.parentElement){
    if(!el.querySelector('textarea,[contenteditable="true"]'))continue;
    if(parseFloat(getComputedStyle(el).borderTopLeftRadius)>0)return el;
  }
  return null;
}

/**
 * While recording, Paseo hides the composer frame and fades in a full-size absolute layer next to
 * it holding the dictation or realtime-voice bar; returns that bar.
 */
const VOICE_DEPTH=3;
function findVoiceBar(frame:HTMLElement):HTMLElement|null{
  for(let scope=frame.parentElement,depth=0;scope&&depth<VOICE_DEPTH;scope=scope.parentElement,depth++){
    for(const el of Array.from(scope.children) as HTMLElement[]){
      if(!el.firstElementChild||el.contains(frame)||el.offsetWidth<frame.offsetWidth-4)continue;
      const s=getComputedStyle(el);
      if(s.position==='absolute'&&Number(s.opacity)>.5&&s.pointerEvents!=='none')return el.firstElementChild as HTMLElement;
    }
  }
  return null;
}

/** Mic level from Paseo's volume bars (three 8px bars with spacers between), normalised against the range seen in this recording. */
function meterReader(bar:HTMLElement){
  let lo=Infinity,hi=0,row:Element|undefined;
  return()=>{
    if(!row?.isConnected)row=Array.from(bar.querySelectorAll<HTMLElement>('div')).find(el=>el.children.length>=3&&Array.from(el.children).every(c=>{const w=(c as HTMLElement).getBoundingClientRect().width;return w>=4&&w<=10;}));
    if(!row)return 0;
    const h=Math.max(...Array.from(row.children).map(c=>c.getBoundingClientRect().height));
    lo=Math.min(lo,h);hi=Math.max(hi,h);
    return hi-lo<1?0:(h-lo)/(hi-lo);
  };
}

function ensureStyle(){
  if(document.getElementById(STYLE_ID))return;
  const style=document.createElement('style');style.id=STYLE_ID;style.textContent=CSS;document.head.appendChild(style);
}

/** Composer item: ⚡ fast mode keeps a flowing glow on the composer; the dictation bar gets a Siri-style glow that follows your voice. Renders nothing visible itself. */
export function ComposerGlow(){
  const composer=useComposer(),anchor=useRef<View>(null),fast=isFast(composer.agent.options);
  const [frame,setFrame]=useState<HTMLElement|null>(null),[bar,setBar]=useState<HTMLElement|null>(null);

  useEffect(()=>{
    if(Platform.OS!=='web')return;
    const node=anchor.current as unknown as HTMLElement|null,found=node&&findComposerFrame(node);
    if(!found)return;
    ensureStyle();setFrame(found);
    const restore=getComputedStyle(found).position==='static'?(found.style.position='relative',()=>{found.style.position='';}):()=>{};
    // Recording swaps the frame for a sibling layer; re-check at most once per animation frame.
    let scope=found;for(let i=0;i<VOICE_DEPTH&&scope.parentElement;i++)scope=scope.parentElement;
    let queued=0;const check=()=>{queued=0;setBar(findVoiceBar(found));};
    // Skip our own --pw-voice writes on the bar.
    const observer=new MutationObserver(records=>{if(!queued&&records.some(r=>!(r.target as HTMLElement).classList?.contains(VOICE)))queued=requestAnimationFrame(check);});
    observer.observe(scope,{subtree:true,childList:true,attributes:true,attributeFilter:['style','class']});check();
    return()=>{observer.disconnect();cancelAnimationFrame(queued);found.classList.remove(FAST);restore();};
  },[]);

  useEffect(()=>{if(frame)frame.classList.toggle(FAST,fast);},[frame,fast]);

  useEffect(()=>{
    if(!bar)return;
    bar.classList.add(VOICE,PILL);
    const level=meterReader(bar);let raf=requestAnimationFrame(function tick(){bar.style.setProperty('--pw-voice',level().toFixed(2));raf=requestAnimationFrame(tick);});
    return()=>{cancelAnimationFrame(raf);bar.classList.remove(VOICE,PILL);bar.style.removeProperty('--pw-voice');};
  },[bar]);

  return <View ref={anchor} testID="pw-composer-glow-anchor" pointerEvents="none" style={{width:0,height:0}}/>;
}
