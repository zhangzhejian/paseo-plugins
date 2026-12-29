import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// theme.ts 依赖 react-native，单测里只取不依赖它的部分：去掉 import 后直接求值会失去类型，故用正则核对色值。
const source=readFileSync(new URL('../client/theme.ts',import.meta.url),'utf8');
const channel=(c:number)=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4;
const luminance=(hex:string)=>[1,3,5].map(i=>channel(parseInt(hex.slice(i,i+2),16)/255)).reduce((n,c,i)=>n+c*[.2126,.7152,.0722][i],0);
const contrast=(a:string,b:string)=>{const [hi,lo]=[luminance(a),luminance(b)].sort((x,y)=>y-x);return (hi+.05)/(lo+.05);};
const over=(top:string,base:string,a:number)=>'#'+[1,3,5].map(i=>Math.round(parseInt(top.slice(i,i+2),16)*a+parseInt(base.slice(i,i+2),16)*(1-a)).toString(16).padStart(2,'0')).join('');
// Paseo 自带主题的 surface0 / surface2。
const surfaces={dark:['#181B1A','#272A29','#18181B','#27272A','#161820','#252731','#1F1F1E','#2F2D2B','#282C34','#383C48','#222222','#000000','#181818'],light:['#FFFFFF','#F4F4F5']};
test('状态色在 Paseo 全部自带主题上可读：图形 3:1，文字 4.5:1',()=>{
 const rows=[...source.matchAll(/^ (\w+):\{mark:\['(#\w{6})','(#\w{6})'\],text:\['(#\w{6})','(#\w{6})'\]\}/gm)];
 assert.equal(rows.length,7);
 for(const [,name,markDark,markLight,textDark,textLight] of rows){
  for(const s of surfaces.dark){
   assert.ok(contrast(textDark,over(markDark,s,.14))>=4.5,`${name} 深色文字 on ${s}`);
   assert.ok(contrast(markDark,s)>=3,`${name} 深色标记 on ${s}`);
  }
  for(const s of surfaces.light){
   assert.ok(contrast(textLight,over(markLight,s,.09))>=4.5,`${name} 浅色文字 on ${s}`);
   assert.ok(contrast(markLight,s)>=3,`${name} 浅色标记 on ${s}`);
  }
 }
});
