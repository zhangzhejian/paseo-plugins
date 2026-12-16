import {memo,useCallback,useLayoutEffect,useEffect,useMemo,useRef,useState,type CSSProperties,type ReactNode} from 'react';
import {Platform,Pressable,Text,View} from 'react-native';
import {stateColors,groupOf,fmt,type LiveTokenSource,type OverviewProps} from './overview';
import {taskKey} from '../shared/fleet';
import {labels,type Task} from '../shared/model';
import {age} from './board';
import {useCockpitVisibility} from './use-cockpit-visibility';
import {useMotionEnabled} from './motion';
import {combineLive,combineCost,usd,costNote} from '../shared/tokens';

/**
 * 融合版「科幻指挥舱」。
 * 数据约定：圆环弧长、任务带圆点、数字、曲线、设备状态都来自真实数据；
 * 星流、扫描光束、陀螺环、透视网格、边框流光是装饰，不表示事件、采样或进度。
 * 所有循环动效都是 CSS 动画或由 useMotionEnabled 控制的 canvas，暂停与系统减少动态效果时全部停止。
 */
const web=Platform.OS==='web';
const C={ink:'#EAF9FF',muted:'#8FB0C6',dim:'#5C7C93',line:'#1D4059',cyan:'#5FE3FF',blue:'#59A8FF',violet:'#9B8CFF',teal:'#5CE6C8',panel:'#0A1A2C'};
const mono=web?{fontFamily:'ui-monospace,SFMono-Regular,Menlo,monospace'}:{};
const glow=(color:string,radius=14)=>({textShadowColor:color,textShadowRadius:radius,textShadowOffset:{width:0,height:0}});
const groups4=['needs','review','running','other'] as const;
const groupIndex=(t:Task)=>groups4.indexOf(groupOf(t.bucket));
const projectName=(t:Task)=>(t.project||t.workspace).split('/').filter(Boolean).at(-1)||'未归属项目';
const hostState={online:'在线',offline:'离线',connecting:'连接中',error:'读取失败',loading:'读取中',cached:'缓存更新中'};
const tokenState={ready:'已接入',missing:'未接入',offline:'离线',loading:'连接中',error:'读取失败'};
const fallback:LiveTokenSource=()=>[];

