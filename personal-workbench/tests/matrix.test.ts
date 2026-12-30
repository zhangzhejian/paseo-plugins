import test from 'node:test';
import assert from 'node:assert/strict';
import {digitCells,placeDots,waitPosition,waitTicks} from '../shared/matrix';

const HOUR=3_600_000;
test('数字按 5×7 字形排布，放大后占用整数倍格子',()=>{
 const one=digitCells(24);
 assert.deepEqual([one.width,one.height],[11,7]);
 assert.ok(one.cells.every(([x,y])=>x>=0&&x<11&&y>=0&&y<7));
 const large=digitCells(24,3);
 assert.deepEqual([large.width,large.height],[33,21]);
 assert.equal(large.cells.length,one.cells.length*9);
 for(let n=0;n<10;n++)assert.ok(digitCells(n).cells.length>6,`数字 ${n} 有字形`);
 // 还没读到数据时画一横，和一位数同宽，数字到了不挪位置。
 const unread=digitCells(null);assert.equal(unread.width,digitCells(0).width);assert.deepEqual(unread.cells.map(([,y])=>y),[3,3,3,3,3]);
});
test('等待时长刻度等距，现在在一端，30 天以上在另一端',()=>{
 const last=waitTicks.length-1;
 waitTicks.forEach((t,i)=>assert.ok(Math.abs(waitPosition(t.age)-(last-i)/last)<1e-9,t.label));
 for(let h=0,before=-1;h<=40*24;h++){const at=waitPosition(h*HOUR);assert.ok(at>before||at===1,`${h} 小时`);before=at;}
 assert.equal(waitPosition(400*24*HOUR),1);
 assert.equal(waitPosition(-5),0);
});
test('每个会话一个点：不重叠、不丢失，刚更新的在最右',()=>{
 const ages=[...Array(40).fill(0),HOUR,60*24*HOUR],dots=placeDots(ages,20,5),at=(index:number)=>dots.find(d=>d.index===index)!;
 assert.deepEqual(dots.map(d=>d.index).sort((a,b)=>a-b),ages.map((_,i)=>i));
 assert.equal(new Set(dots.map(d=>`${d.x}:${d.y}`)).size,ages.length);
 assert.ok(dots.every(d=>d.x>=0&&d.x<20&&d.y>=0&&d.y<5));
 assert.ok(dots.some(d=>d.x===19&&d.y===4&&d.index<40));
 assert.equal(at(41).x,0);
 assert.deepEqual(placeDots([0],0,5),[]);
 assert.equal(placeDots(Array(50).fill(0),3,2).length,6);
});
test('一列放满时向两边让位，等得更久的会话仍不会排到更新的右边',()=>{
 // 与真实工作台同样的分布：大多数会话已放了一周以上，且按状态而不是按时间给出。
 const DAY=24*HOUR,ages=[[3,0,1],[4,1,6],[4,6,24],[3,24,72],[7,72,168],[12,168,336],[26,336,720],[1,900,901]]
  .flatMap(([n,from,to])=>Array.from({length:n},(_,i)=>(from+(to-from)*(i*7%n+.5)/n)*HOUR)).map((age,i)=>({age,key:i*37%60})).sort((a,b)=>a.key-b.key).map(i=>i.age);
 for(const [columns,rows] of [[23,7],[18,7],[44,9],[30,5]]){
  const dots=placeDots(ages,columns,rows).sort((a,b)=>ages[b.index]-ages[a.index]);
  assert.equal(new Set(dots.map(d=>`${d.x}:${d.y}`)).size,60);
  dots.reduce((a,b)=>(assert.ok(a.x<=b.x,`${columns} 列：${ages[a.index]/DAY} 天应不晚于 ${ages[b.index]/DAY} 天`),b));
  for(let x=0;x<columns;x++){const column=dots.filter(d=>d.x===x).sort((a,b)=>b.y-a.y);column.forEach((d,i)=>assert.equal(d.y,rows-1-i));column.reduce((a,b)=>(assert.ok(a.index<b.index),b),{index:-1} as typeof column[number]);}
 }
 const middle=placeDots(Array(20).fill(DAY),21,5).map(d=>d.x),wanted=20-Math.round(waitPosition(DAY)*20);
 assert.deepEqual([Math.min(...middle),Math.max(...middle)].map(x=>Math.abs(x-wanted)<=2),[true,true]);
 assert.equal(new Set(middle).size,4);
 assert.deepEqual(placeDots([DAY,DAY],21,5).map(d=>d.x),[wanted,wanted]);
});
