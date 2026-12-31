import {useLayoutEffect,useMemo,useRef,useState} from 'react';
import {Text,View} from 'react-native';
import {digitCells,GLYPH_HEIGHT,placeDots,waitPosition,waitTicks} from '../shared/matrix';
import {useMotionEnabled} from './motion';
import {mono,type,web,type Palette} from './theme';
import {Stack} from './ui';

export type MatrixItem={key:string;updatedAt:string;color:string;title:string;note:string;live?:boolean};
type Props={
 /** null 表示还没读到，画一横。 */
 value:number|null;items:MatrixItem[];p:Palette;now:number;label:string;onNeeds:()=>void;onOpen:(key:string)=>void};

/**
 * 点阵屏：左侧是在等你的会话数，右侧每个色块对应一个真实会话，越靠左越久没有更新。
 * 画布只在数据或尺寸变化时重画；呼吸和扫光只动 transform / opacity，移出屏幕即暂停。
 * 提示框会伸到下方内容上，放它的容器要设 zIndex，否则会被后面的内容盖住。
 */
export function WaitMatrix(props:Props){return web?<MatrixCanvas {...props}/>:<MatrixFallback {...props}/>;}

function MatrixFallback({value,items,p,label}:Props){
 const parts=[...new Set(items.map(i=>i.color))].map(color=>({color,value:items.filter(i=>i.color===color).length}));
 return <View accessible accessibilityLabel={label} style={{gap:8}}><Text style={{...type.meta,color:p.sub}}>在等你</Text><Text style={{...mono,color:p.ink,fontSize:40,lineHeight:46,fontWeight:'500'}}>{value??'—'}</Text><Stack parts={parts} p={p} height={8}/></View>;
}

const css=(id:string,w:number,band:number)=>`
@keyframes ${id}-breathe{50%{opacity:.4}}
@keyframes ${id}-scan{from{transform:translateX(${-band}px)}to{transform:translateX(${w}px)}}
@keyframes ${id}-hold{from{transform:translateX(${band}px)}to{transform:translateX(${-w}px)}}
[data-matrix="${id}"][data-off] *{animation-play-state:paused!important}
[data-matrix="${id}"] .live{animation:${id}-breathe 2.4s ease-in-out infinite}
[data-matrix="${id}"] .scan{position:absolute;top:0;left:0;width:${band}px;overflow:hidden;pointer-events:none;will-change:transform;animation:${id}-scan 7s linear infinite;-webkit-mask-image:linear-gradient(90deg,transparent,#000 78%,transparent);mask-image:linear-gradient(90deg,transparent,#000 78%,transparent)}
[data-matrix="${id}"] .scan canvas{will-change:transform;animation:${id}-hold 7s linear infinite}
@media(prefers-reduced-motion:reduce){[data-matrix="${id}"] .live{animation:none}[data-matrix="${id}"] .scan{display:none}}
`;

