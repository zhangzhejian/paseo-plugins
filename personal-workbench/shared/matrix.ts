/** 点阵屏的纯计算部分：数字字形、等待时长刻度、会话落点。 */
const glyphs:Record<string,string>={
 '0':'01110100011001110101110011000101110','1':'00100011000010000100001000010001110',
 '2':'01110100010000100010001000100011111','3':'11111000100010000010000011000101110',
 '4':'00010001100101010010111110001000010','5':'11111100001111000001000011000101110',
 '6':'00110010001000011110100011000101110','7':'11111000010001000100010000100001000',
 '8':'01110100011000101110100011000101110','9':'01110100011000101111000010001001100',
 '—':'00000000000000011111000000000000000',
};
export const GLYPH_WIDTH=5,GLYPH_HEIGHT=7;

/** Lit cells of a number in 5×7 glyphs, one empty column between digits; null (not read yet) is a dash. */
export function digitCells(value:number|null,scale=1){
 const cells:Array<[number,number]>=[],text=value===null?'—':String(Math.max(0,Math.floor(value)));
 [...text].forEach((digit,n)=>{
  const left=n*(GLYPH_WIDTH+1)*scale;
  [...glyphs[digit]].forEach((bit,i)=>{
   if(bit!=='1')return;
   for(let x=0;x<scale;x++)for(let y=0;y<scale;y++)cells.push([left+i%GLYPH_WIDTH*scale+x,Math.floor(i/GLYPH_WIDTH)*scale+y]);
  });
 });
 return {cells,width:text.length*(GLYPH_WIDTH+1)*scale-scale,height:GLYPH_HEIGHT*scale};
}

const HOUR=3_600_000,DAY=24*HOUR;
/** 从左到右等距排列；会话多数放了一周以上，等距刻度让旧会话也排得开。 */
export const waitTicks=[{label:'30 天',age:30*DAY},{label:'14 天',age:14*DAY},{label:'7 天',age:7*DAY},{label:'3 天',age:3*DAY},{label:'1 天',age:DAY},{label:'6 小时',age:6*HOUR},{label:'1 小时',age:HOUR},{label:'现在',age:0}] as const;
/** 0 = just now, 1 = 30 days or longer. Ticks are evenly spaced, linear in between. */
export function waitPosition(age:number){
 const last=waitTicks.length-1,newer=waitTicks.findIndex(t=>t.age<=age);
 if(newer<0)return 0;
 if(newer===0)return 1;
 const from=waitTicks[newer].age,to=waitTicks[newer-1].age;
 return (last-newer+(age-from)/(to-from))/last;
}

export type Dot={x:number;y:number;index:number};
/**
 * One dot per session. Column = waiting time (now on the right); within a column dots stack up in the given order.
 * A column that overflows spreads evenly over its neighbours and pushes them aside, so a session that has waited
 * longer never ends up to the right of a newer one. Nothing is dropped until the whole area is full.
 */
export function placeDots(ages:number[],columns:number,rows:number):Dot[]{
 if(columns<1||rows<1)return [];
 type Run={items:number[];sum:number;from:number;width:number};
 const runs:Run[]=[],column=(age:number)=>columns-1-Math.round(waitPosition(age)*(columns-1));
 const oldest=ages.slice(0,columns*rows).map((_,index)=>index).sort((a,b)=>ages[b]-ages[a]||a-b);
 for(let i=0;i<oldest.length;){
  const wanted=column(ages[oldest[i]]),items:number[]=[];
  while(i<oldest.length&&column(ages[oldest[i]])===wanted)items.push(oldest[i++]);
  let run:Run={items,sum:wanted*items.length,from:0,width:0};
  for(;;){
   run.width=Math.ceil(run.items.length/rows);
   run.from=Math.max(0,Math.min(columns-run.width,Math.round(run.sum/run.items.length-(run.width-1)/2)));
   const before=runs.at(-1);
   if(!before||before.from+before.width<=run.from)break;
   runs.pop();run={...run,items:[...before.items,...run.items],sum:before.sum+run.sum};
  }
  runs.push(run);
 }
 return runs.flatMap(({items,from,width})=>Array.from({length:width},(_,c)=>items
  .filter((_,i)=>Math.floor(i*width/items.length)===c).sort((a,b)=>a-b)
  .map((index,level)=>({x:from+c,y:rows-1-level,index}))).flat());
}