const css=()=>`
/* 光带完全移出边框后再换边，避免横穿面板。 */
@keyframes ck-edge-x{
 0%{transform:translateX(-100%)}
 50%{transform:translateX(100%)}
 50.001%{transform:translate(100%,calc(100cqh - 1px)) scaleX(-1)}
 100%{transform:translate(-100%,calc(100cqh - 1px)) scaleX(-1)}
}
@keyframes ck-edge-y{
 0%{transform:translate(calc(100cqw - 1px),-100%)}
 50%{transform:translate(calc(100cqw - 1px),100%)}
 50.001%{transform:translateY(100%) scaleY(-1)}
 100%{transform:translateY(-100%) scaleY(-1)}
}
@keyframes ck-spin{to{transform:rotate(360deg)}}
@keyframes ck-spin-r{to{transform:rotate(-360deg)}}
@keyframes ck-sonar{0%{transform:scale(.5);opacity:0}20%{opacity:.35}100%{transform:scale(1.04);opacity:0}}
@keyframes ck-breathe{50%{opacity:.4}}
@keyframes ck-halo{50%{opacity:.55;transform:scale(1.06)}}
@keyframes ck-blip{0%,100%{opacity:.75;transform:scale(1)}8%{opacity:1;transform:scale(1.35)}24%{opacity:.75;transform:scale(1)}}
@keyframes ck-ping{0%{transform:scale(1);opacity:0}18%{opacity:.5}100%{transform:scale(3.4);opacity:0}}
@keyframes ck-gyro1{from{transform:rotateY(0deg) rotateX(68deg)}to{transform:rotateY(360deg) rotateX(68deg)}}
@keyframes ck-gyro2{from{transform:rotateX(360deg) rotateY(64deg)}to{transform:rotateX(0deg) rotateY(64deg)}}
@keyframes ck-gyro3{from{transform:rotateZ(38deg) rotateX(74deg) rotateZ(0deg)}to{transform:rotateZ(38deg) rotateX(74deg) rotateZ(360deg)}}
@keyframes ck-warp{0%{transform:scale(.3);opacity:0}20%{opacity:.85}80%{opacity:.85}100%{transform:scale(1.7);opacity:0}}
@keyframes ck-floor{to{transform:translateY(46px)}}
@keyframes ck-drift-a{to{transform:translate(18%,-12%) scale(1.15)}}
@keyframes ck-drift-b{to{transform:translate(-16%,10%) scale(.9)}}
@keyframes ck-beam{0%{transform:translateY(0);opacity:0}8%,92%{opacity:1}100%{transform:translateY(100cqh);opacity:0}}
@keyframes ck-cta{50%{opacity:1}}
@keyframes ck-shine{0%,55%{transform:translateX(0) skewX(-20deg)}100%{transform:translateX(475%) skewX(-20deg)}}
@keyframes ck-chev{0%,100%{opacity:.25}40%{opacity:1}}
@keyframes ck-pip{50%{opacity:.8;transform:scaleY(1.15)}}
@keyframes ck-link{to{transform:translateX(14px)}}
@keyframes ck-link-fade{50%{opacity:.35}}
@keyframes ck-ticker{to{transform:translateX(-50%)}}
@keyframes ck-run{from{transform:translateX(0)}to{transform:translateX(433.333%)}}
@keyframes ck-scanner{from{transform:translateX(0)}to{transform:translateX(calc(100cqw - 28px))}}
@keyframes ck-bar{50%{opacity:.45}}

#gallery-fusion{background:radial-gradient(ellipse 90% 520px at 50% -60px,#12396a 0%,transparent 70%),radial-gradient(ellipse at 100% 100%,#1c1250 0%,transparent 45%),#040a15;isolation:isolate}
#gallery-fusion .ck-light{position:absolute;width:600px;height:600px;left:72%;top:160px;margin:-300px;pointer-events:none;background:radial-gradient(closest-side,#48cfff24,transparent);will-change:transform}
#gallery-fusion::after{content:'';position:absolute;inset:0;pointer-events:none;z-index:6;background:repeating-linear-gradient(0deg,#ffffff05 0 1px,transparent 1px 3px)}
#gallery-fusion .ck-backdrop{container-type:size;position:absolute;inset:0;overflow:hidden;pointer-events:none}
#gallery-fusion .ck-aurora{position:absolute;width:60%;aspect-ratio:1;border-radius:50%;opacity:.3;will-change:transform}
#gallery-fusion .ck-aurora.a{left:-18%;top:420px;background:radial-gradient(closest-side,#1668ff,#1668ff99 35%,transparent);animation:ck-drift-a 19s ease-in-out infinite alternate}
#gallery-fusion .ck-aurora.b{right:-22%;top:900px;background:radial-gradient(closest-side,#7a3cff,#7a3cff99 35%,transparent);animation:ck-drift-b 24s ease-in-out infinite alternate}
#gallery-fusion .ck-hexgrid{position:absolute;inset:0;opacity:.5;background:radial-gradient(circle at 1px 1px,#5fb8e02b 1px,transparent 1.6px) 0 0/26px 26px;-webkit-mask-image:linear-gradient(#000,transparent 85%);mask-image:linear-gradient(#000,transparent 85%)}
#gallery-fusion .ck-beam{position:absolute;inset:0 0 auto;height:1px;opacity:0;animation:ck-beam 11s linear infinite}
#gallery-fusion .ck-beam::before{content:'';position:absolute;left:0;right:0;top:-120px;height:120px;background:linear-gradient(transparent,#5fe3ff12)}
#gallery-fusion .ck-beam::after{content:'';position:absolute;left:0;right:0;top:0;height:1px;background:linear-gradient(90deg,transparent,#aef4ff,transparent);box-shadow:0 0 18px 2px #5fe3ff88}

/* 边框流光：装饰 */
#gallery-fusion [data-testid="ck-hero"],#gallery-fusion [data-testid="ck-panel"],#gallery-fusion [data-testid^="ck-callout"]{box-shadow:inset 0 1px #7be7ff1c,0 18px 44px #0007}
/* 横竖各一条 1px 光带，错开四分之一周期，在角上交接。 */
#gallery-fusion .ck-edge{container-type:size;position:absolute;inset:-1px;pointer-events:none;overflow:hidden;border-radius:inherit;--period:7s;--trail:transparent,#5fe3ff 55%,#fff 80%,transparent}
#gallery-fusion [data-testid="ck-hero"]>.ck-edge{inset:0;--period:11s;--trail:transparent,#9b8cff 40%,#5fe3ff 70%,#fff 87%,transparent}
#gallery-fusion [data-testid^="ck-callout"]>.ck-edge{--period:5s}
#gallery-fusion .ck-edge i{position:absolute;top:0;left:0;width:100%;height:1px;background:linear-gradient(90deg,var(--trail));animation:ck-edge-x var(--period) linear infinite}
#gallery-fusion .ck-edge i+i{width:1px;height:100%;background:linear-gradient(180deg,var(--trail));animation:ck-edge-y var(--period) linear calc(var(--period)*-.75) infinite}
#gallery-fusion [data-testid="ck-panel"]{background:linear-gradient(160deg,#0c2138e6,#06101ef0)}
#gallery-fusion [data-testid="ck-panel"]::after{content:'';position:absolute;pointer-events:none;inset:-1px;background:linear-gradient(#6adfff,#6adfff) top left/14px 2px no-repeat,linear-gradient(#6adfff,#6adfff) top left/2px 14px no-repeat,linear-gradient(#6adfff,#6adfff) bottom right/14px 2px no-repeat,linear-gradient(#6adfff,#6adfff) bottom right/2px 14px no-repeat;opacity:.8}
#gallery-fusion [data-testid="ck-hero"]{container-type:inline-size;background:radial-gradient(ellipse 55% 65% at 50% 46%,#10426b66,transparent 70%),linear-gradient(180deg,#071323b0,#050c18e0)}
#gallery-fusion .ck-stars canvas{position:absolute;inset:0;width:100%;height:100%;transform-origin:50% 46%;opacity:.7;will-change:transform,opacity;animation:ck-warp 6s cubic-bezier(.55,0,1,.45) infinite}
#gallery-fusion .ck-stars{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;-webkit-mask-image:radial-gradient(ellipse 34% 62% at 50% 46%,#000 50%,#0000001f 100%);mask-image:radial-gradient(ellipse 34% 62% at 50% 46%,#000 50%,#0000001f 100%)}
#gallery-fusion .ck-floor{position:absolute;left:0;right:0;bottom:0;height:48%;perspective:300px;perspective-origin:50% 0;overflow:hidden;pointer-events:none;-webkit-mask-image:linear-gradient(transparent,#000 75%);mask-image:linear-gradient(transparent,#000 75%)}
#gallery-fusion .ck-floor i{position:absolute;left:-70%;right:-70%;top:0;height:320%;transform-origin:50% 0;transform:rotateX(76deg);overflow:hidden}
#gallery-fusion .ck-floor b{position:absolute;inset:-46px 0 0 0;background:linear-gradient(#45d2ffcc 2px,transparent 2px) 0 0/100% 46px,linear-gradient(90deg,#45d2ffa6 2px,transparent 2px) 0 0/46px 100%;animation:ck-floor 1.5s linear infinite}
#gallery-fusion .ck-vignette{position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse 75% 85% at 50% 42%,transparent 55%,#03081299 100%)}

/* 核心 */
#gallery-fusion .ck-tilt{width:100%;max-width:470px;transform:perspective(1000px) rotateX(0deg) rotateY(0deg);will-change:transform;transition:transform .3s ease-out}
#gallery-fusion .ck-core{position:relative;width:100%;aspect-ratio:1;perspective:900px}
#gallery-fusion .ck-core svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
/* 只对独立图层做 transform/opacity 动画，避免重绘 SVG 内部。 */
#gallery-fusion .ck-core .ck-orbit{will-change:transform}
#gallery-fusion .ck-halo{position:absolute;inset:.4%;border-radius:50%;background:radial-gradient(closest-side,#3fb8ff57,#6b5bff1f 55%,#6b5bff00);animation:ck-halo 4.5s ease-in-out infinite}
#gallery-fusion .ck-sonar{position:absolute;inset:.8%;border-radius:50%;border:1.5px solid #5fe3ff;opacity:.2;animation:ck-sonar 4.2s cubic-bezier(.2,.6,.4,1) infinite}
#gallery-fusion .ck-blip,#gallery-fusion .ck-attn{position:absolute;border-radius:50%;pointer-events:none}
#gallery-fusion .ck-blip{opacity:.95;animation:ck-blip 6s ease-in-out infinite}
#gallery-fusion .ck-attn{border:1.2px solid;opacity:.5;animation:ck-ping 2.2s ease-out infinite}
#gallery-fusion .ck-sweep{position:absolute;inset:7%;border-radius:50%;background:conic-gradient(from 0deg,transparent 0 50%,#5fe3ff14 68%,#5fe3ff4d 90%,#7feaffa6 99%,#c9f8ffcc 100%);-webkit-mask:radial-gradient(closest-side,transparent 59%,#000 60%);mask:radial-gradient(closest-side,transparent 59%,#000 60%);animation:ck-spin 6s linear infinite}
#gallery-fusion .ck-gyro{position:absolute;inset:2%;border-radius:50%;border:1px solid #5fe3ff4d;border-top-color:#e4fcff;border-bottom-color:transparent;pointer-events:none}
#gallery-fusion .ck-gyro.g1{transform:rotateY(28deg) rotateX(68deg);animation:ck-gyro1 13s linear infinite}
#gallery-fusion .ck-gyro.g2{inset:6%;border-color:#9b8cff66;border-left-color:#d9d2ff;border-right-color:transparent;transform:rotateX(40deg) rotateY(64deg);animation:ck-gyro2 17s linear infinite}
#gallery-fusion .ck-gyro.g3{inset:-1%;border:1px dashed #5fe3ff40;transform:rotateZ(38deg) rotateX(74deg);animation:ck-gyro3 8s linear infinite}
#gallery-fusion .ck-gyro.g3::after{content:'';position:absolute;left:50%;top:-5px;width:9px;height:9px;margin-left:-5px;border-radius:50%;background:#e4fcff;box-shadow:0 0 14px 4px #5fe3ff}

/* 标题 */
#gallery-fusion .ck-title{position:relative;margin:0;font:700 40px/1.15 system-ui,sans-serif;letter-spacing:3px;color:#f2fbff;text-shadow:0 0 22px #5fe3ff99,0 0 2px #fff}
#gallery-fusion .ck-sub{font:600 21px/1.4 system-ui,sans-serif;letter-spacing:1px;background:linear-gradient(100deg,#5fe3ff 0 38%,#fff 50%,#9b8cff 62% 100%);background-size:260% 100%;-webkit-background-clip:text;background-clip:text;color:transparent;background-position:60% 0}
#gallery-fusion .ck-dot{display:inline-block;width:7px;height:7px;border-radius:50%;background:#5fe3ff;box-shadow:0 0 12px 2px #5fe3ff;animation:ck-breathe 1.6s ease-in-out infinite}
#gallery-fusion .ck-scanner{container-type:inline-size;position:relative;flex:1;min-width:30px;height:3px;background:repeating-linear-gradient(90deg,#5fe3ff33 0 2px,transparent 2px 6px);overflow:hidden}
#gallery-fusion .ck-scanner::after{content:'';position:absolute;top:0;left:0;width:28px;height:100%;background:linear-gradient(90deg,transparent,#aef4ff,transparent);box-shadow:0 0 10px #5fe3ff;animation:ck-scanner 2.6s ease-in-out infinite alternate}

/* 主操作 */
#gallery-fusion [data-testid^="ck-cta"]{background:linear-gradient(90deg,#5fe3ff,#59a8ff);box-shadow:0 0 24px #5fe3ff66,inset 0 1px #fff9;overflow:hidden}
#gallery-fusion .ck-cta-glow{position:absolute;inset:0;border-radius:3px;pointer-events:none;box-shadow:0 0 46px #5fe3ffb0;opacity:0;animation:ck-cta 2.2s ease-in-out infinite}
#gallery-fusion [data-testid^="ck-cta"]::after{content:'';position:absolute;top:0;bottom:0;width:40%;left:-60%;background:linear-gradient(100deg,transparent,#ffffffd0,transparent);transform:skewX(-20deg);animation:ck-shine 3s ease-in-out infinite}
#gallery-fusion .ck-chev i{font-style:normal;animation:ck-chev 1.2s linear infinite}
#gallery-fusion .ck-chev i:nth-child(2){animation-delay:.15s}
#gallery-fusion .ck-chev i:nth-child(3){animation-delay:.3s}

/* 指标标注 */
${stateColors.map((c,i)=>`#gallery-fusion [data-testid="ck-callout-${i}"],#gallery-fusion [data-testid="ck-row-${i}"]{--ck-c:${c}}`).join('\n')}
#gallery-fusion [data-testid^="ck-callout"]{background:linear-gradient(140deg,#0c2138f2,#071220f2);transition:transform .18s,box-shadow .18s}
#gallery-fusion [data-testid^="ck-callout"]:hover{transform:translateY(-3px);box-shadow:0 0 34px -4px var(--ck-c),inset 0 1px #7be7ff1c}
#gallery-fusion [data-testid^="ck-callout"]::after{content:'';position:absolute;top:50%;width:30px;height:1px;pointer-events:none;background:linear-gradient(90deg,transparent,var(--ck-c),transparent) 0 0/14px 100% repeat-x;opacity:.9;animation:ck-link-fade 2s ease-in-out infinite}
#gallery-fusion [data-testid="ck-callout-0"]::after,#gallery-fusion [data-testid="ck-callout-1"]::after{right:-31px}
#gallery-fusion [data-testid="ck-callout-2"]::after,#gallery-fusion [data-testid="ck-callout-3"]::after{left:-31px}
@container (max-width:880px){#gallery-fusion [data-testid^="ck-callout"]::after{display:none}#gallery-fusion .ck-floor{height:20%;opacity:.55}}
#gallery-fusion .ck-pips{display:flex;flex-wrap:wrap;gap:3px;min-height:12px;align-items:center}
#gallery-fusion .ck-pips i{width:4px;height:10px;border-radius:1px;background:var(--ck-c);opacity:.75;box-shadow:0 0 6px var(--ck-c)}
#gallery-fusion [data-testid="ck-callout-0"] .ck-pips{animation:ck-pip 1.8s ease-in-out infinite}
#gallery-fusion [data-testid="ck-callout-1"] .ck-pips{animation:ck-pip 3.6s ease-in-out infinite}
#gallery-fusion [data-testid="ck-callout-2"] .ck-pips{animation:ck-pip 1.1s ease-in-out infinite}

/* 设备 */
#gallery-fusion [data-testid="ck-host"]{transition:transform .18s,background .18s}
#gallery-fusion [data-testid="ck-host"]:hover{transform:translateX(-4px);background:linear-gradient(270deg,#5fe3ff1c,transparent)}
#gallery-fusion .ck-ping{position:relative;flex:none;width:8px;height:8px;border-radius:50%;background:#5ce6c8;box-shadow:0 0 10px #5ce6c8}
#gallery-fusion .ck-ping::after{content:'';position:absolute;inset:-1px;border-radius:50%;border:1px solid #5ce6c8;animation:ck-ping 2s ease-out infinite}
#gallery-fusion .ck-ping.off{background:#55687a;box-shadow:none}
#gallery-fusion .ck-ping.off::after{display:none}
#gallery-fusion .ck-link{position:relative;height:2px;flex:1;min-width:16px;opacity:.75;overflow:hidden}
#gallery-fusion .ck-link i{position:absolute;top:0;bottom:0;left:-14px;right:0;background:repeating-linear-gradient(90deg,#5fe3ff 0 6px,transparent 6px 14px);animation:ck-link .9s linear infinite}
#gallery-fusion .ck-link.off i{background:repeating-linear-gradient(90deg,#55687a 0 2px,transparent 2px 10px);animation:none}

/* 滚动队列：内容是真实待处理任务 */
#gallery-fusion .ck-ticker{position:relative;overflow:hidden;white-space:nowrap;border-top:1px solid #1d4059;border-bottom:1px solid #1d4059;background:linear-gradient(90deg,#5fe3ff14,transparent 30%,transparent 70%,#9b8cff14);padding:9px 0;font:11px/1.4 ui-monospace,SFMono-Regular,Menlo,monospace;color:#8fb0c6;-webkit-mask-image:linear-gradient(90deg,transparent,#000 6%,#000 94%,transparent);mask-image:linear-gradient(90deg,transparent,#000 6%,#000 94%,transparent)}
#gallery-fusion .ck-ticker>div{display:inline-flex;animation:ck-ticker var(--ck-d,40s) linear infinite}
#gallery-fusion .ck-ticker span{padding:0 22px;border-right:1px solid #1d4059}
#gallery-fusion .ck-ticker b{font-weight:600;margin-right:8px}
#gallery-fusion .ck-ticker em{font-style:normal;color:#eaf9ff}

/* 面板内部 */
#gallery-fusion .ck-rule{position:relative;height:1px;overflow:hidden;background:linear-gradient(90deg,#5fe3ff88,#5fe3ff14 60%,transparent)}
#gallery-fusion .ck-rule::after{content:'';position:absolute;top:0;left:-30%;width:30%;height:100%;background:linear-gradient(90deg,transparent,#fff,transparent);animation:ck-run 3.4s linear infinite}
#gallery-fusion [data-testid^="ck-row"]{transition:transform .18s,background .18s}
#gallery-fusion [data-testid^="ck-row"]:hover{transform:translateX(6px);background:linear-gradient(90deg,color-mix(in srgb,var(--ck-c) 16%,transparent),transparent 80%)}
#gallery-fusion [data-testid^="ck-row"]::before{content:'';position:absolute;left:0;top:10px;bottom:10px;width:2px;background:var(--ck-c);box-shadow:0 0 8px var(--ck-c)}
#gallery-fusion [data-testid="ck-row-0"]::before{animation:ck-bar 1.8s ease-in-out infinite}
#gallery-fusion [data-testid="ck-cell"]{background:linear-gradient(150deg,#0e2640,#081524);transition:transform .18s,box-shadow .18s,border-color .18s}
#gallery-fusion [data-testid="ck-cell"]:hover{transform:translateY(-4px);border-color:#5fe3ff;box-shadow:0 14px 34px -10px #5fe3ff66}
#gallery-fusion .ck-shimmer{position:absolute;inset:0;overflow:hidden;pointer-events:none}
#gallery-fusion .ck-shimmer::after{content:'';position:absolute;top:0;left:-30%;width:30%;height:100%;background:linear-gradient(90deg,transparent,#ffffffcc,transparent);animation:ck-run 3.8s ease-in-out infinite}
#gallery-fusion .ck-live{position:absolute;width:10px;height:10px;margin:-5px 0 0 -5px;border-radius:50%;border:1.5px solid #e4fcff;pointer-events:none;animation:ck-ping 1.8s ease-out infinite}
#gallery-fusion .ck-ring{position:relative;width:44px;height:44px}
#gallery-fusion .ck-ring-dash{position:absolute;left:11.5px;top:11.5px;width:21px;height:21px;border-radius:50%;border:1px dashed #5fe3ff80;animation:ck-spin 5s linear infinite}
#gallery-fusion [role="button"]:focus-visible{outline:2px solid #aef4ff;outline-offset:2px}
#gallery-fusion [data-ck-offscreen=true] *,#gallery-fusion [data-ck-offscreen=true] *::before,#gallery-fusion [data-ck-offscreen=true] *::after{animation-play-state:paused!important}
#gallery-fusion:has(> .ck-backdrop[data-paused=true]) *,#gallery-fusion:has(> .ck-backdrop[data-paused=true]) *::before,#gallery-fusion:has(> .ck-backdrop[data-paused=true]) *::after{animation-play-state:paused!important;transition:none!important}
@media(prefers-reduced-motion:reduce){#gallery-fusion *,#gallery-fusion *::before,#gallery-fusion *::after{animation:none!important;transition:none!important}#gallery-fusion .ck-sweep{display:none}}
`;

function EdgeGlow(){
 return web?<span className="ck-edge" aria-hidden="true"><i/><i/></span>:null;
}

/**
 * 装饰星流：三层静态星图只在尺寸变化时绘制一次，再用 transform/opacity 循环放大淡出，
 * 由合成器完成运动，不再每帧重画画布。不对应任何数据。motion 为 false 时显示静止画面。
 */
const STAR_LAYERS=3,STARS_PER_LAYER=60;
function StarField({motion}:{motion:boolean}){
 const ref=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  const box=ref.current;if(!box)return;
  // 缩放窗口或从后台恢复时，复用同一组星点。
  const canvases=Array.from(box.querySelectorAll('canvas')).map(canvas=>({
   canvas,stars:Array.from({length:STARS_PER_LAYER},()=>{
    const a=Math.random()*Math.PI*2;
    return {cos:Math.cos(a),sin:Math.sin(a)*.82,r:.08+Math.random()*.55,alpha:.55+Math.random()*.4};
   })
  }));
  const draw=()=>{
   const w=box.clientWidth,h=box.clientHeight,ratio=Math.min(1.5,globalThis.devicePixelRatio||1),cx=w/2,cy=h*.46,reach=Math.hypot(w,h)/2;
   if(!w||!h)return;
   const width=Math.round(w*ratio),height=Math.round(h*ratio);
   canvases.forEach(({canvas,stars})=>{
    if(canvas.width===width&&canvas.height===height)return;
    const g=canvas.getContext('2d');if(!g)return;
    canvas.width=width;canvas.height=height;g.setTransform(ratio,0,0,ratio,0,0);g.lineCap='round';
    for(let k=0;k<STARS_PER_LAYER;k++){
     const {r,cos,sin,alpha}=stars[k],tail=r*.82;
     g.globalAlpha=alpha;g.lineWidth=.5+r*1.2;g.strokeStyle=k%4===0?'#B4A8FF':'#8FEBFF';
     g.beginPath();g.moveTo(cx+cos*tail*reach,cy+sin*tail*reach);g.lineTo(cx+cos*r*reach,cy+sin*r*reach);g.stroke();
    }
   });
  };
  const observer=new ResizeObserver(draw);observer.observe(box);
  return()=>observer.disconnect();
 },[]);
 return <div ref={ref} className="ck-stars" aria-hidden="true" data-running={String(motion)}>{Array.from({length:STAR_LAYERS},(_,i)=><canvas key={i} style={{animationDelay:`${-i*6/STAR_LAYERS}s`}}/>)}</div>;
}

/** 鼠标位置驱动聚光与核心倾斜；动效停止时清除。 */
function usePointerLight(motion:boolean){
 const ref=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  const light=ref.current,root=light?.closest<HTMLElement>('#gallery-fusion');
  const hero=root?.querySelector<HTMLElement>('[data-testid=ck-hero]');
  const tilt=hero?.querySelector<HTMLElement>('.ck-tilt');
  if(!motion||!light||!root||!hero||!tilt)return;
  let frame=0,x=0,y=0;
  const clamp=(v:number)=>Math.max(-1,Math.min(1,v));
  const apply=()=>{
   frame=0;
   const {left,top,width,height}=root.getBoundingClientRect();
   if(!width||!height)return;
   const dx=x-left,dy=y-top;
   // 只移动固定渐变和核心，写根节点的继承变量会触发全页样式计算。
   light.style.transform=`translate3d(${dx-width*.72}px,${dy-160}px,0)`;
   if(hero.hasAttribute('data-ck-offscreen'))return;
   tilt.style.transform=`perspective(1000px) rotateX(${-6*clamp(dy/Math.min(height,700)*2-1)}deg) rotateY(${7*clamp(dx/width*2-1)}deg)`;
  };
  const move=(e:PointerEvent)=>{x=e.clientX;y=e.clientY;if(!frame)frame=requestAnimationFrame(apply);};
  root.addEventListener('pointermove',move);
  return()=>{
   root.removeEventListener('pointermove',move);
   cancelAnimationFrame(frame);
   light.style.removeProperty('transform');
   tilt.style.removeProperty('transform');
  };
 },[motion]);
 return ref;
}

/** 核心：圆环弧长 = 四类任务占比；外侧任务带每个圆点 = 一项真实任务（每类最多 24 点）。其余为装饰。 */
const Core=memo(function Core({counts,total}:{counts:number[];total:number}){
 if(!web)return <View style={{alignItems:'center',padding:24}}><Text style={{color:C.ink,fontSize:72,fontWeight:'300'}}>{total}</Text><Text style={{color:C.muted,fontSize:11}}>项未验收任务</Text></View>;
 const R=164,L=2*Math.PI*R;let acc=0;
 const segs=counts.map((n,i)=>{const frac=total?n/total:0,start=acc;acc+=frac;return {n,i,start,frac};});
 const dots=segs.flatMap(s=>{const shown=Math.min(24,s.n);return Array.from({length:shown},(_,k)=>{const f=s.start+(k+.5)/shown*s.frac,a=f*2*Math.PI-Math.PI/2;return {key:`${s.i}-${k}`,i:s.i,f,x:240+Math.cos(a)*196,y:240+Math.sin(a)*196};});});
 return <div className="ck-tilt"><div className="ck-core" role="img" aria-label={`任务状态分布：需要你 ${counts[0]}，待验收 ${counts[1]}，执行中 ${counts[2]}，待梳理 ${counts[3]}，共 ${total} 项未验收`}>
  <div className="ck-halo" aria-hidden="true"/>
  {[0,1.4,2.8].map(delay=><div key={delay} className="ck-sonar" aria-hidden="true" style={{animationDelay:`${delay}s`}}/>)}
  <svg className="ck-orbit" viewBox="0 0 480 480" aria-hidden="true" style={{animation:'ck-spin 80s linear infinite'}}>{Array.from({length:72},(_,i)=>{const a=i*Math.PI/36,major=i%6===0,r=major?222:227;return <line key={i} x1={240+Math.cos(a)*r} y1={240+Math.sin(a)*r} x2={240+Math.cos(a)*233} y2={240+Math.sin(a)*233} stroke={major?'#9FDFF5':'#3F6C88'} strokeWidth={major?2:1}/>;})}</svg>
  <svg className="ck-orbit" viewBox="0 0 480 480" aria-hidden="true" fill="none" style={{animation:'ck-spin-r 22s linear infinite'}}><circle cx="240" cy="240" r="214" stroke={C.cyan} strokeWidth="2.5" strokeLinecap="round" strokeDasharray="120 200 30 150 70 775"/><circle cx="240" cy="240" r="214" stroke={C.violet} strokeWidth="1" strokeOpacity=".5" strokeDasharray="2 9"/></svg>
  <svg viewBox="0 0 480 480" aria-hidden="true">
   <defs>
    <radialGradient id="ck-disc"><stop stopColor="#0E3152"/><stop offset=".8" stopColor="#071626"/><stop offset="1" stopColor="#050E1B"/></radialGradient>
    <filter id="ck-blur" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="5"/></filter>
   </defs>
   <circle cx="240" cy="240" r={R} fill="none" stroke="#12283F" strokeWidth="16"/>
   {segs.map(s=>{const size=Math.max(0,s.frac*L-7);return s.n>0?<g key={s.i} transform="rotate(-90 240 240)" fill="none" stroke={stateColors[s.i]} strokeDasharray={`${size} ${L-size}`} strokeDashoffset={-s.start*L}><circle cx="240" cy="240" r={R} strokeWidth="24" opacity=".4" filter="url(#ck-blur)"/><circle cx="240" cy="240" r={R} strokeWidth="10" strokeLinecap="round"/></g>:null;})}
   <circle cx="240" cy="240" r="124" fill="url(#ck-disc)" stroke="#2E6E93" strokeOpacity=".8"/>
   <path d="M6 60V6H60 M420 6H474V60 M6 420V474H60 M420 474H474V420" fill="none" stroke="#6AB8D0" strokeOpacity=".75" strokeWidth="1.5"/>
   <path d="M0 240H10 M470 240H480 M240 0V10 M240 470V480" stroke="#9FDFF5" strokeWidth="2"/>
  </svg>
  {dots.map(dot=>{const r=dot.i===0?4:3.2,at=(radius:number)=>({left:`${(dot.x-radius)/4.8}%`,top:`${(dot.y-radius)/4.8}%`,width:`${radius/2.4}%`,height:`${radius/2.4}%`});return [
   dot.i===0&&<span key={`${dot.key}-attn`} className="ck-attn" aria-hidden="true" style={{...at(4),borderColor:stateColors[0],animationDelay:`${-dot.f*9}s`}}/>,
   <span key={dot.key} className="ck-blip" aria-hidden="true" style={{...at(r),background:stateColors[dot.i],animationDelay:`${dot.f*6-6}s`}}/>];})}
  <svg className="ck-orbit" viewBox="0 0 480 480" aria-hidden="true" fill="none" style={{animation:'ck-spin 30s linear infinite'}}><circle cx="240" cy="240" r="140" stroke="#7FDDF5" strokeOpacity=".55" strokeDasharray="16 8 2 8"/></svg>
  <svg className="ck-orbit" viewBox="0 0 480 480" aria-hidden="true" fill="none" style={{animation:'ck-spin-r 46s linear infinite'}}><polygon points={Array.from({length:6},(_,i)=>`${240+Math.cos(i*Math.PI/3)*112},${240+Math.sin(i*Math.PI/3)*112}`).join(' ')} stroke={C.cyan} strokeOpacity=".28"/></svg>
  <svg className="ck-orbit" viewBox="0 0 480 480" aria-hidden="true" fill="none" style={{animation:'ck-spin 12s linear infinite'}}><circle cx="240" cy="240" r="102" stroke={C.cyan} strokeWidth="2" strokeLinecap="round" strokeDasharray="46 168"/></svg>
  <div className="ck-sweep" aria-hidden="true"/>
  <div className="ck-gyro g1" aria-hidden="true"/><div className="ck-gyro g2" aria-hidden="true"/><div className="ck-gyro g3" aria-hidden="true"/>
  <svg viewBox="0 0 480 480" aria-hidden="true">
   <text x="240" y="196" fill="#9CC4D9" fontSize="12" letterSpacing="5" textAnchor="middle" fontFamily="ui-monospace,Menlo,monospace">OPEN TASKS</text>
   <text x="240" y="278" fill="#F4FCFF" fontFamily="system-ui" fontSize="92" fontWeight="300" letterSpacing="-4" textAnchor="middle" style={{filter:'drop-shadow(0 0 14px #5fe3ffcc)'}}>{total}</text>
   <text x="240" y="308" fill="#9CC4D9" fontSize="13" textAnchor="middle">项未验收任务</text>
  </svg>
 </div></div>;
},(prev,next)=>prev.total===next.total&&prev.counts.every((n,i)=>n===next.counts[i]));

function Chart({values,empty}:{values:number[];empty:boolean}){
 const motion=useMotionEnabled(),max=Math.max(1,...values),w=680,h=170,lastValue=values.at(-1)||0;
 if(!web)return <View style={{height:100,flexDirection:'row',alignItems:'flex-end'}}>{values.map((v,i)=><View key={i} style={{flex:1,height:Math.max(1,v/max*100),backgroundColor:C.cyan}}/>)}</View>;
 const x=(i:number)=>i*w/Math.max(1,values.length-1),y=(v:number)=>h-v/max*(h-34);
 const points=values.map((v,i)=>`${x(i)},${y(v)}`).join(' '),peak=values.indexOf(Math.max(...values));
 return <div style={{position:'relative'}}><svg viewBox={`0 0 ${w} ${h+28}`} role="img" aria-label={empty?'暂无实时输出数据':`最近三十分钟输出趋势，每格十秒，峰值 ${max} tokens`} style={{width:'100%',display:'block',overflow:'visible'}}>
  <defs><linearGradient id="ck-area" x1="0" y1="0" x2="0" y2="1"><stop stopColor={C.cyan} stopOpacity=".42"/><stop offset="1" stopColor={C.cyan} stopOpacity="0"/></linearGradient><linearGradient id="ck-stroke" x1="0" y1="0" x2="1" y2="0"><stop stopColor={C.violet}/><stop offset=".6" stopColor={C.cyan}/><stop offset="1" stopColor="#E4FCFF"/></linearGradient><filter id="ck-line-glow" x="-10%" y="-50%" width="120%" height="200%"><feGaussianBlur stdDeviation="5"/></filter></defs>
  {[0,1,2,3].map(i=><line key={i} x1="0" x2={w} y1={i*h/3} y2={i*h/3} stroke="#5FB8E0" opacity=".16" strokeDasharray="2 6"/>)}
  {Array.from({length:13},(_,i)=><line key={i} x1={i*w/12} x2={i*w/12} y1="0" y2={h} stroke="#5FB8E0" opacity=".08"/>)}
  {!empty&&<>
   <polygon points={`0,${h} ${points} ${w},${h}`} fill="url(#ck-area)"/>
   <polyline points={points} fill="none" stroke={C.cyan} strokeWidth="7" opacity=".45" filter="url(#ck-line-glow)"/>
   <polyline points={points} fill="none" stroke="url(#ck-stroke)" strokeWidth="2.2" strokeLinejoin="round"/>
   {values[peak]>0&&<g><line x1={x(peak)} x2={x(peak)} y1={y(values[peak])} y2={h} stroke="#E4FCFF" opacity=".35" strokeDasharray="2 4"/><rect x={x(peak)-3.5} y={y(values[peak])-3.5} width="7" height="7" fill="#E4FCFF" transform={`rotate(45 ${x(peak)} ${y(values[peak])})`}/><text x={Math.min(w-90,Math.max(90,x(peak)))} y={Math.max(13,y(values[peak])-12)} fill="#E4FCFF" fontSize="15" fontFamily="monospace" textAnchor="middle">峰值 {fmt(values[peak])} / 10s</text></g>}
   <circle cx={w} cy={y(lastValue)} r="3.5" fill="#E4FCFF"/>
  </>}
  <g fill="#8FB0C6" fontSize="14" fontFamily="monospace"><text x="0" y={h+22}>−30m</text><text x={w/2} y={h+22} textAnchor="middle">−15m</text><text x={w} y={h+22} textAnchor="end">NOW</text></g>
 </svg>{!empty&&motion&&lastValue>0&&<span className="ck-live" aria-hidden="true" style={{left:'100%',top:`${y(lastValue)/(h+28)*100}%`}}/>}</div>;
}

function Panel({title,code,note,children}:{title:string;code:string;note?:string;children:ReactNode}){
 return <View testID="ck-panel" style={{borderWidth:1,borderColor:C.line,borderRadius:4,padding:18,gap:14,minWidth:0,backgroundColor:C.panel}}>
  <EdgeGlow/>
  <View style={{gap:9}}>
   <View style={{flexDirection:'row',alignItems:'center',gap:9}}><View style={{width:7,height:7,backgroundColor:C.cyan,transform:[{rotate:'45deg'}]}}/><Text accessibilityRole="header" style={{flex:1,color:C.ink,fontWeight:'700',fontSize:15,letterSpacing:1}}>{title}</Text><Text style={[{color:C.dim,fontSize:9,letterSpacing:2},mono]}>{code}</Text></View>
   {web&&<div className="ck-rule" aria-hidden="true"/>}
   {!!note&&<Text style={{color:C.muted,fontSize:11,lineHeight:17}}>{note}</Text>}
  </View>
  {children}
 </View>;
}

const Clock=memo(function Clock({now}:{now:number}){
 const motion=useMotionEnabled(),[time,setTime]=useState(()=>Date.now());
 useEffect(()=>{if(!motion)return;setTime(Date.now());const id=setInterval(()=>setTime(Date.now()),1000);return()=>clearInterval(id);},[motion]);
 const date=new Date(motion?time:now);
 return <Text style={[{color:C.ink,fontSize:12,letterSpacing:2,fontVariant:['tabular-nums']},mono]}>{date.toLocaleDateString('zh-CN')}  {date.toLocaleTimeString('zh-CN',motion?{hour12:false}:{hour12:false,hour:'2-digit',minute:'2-digit'})}</Text>;
});

const Telemetry=memo(function Telemetry({source}:{source:LiveTokenSource}){
 const devices=source(),ready=devices.filter(x=>x.status==='ready'&&x.live),live=combineLive(ready.map(x=>x.live!),30),cost=combineCost(ready.map(x=>({label:x.label,live:x.live!}))),any=ready.length>0;
 const stat=(label:string,value:string,unit:string)=><View style={{flexGrow:1,flexBasis:90,borderLeftWidth:2,borderLeftColor:C.line,paddingLeft:10,gap:3}}><Text style={[{color:C.dim,fontSize:9,letterSpacing:1},mono]}>{label}</Text><Text style={{color:C.ink,fontSize:17,fontVariant:['tabular-nums']}}>{value}<Text style={{color:C.muted,fontSize:10}}> {unit}</Text></Text></View>;
 return <Panel title="实时输出" code="TELEMETRY" note="30 分钟窗口 / 10 秒采样">
  <View style={{flexDirection:'row',flexWrap:'wrap',gap:18,alignItems:'flex-end',justifyContent:'space-between'}}>
   <View><Text style={[{color:C.ink,fontSize:60,letterSpacing:-3,fontWeight:'300',fontVariant:['tabular-nums']},glow('#5fe3ffaa',18)]}>{any?fmt(live.rate):'—'}<Text style={{fontSize:13,color:C.muted,letterSpacing:0}}> tok/s</Text></Text><Text style={{color:C.muted,fontSize:10}}>近 60 秒平均输出</Text></View>
   <View style={{gap:6,paddingBottom:5}}><Text style={[{color:C.dim,fontSize:9,letterSpacing:1},mono]}>TODAY / API 标价估算</Text><Text style={[{color:'#FFD9A8',fontSize:24,fontVariant:['tabular-nums']},glow('#ffba7a77',12)]}>{any&&cost.usd!==null?`≈ ${usd(cost.usd)}`:'—'}</Text></View>
  </View>
  <Chart values={live.output} empty={!any}/>
  <View style={{flexDirection:'row',flexWrap:'wrap',gap:12}}>{stat('读入',any?fmt(live.inputRate):'—','tok/s')}{stat('调用',any?fmt(live.calls):'—','次/分')}{stat('实时接入',`${ready.length}/${devices.length}`,'台')}</View>
  {!any&&<Text style={{color:C.muted,fontSize:11}}>暂无实时数据；零输出与未接入不是同一种状态。</Text>}
  <Text style={{color:C.muted,fontSize:10,lineHeight:16}}>输出不代表成果 · 估算非订阅账单 {costNote(cost,fmt)}</Text>
  <View style={{flexDirection:'row',flexWrap:'wrap',gap:12}}>{devices.map(x=><Text key={x.id} style={{color:x.status==='ready'?C.teal:C.muted,fontSize:10}}>{x.status==='ready'?'●':'○'} {x.label} · {tokenState[x.status]}</Text>)}</View>
 </Panel>;
});

const TickerItem=memo(function TickerItem({bucket,title,project,updated}:{
 bucket:Task['bucket'];title:string;project:string;updated:string
}){
 return <span><b style={{color:stateColors[0]}}>▲ {labels[bucket]}</b><em>{title}</em> · {project} · 最后更新 {updated}</span>;
});

type Counts=[number,number,number,number];
type Show=OverviewProps['onShow'];
type Device=Pick<OverviewProps['hosts'][number],'id'|'label'|'status'|'error'>&{total:number;needs:number};
const sameCounts=(a:Counts,b:Counts)=>a.every((v,i)=>v===b[i]);

// 只把可见字段传给各区块。相同内容不必因同步时间、详情对象或其他任务的标题变化而重绘。
type HeroProps={counts:Counts;hosts:Device[];projects:number;onShow:Show;onPriority:()=>void};
const Hero=memo(function Hero({counts,hosts,projects,onShow,onPriority}:HeroProps){
 const motion=useMotionEnabled(),online=hosts.filter(h=>h.status==='online').length;
 const total=counts.reduce((sum,n)=>sum+n,0);
 const callout=(i:number,label:string,code:string,scope:Parameters<typeof onShow>[0])=><Pressable key={label} testID={`ck-callout-${i}`} accessibilityRole="button" accessibilityLabel={`设计预览${label} ${counts[i]}`} onPress={()=>onShow(scope)} style={{flexGrow:1,flexBasis:118,minWidth:0,paddingVertical:12,paddingHorizontal:14,borderRadius:4,borderWidth:1,borderColor:C.line,backgroundColor:C.panel,gap:6}}>
  <EdgeGlow/>
  <View style={{flexDirection:'row',justifyContent:'space-between',gap:6}}><Text style={{color:C.muted,fontSize:11}}>{label}</Text><Text style={[{color:stateColors[i],fontSize:9,letterSpacing:1},mono]}>{code}</Text></View>
  <Text style={[{color:stateColors[i],fontSize:40,lineHeight:44,fontWeight:'300',fontVariant:['tabular-nums']},glow(stateColors[i]+'99')]}>{String(counts[i]).padStart(2,'0')}</Text>
  {web&&<div className="ck-pips" aria-hidden="true">{Array.from({length:Math.min(20,counts[i])},(_,k)=><i key={k}/>)}</div>}
  <Text style={{color:C.dim,fontSize:10}}>查看任务 ↗</Text>
 </Pressable>;

 return (
  <View testID="ck-hero" style={{borderRadius:6,borderWidth:1,borderColor:C.line,overflow:'hidden',padding:22,flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:30}}>
   <EdgeGlow/>
   {web&&<><StarField motion={motion}/><div className="ck-floor" aria-hidden="true"><i><b/></i></div><div className="ck-vignette" aria-hidden="true"/></>}
   <View style={{flex:1,flexBasis:250,minWidth:0,gap:20}}>
    <View style={{gap:10}}>
     <Text style={[{color:C.cyan,fontSize:10,letterSpacing:3},mono]}>PASEO / COMMAND DECK</Text>
     {web?<><div className="ck-title" role="heading" aria-level={2} data-text="任务指挥舱">任务指挥舱</div><div className="ck-sub">全局态势，实时掌握。</div></>:<Text accessibilityRole="header" style={{color:C.ink,fontSize:34,fontWeight:'700'}}>任务指挥舱</Text>}
     <Text style={{color:C.muted,fontSize:13,lineHeight:22}}>{counts[2]} 项正在推进，{counts[1]} 项等待验收。{'\n'}{counts[0]?`${counts[0]} 项任务需要你的判断或操作。`:'目前没有任务需要你介入。'}</Text>
     <View style={{flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:12,marginTop:4}}>
      {web?<div style={{position:'relative'}}>{counts[0]>0&&<span className="ck-cta-glow" aria-hidden="true"/>}<Pressable testID={counts[0]?'ck-cta-hot':'ck-cta'} accessibilityRole="button" accessibilityLabel="开始处理优先任务" onPress={onPriority} style={{backgroundColor:C.cyan,borderRadius:3,paddingHorizontal:20,paddingVertical:13,flexDirection:'row',gap:8,alignItems:'center'}}><Text style={{color:'#04121F',fontWeight:'800',fontSize:12,letterSpacing:1}}>{counts[0]?'处理优先任务':'查看待验收成果'}</Text>{web?<span className="ck-chev" aria-hidden="true" style={{color:'#04121F',fontWeight:800,fontSize:13,letterSpacing:-2}}><i>›</i><i>›</i><i>›</i></span>:<Text style={{color:'#04121F'}}>↗</Text>}</Pressable></div>:<Pressable testID={counts[0]?'ck-cta-hot':'ck-cta'} accessibilityRole="button" accessibilityLabel="开始处理优先任务" onPress={onPriority} style={{backgroundColor:C.cyan,borderRadius:3,paddingHorizontal:20,paddingVertical:13,flexDirection:'row',gap:8,alignItems:'center'}}><Text style={{color:'#04121F',fontWeight:'800',fontSize:12,letterSpacing:1}}>{counts[0]?'处理优先任务':'查看待验收成果'}</Text>{web?<span className="ck-chev" aria-hidden="true" style={{color:'#04121F',fontWeight:800,fontSize:13,letterSpacing:-2}}><i>›</i><i>›</i><i>›</i></span>:<Text style={{color:'#04121F'}}>↗</Text>}</Pressable>}
      <Text style={{color:C.muted,fontSize:11}}>{projects} 个项目 · {online}/{hosts.length} 台在线</Text>
     </View>
    </View>
    <View style={{flexDirection:'row',flexWrap:'wrap',gap:10}}>{callout(0,'需要你处理','NEEDS',{needs:true})}{callout(1,'等你验收','REVIEW',{bucket:'review'})}</View>
   </View>
   <View style={{flex:1.5,flexBasis:300,minWidth:0,alignItems:'center'}}><Core counts={counts} total={total}/></View>
   <View style={{flex:1,flexBasis:250,minWidth:0,gap:20}}>
    <View style={{gap:6}}>
     <View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center'}}><Text style={[{color:C.cyan,fontSize:10,letterSpacing:3},mono]}>DEVICE LINKS</Text><Text style={[{color:C.muted,fontSize:10},mono]}>{online}/{hosts.length} 在线</Text></View>
     {hosts.length?hosts.map(h=>{const n=h.needs,on=h.status==='online';return <Pressable key={h.id} testID="ck-host" accessibilityRole="button" accessibilityLabel={`设计预览设备：${h.label}`} onPress={()=>onShow({host:h.id})} style={{borderBottomWidth:1,borderBottomColor:C.line,paddingVertical:9,gap:6}}>
      <View style={{flexDirection:'row',gap:9,alignItems:'center'}}>{web?<><div className={on?'ck-link':'ck-link off'} aria-hidden="true" style={{flex:'0 0 26px'}}><i/></div><span className={on?'ck-ping':'ck-ping off'} aria-hidden="true"/></>:<View style={{width:8,height:8,borderRadius:4,backgroundColor:on?C.teal:C.dim}}/>}<Text numberOfLines={1} style={{flex:1,color:C.ink,fontWeight:'600',fontSize:13}}>{h.label}</Text><Text style={{color:on?C.teal:C.muted,fontSize:10}}>{hostState[h.status]}</Text></View>
      <Text style={{color:C.muted,fontSize:11}}>{h.total} 项未验收 · <Text style={{color:n?stateColors[0]:C.muted}}>{n} 项需要你</Text></Text>
      {!!h.error&&<Text style={{color:C.muted,fontSize:10}}>{h.error}</Text>}
     </Pressable>;}):<Text style={{color:C.muted,fontSize:12}}>没有设备状态数据</Text>}
     <Text style={{color:C.dim,fontSize:10}}>连接状态与任务状态独立显示</Text>
    </View>
    <View style={{flexDirection:'row',flexWrap:'wrap',gap:10}}>{callout(2,'正在推进','RUNNING',{bucket:'running'})}{callout(3,'待梳理','UNSORTED',{bucket:'unknown'})}</View>
   </View>
  </View>

 );
},(a,b)=>a.onShow===b.onShow&&a.onPriority===b.onPriority&&a.projects===b.projects&&sameCounts(a.counts,b.counts)
 &&a.hosts.length===b.hosts.length&&a.hosts.every((h,i)=>{
  const other=b.hosts[i];
  return h.id===other.id&&h.label===other.label&&h.status===other.status&&h.error===other.error&&h.total===other.total&&h.needs===other.needs;
 }));

type ProjectProps={project:string;label:string;index:number;counts:Counts;onShow:Show};
const ProjectCell=memo(function ProjectCell({project,label,index,counts,onShow}:ProjectProps){
 const total=counts.reduce((sum,n)=>sum+n,0),n=counts[0];
 const ring=()=>{if(!web)return null;const L=2*Math.PI*17;let acc=0;return <div className="ck-ring" aria-hidden="true"><span className="ck-ring-dash"/><svg viewBox="0 0 44 44" width="44" height="44" style={{position:'absolute',inset:0}}><circle cx="22" cy="22" r="17" fill="none" stroke="#12283F" strokeWidth="5"/>{groups4.map((g,i)=>{const n=counts[i],size=n/total*L,start=acc;acc+=size;return n?<circle key={g} cx="22" cy="22" r="17" fill="none" stroke={stateColors[i]} strokeWidth="5" strokeDasharray={`${Math.max(.5,size-1.5)} ${L}`} strokeDashoffset={-start} transform="rotate(-90 22 22)"/>:null;})}</svg></div>;};

 return <Pressable testID="ck-cell" accessibilityRole="button" accessibilityLabel={`设计预览项目：${label}`} onPress={()=>onShow({project})} style={{flexGrow:1,flexBasis:130,minWidth:0,padding:16,borderRadius:4,borderWidth:1,borderColor:C.line,gap:12}}>
      <View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center'}}><Text style={[{color:C.cyan,fontSize:26,fontWeight:'300'},mono]}>{String(index+1).padStart(2,'0')}</Text>{ring()}</View>
      <Text numberOfLines={1} style={{color:C.ink,fontSize:15,fontWeight:'700'}}>{label}</Text>
      <View style={{flexDirection:'row',gap:3,height:4}}>{groups4.map((g,i)=>{const count=counts[i];return count?<View key={g} style={{flex:count,backgroundColor:stateColors[i],borderRadius:2}}/>:null;})}{web&&<div className="ck-shimmer" aria-hidden="true"/>}</View>
      <Text style={{color:C.muted,fontSize:12}}>{total} 项未验收</Text>
      <Text style={{color:n?stateColors[0]:C.dim,fontSize:12}}>{n} 项需要你 →</Text>
     </Pressable>;
},(a,b)=>a.project===b.project&&a.label===b.label&&a.index===b.index&&a.onShow===b.onShow&&sameCounts(a.counts,b.counts));

type RowProps=Pick<Task,'title'|'summary'|'reason'|'bucket'>&{
 id:string;i:number;project:string;updated:string;host?:string;onOpen:(key:string)=>void
};
const QueueRow=memo(function QueueRow({id,i,title,summary,reason,bucket,project,updated,host,onOpen}:RowProps){
 const colorIndex=groups4.indexOf(groupOf(bucket));
 return <Pressable testID={`ck-row-${colorIndex}`} accessibilityRole="button" accessibilityLabel={`设计预览打开任务：${title}`} onPress={()=>onOpen(id)} style={{paddingVertical:12,paddingLeft:14,paddingRight:6,borderBottomWidth:1,borderBottomColor:C.line,flexDirection:'row',gap:12,alignItems:'flex-start'}}>
  <Text style={[{color:C.cyan,fontSize:11,paddingTop:3},mono]}>{String(i+1).padStart(2,'0')}</Text>
  <View style={{flex:1,minWidth:0,gap:5}}>
   <Text numberOfLines={2} style={{color:C.ink,fontSize:13,fontWeight:'600',lineHeight:20}}>{title}</Text>
   <Text numberOfLines={1} style={{color:C.muted,fontSize:11,lineHeight:18}}>{summary?.replace(/\[([^\]]+)\]\([^)]+\)/g,'$1')||reason||'打开查看任务上下文'}</Text>
   <Text style={{color:stateColors[colorIndex],fontSize:10}}>{labels[bucket]} · {project}</Text>
   <Text style={{color:C.dim,fontSize:10}}>最后更新 {updated} · {host||'本机'}</Text>
  </View>
  <Text style={{color:C.cyan}}>↗</Text>
 </Pressable>;
});

// 点击时使用最后一次已提交渲染的数据，包括未显示在卡片上的 stale、版本号和回复内容。
function useLatestHandler<Args extends unknown[]>(handler:(...args:Args)=>void){
 const ref=useRef(handler);
 useLayoutEffect(()=>{ref.current=handler;});
 return useCallback((...args:Args)=>ref.current(...args),[]);
}

export function Cockpit({tasks,hosts,now,onOpen,onShow:show,liveTokens,effects,onToggleEffects}:OverviewProps&{effects:boolean;onToggleEffects:()=>void}){
 const motion=useMotionEnabled(),light=usePointerLight(motion),styles=useMemo(css,[]);
 const backdrop=useRef<HTMLDivElement>(null);
 useCockpitVisibility(backdrop);
 const counts:Counts=[0,0,0,0],needs:Task[]=[],reviews:Task[]=[];
 const groups=new Map<string,{label:string;counts:Counts}>();
 const devices:Device[]=hosts.map(({id,label,status,error})=>({id,label,status,error,total:0,needs:0}));
 const byId=new Map(devices.map(device=>[device.id,device]));
 for(const t of tasks){
  if(t.bucket==='accepted')continue;
  const i=groupIndex(t);
  counts[i]++;
  if(i===0)needs.push(t);
  if(i===1)reviews.push(t);
  const project=t.project||t.workspace;
  let group=groups.get(project);
  if(!group){group={label:projectName(t),counts:[0,0,0,0]};groups.set(project,group);}
  group.counts[i]++;
  const device=t.hostId?byId.get(t.hostId):devices.length===1?devices[0]:undefined;
  if(device){device.total++;if(i===0)device.needs++;}
 }
 needs.sort((a,b)=>a.updatedAt.localeCompare(b.updatedAt));
 const onShow=useLatestHandler(show);
 const onPriority=useLatestHandler(()=>needs[0]?onOpen(needs[0]):show({bucket:'review'}));
 const openByKey=useLatestHandler((key:string)=>{
  const task=tasks.find(t=>taskKey(t)===key);
  if(task)onOpen(task);
 });
 const queue=(list:Task[],limit:number)=><View>{list.length?list.slice(0,limit).map((t,i)=>
  <QueueRow key={taskKey(t)} id={taskKey(t)} i={i} title={t.title} summary={t.summary} reason={t.reason}
   bucket={t.bucket} project={projectName(t)} updated={age(t.updatedAt,now)} host={t.hostLabel} onOpen={openByKey}/>
 ):<Text style={{color:C.muted,fontSize:13}}>当前范围没有此类任务。</Text>}</View>;

 return <>
  {web&&<style>{styles}</style>}
  {web&&<div ref={backdrop} className="ck-backdrop" data-paused={!motion} aria-hidden="true"><div ref={light} className="ck-light"/><div className="ck-hexgrid"/><div className="ck-aurora a"/><div className="ck-aurora b"/><div className="ck-beam"/></div>}

  <View style={{flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:12}}>
   <View style={{flexDirection:'row',alignItems:'center',gap:9}}>{web&&<span className="ck-dot" aria-hidden="true"/>}<Text accessibilityRole="header" style={[{color:C.cyan,fontSize:11,letterSpacing:3,fontWeight:'600'},mono]}>融合 · 任务指挥台</Text></View>
   {web?<div className="ck-scanner" aria-hidden="true"/>:<View style={{flex:1}}/>}
   <Clock now={now}/>
   <Pressable accessibilityRole="button" accessibilityLabel={effects?'暂停指挥舱动效':'开启指挥舱动效'} onPress={onToggleEffects} style={{paddingHorizontal:12,paddingVertical:7,borderWidth:1,borderColor:C.cyan,borderRadius:3,backgroundColor:'#5fe3ff14'}}><Text style={[{color:C.cyan,fontSize:10,letterSpacing:1},mono]}>{effects?'Ⅱ 暂停动效':'▷ 开启动效'}</Text></Pressable>
  </View>

  {web&&needs.length>0&&<div className="ck-ticker" aria-hidden="true" style={{'--ck-d':`${Math.max(24,needs.length*7)}s`} as CSSProperties}><div>{[0,1].map(copy=>needs.map(t=><TickerItem key={copy+taskKey(t)} bucket={t.bucket} title={t.title} project={projectName(t)} updated={age(t.updatedAt,now)}/>))}</div></div>}

  <Hero counts={counts} hosts={devices} projects={groups.size} onShow={onShow} onPriority={onPriority}/>

  <View style={{flexDirection:'row',flexWrap:'wrap',gap:16,alignItems:'flex-start'}}>
   <View style={{flex:3,flexBasis:360,minWidth:0,gap:16}}>
    <Panel title="优先处理" code="QUEUE / 01" note={`共 ${needs.length} 项 · 按最后更新时间从早到晚排列`}>{queue(needs,4)}{needs.length>4&&<Pressable accessibilityRole="button" onPress={()=>onShow({needs:true})}><Text style={{color:C.cyan,fontSize:12}}>查看全部 {needs.length} 项 →</Text></Pressable>}</Panel>
    <Panel title="项目总览" code="SECTORS" note="按当前筛选范围汇总，点击进入项目任务">
     <View testID="ck-projects" style={{flexDirection:'row',flexWrap:'wrap',gap:12}}>
      {[...groups].map(([project,group],index)=><ProjectCell key={project} project={project} index={index} {...group} onShow={onShow}/>)}
      {!groups.size&&<Text style={{color:C.muted}}>暂无项目</Text>}
     </View>
    </Panel>
   </View>
   <View style={{flex:2,flexBasis:250,minWidth:0,gap:16}}>
    <Telemetry source={liveTokens||fallback}/>
    <Panel title="待验收成果" code="REVIEW" note="完成声明仍需要核对证据">{queue(reviews,3)}</Panel>
   </View>
  </View>

  <View style={{flexDirection:'row',flexWrap:'wrap',gap:14}}>{['需要你','待验收','执行中','待梳理'].map((label,i)=><Text key={label} style={{color:stateColors[i],fontSize:10}}>● {label}</Text>)}<Text style={{color:C.dim,fontSize:10,flexShrink:1}}>核心外圈每个圆点 = 一项真实任务（每类最多 24 点）；星流、扫描光束、轨道与边框流光是装饰，不代表事件、采样或进度。</Text></View>
 </>;
}