function MatrixCanvas({value,items,p,now,label,onNeeds,onOpen}:Props){
 const box=useRef<HTMLDivElement>(null),grid=useRef<HTMLCanvasElement>(null),live=useRef<HTMLCanvasElement>(null),glow=useRef<HTMLCanvasElement>(null);
 const [width,setWidth]=useState(0),[hover,setHover]=useState<string|null>(null),motion=useMotionEnabled();
 useLayoutEffect(()=>{
  const node=box.current;if(!node)return;
  // 被隐藏时宽度是 0，保留上次的值，重新显示时下面的内容不会跳。
  const measure=()=>{if(node.clientWidth)setWidth(Math.floor(node.clientWidth));};measure();
  const size=new ResizeObserver(measure);size.observe(node);
  const seen=typeof IntersectionObserver==='undefined'?null:new IntersectionObserver(([entry])=>entry.isIntersecting?node.removeAttribute('data-off'):node.setAttribute('data-off',''));seen?.observe(node);
  return()=>{size.disconnect();seen?.disconnect();};
 },[]);
 const id='wb-hero',pitch=width>=700?8:7,scale=width>=860?3:width>=460?2:1,margin=3,rows=GLYPH_HEIGHT*scale+margin*2;
 const digits=useMemo(()=>digitCells(value,scale),[value,scale]);
 const columns=Math.floor(width/pitch),left=2,start=left+digits.width+3+scale*2,span=Math.max(0,columns-start-2);
 // 每个会话占 unit×unit 个灯珠，彼此隔开一格；最右一列是“现在”，最下一行贴底。
 const unit=width>=460&&Math.floor((span+1)/3)*Math.floor((rows+1)/3)>=items.length?2:1,step=unit>1?3:1;
 const slots=Math.floor((span+step-unit)/step),levels=Math.floor((rows+step-unit)/step),slotX=(slot:number)=>start+span-unit-(slots-1-slot)*step;
 const dots=useMemo(()=>placeDots(items.map(i=>now-Date.parse(i.updatedAt)),slots,levels).map(d=>({...d,x:slotX(d.x),y:rows-unit-(levels-1-d.y)*step})),[items,now,slots,levels,rows,start,span]);
 const tickX=(age:number)=>slotX(slots-1-Math.round(waitPosition(age)*(slots-1))),center=(cell:number,size=unit)=>(cell+size/2)*pitch,height=rows*pitch;
 const picture=JSON.stringify([width,rows,pitch,start,value,dots.map(d=>[d.x,d.y,items[d.index].color,!!items[d.index].live]),p.ink,p.strong,p.faint,p.muted]);
 useLayoutEffect(()=>{
  if(!width)return;
  const ratio=Math.min(2,globalThis.devicePixelRatio||1),ticks=new Set(slots>0?waitTicks.flatMap(t=>Array.from({length:unit},(_,i)=>tickX(t.age)+i)):[]);
  const open=(ref:typeof grid)=>{const c=ref.current,g=c?.getContext('2d');if(!c||!g)return null;c.width=width*ratio;c.height=height*ratio;g.setTransform(ratio,0,0,ratio,0,0);return g;};
  const small=Math.max(1,pitch*.2),dot=(g:CanvasRenderingContext2D,x:number,y:number,r:number)=>{g.beginPath();g.arc(center(x,1),center(y,1),r,0,Math.PI*2);g.fill();};
  const base=open(grid),glowing=open(glow),breathing=open(live);
  for(let x=0;x<columns;x++)for(let y=0;y<rows;y++){
   const px=center(x,1)-small/2,py=center(y,1)-small/2;
   if(base){base.fillStyle=ticks.has(x)?p.faint:p.strong;base.fillRect(px,py,small,small);}
   if(glowing){glowing.fillStyle=p.sub;glowing.fillRect(px,py,small,small);}
  }
  const lit=pitch*.36;
  if(base){base.fillStyle=p.ink;for(const [x,y] of digits.cells)dot(base,x+left,y+margin,lit);}
  for(const d of dots){const item=items[d.index],g=item.live?breathing:base;if(!g)continue;g.fillStyle=item.color;for(let x=0;x<unit;x++)for(let y=0;y<unit;y++)dot(g,d.x+x,d.y+y,lit);}
 },[picture]);
 const nearest=(event:{clientX:number;clientY:number})=>{
  const rect=box.current?.getBoundingClientRect();if(!rect)return null;
  let best:string|null=null,limit=14;
  for(const d of dots){const distance=Math.hypot(rect.left+center(d.x)-event.clientX,rect.top+center(d.y)-event.clientY);if(distance<limit){limit=distance;best=items[d.index].key;}}
  return best;
 };
 // 悬停记的是会话而不是第几个色块：数据刷新、色块移位后，提示框仍说同一个会话。
 const find=(key:string|null)=>key?dots.find(d=>items[d.index].key===key):undefined;
 const tip=find(hover),band=220;
 let edge=Infinity;
 const labels=[...waitTicks].reverse().map(t=>({text:t.label,x:center(tickX(t.age))})).filter((t,i,all)=>{const end=i===all.length-1;if(edge-t.x<46||!end&&t.x-all.at(-1)!.x<46)return false;edge=t.x;return true;});
 const canvasStyle={position:'absolute',top:0,left:0,width,height,pointerEvents:'none'} as const;
 return <div ref={box} data-matrix={id} data-testid="matrix-hero" role="img" aria-label={label}
  onPointerMove={e=>setHover(nearest(e))} onPointerLeave={()=>setHover(null)} onClick={e=>{const key=tip?hover:nearest(e);if(key)onOpen(key);else if(e.clientX-e.currentTarget.getBoundingClientRect().left<start*pitch)onNeeds();}}
  style={{position:'relative',width:'100%',height:height+20,cursor:'pointer',userSelect:'none'}}>
  <style>{css(id,width,band)}</style>
  <canvas ref={grid} style={canvasStyle} aria-label={`在等你 ${value??'—'}`}/>
  <span aria-hidden="true" style={{position:'absolute',top:height+4,left:center(left,digits.width),transform:'translateX(-50%)',whiteSpace:'nowrap',fontSize:12,lineHeight:'16px',color:p.sub}}>在等你</span>
  <div className="scan" aria-hidden="true" data-testid="matrix-scan" style={{height,display:motion&&width?undefined:'none'}}><canvas ref={glow} style={{width,height,display:'block'}}/></div>
  <canvas ref={live} className={motion?'live':undefined} data-testid="matrix-live" style={canvasStyle}/>
  {tip&&<span aria-hidden="true" style={{position:'absolute',left:(tip.x-.22)*pitch,top:(tip.y-.22)*pitch,width:(unit+.44)*pitch,height:(unit+.44)*pitch,boxSizing:'border-box',borderRadius:pitch*.72,border:`1.5px solid ${p.muted}`,pointerEvents:'none'}}/>}
  {slots>0&&labels.map((t,i)=><span key={t.text} aria-hidden="true" style={{position:'absolute',top:height+4,left:t.x,transform:i===0?'translateX(-100%)':'translateX(-50%)',marginLeft:i===0?unit*pitch/2:0,whiteSpace:'nowrap',font:`11px/16px ${mono.fontFamily}`,color:p.muted}}>{t.text}</span>)}
  {tip&&<div data-testid="matrix-tip" style={{position:'absolute',zIndex:5,left:Math.max(130,Math.min(width-130,center(tip.x))),top:center(tip.y)+14,transform:'translateX(-50%)',width:'max-content',maxWidth:260,padding:'7px 10px',borderRadius:6,border:`1px solid ${p.strong}`,background:p.panel,pointerEvents:'none',boxShadow:'0 6px 20px rgba(0,0,0,.22)'}}>
   <Text style={{...type.meta,color:p.ink,fontWeight:'500'}} numberOfLines={2}>{items[tip.index].title}</Text>
   <Text style={{...type.code,fontSize:11,color:p.muted}} numberOfLines={1}>{items[tip.index].note}</Text>
  </div>}
 </div>;
}
