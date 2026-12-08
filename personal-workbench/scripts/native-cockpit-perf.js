// Paste into Paseo DevTools while the LOCAL fusion cockpit is visible.
// Temporary diagnostic CSS is always removed; task data is never read or changed.
(async()=>{
 const root=[...document.querySelectorAll('#gallery-fusion')].find(e=>e.clientHeight>0);
 if(!root||root.querySelectorAll('.ck-edge').length!==9)throw Error('Show the updated local cockpit first');
 const style=document.createElement('style');
 style.textContent=`@property --ck-a{syntax:"<angle>";inherits:false;initial-value:0deg}
 @keyframes ck-angle{to{--ck-a:360deg}}
 #gallery-fusion .ck-edge{display:none}
 #gallery-fusion [data-testid=ck-hero]::before,#gallery-fusion [data-testid=ck-panel]::before,#gallery-fusion [data-testid^=ck-callout]::before{content:"";position:absolute;inset:-1px;border-radius:inherit;padding:1px;pointer-events:none;background:conic-gradient(from var(--ck-a),transparent 0 78%,#5fe3ff 90%,#fff 95%,transparent 100%);-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);mask-composite:exclude;animation:ck-angle 7s linear infinite}`;
 const samples=[];
 try{
  for(const mode of ['old-border','new-border']){
   if(mode==='old-border')document.head.append(style);else style.remove();
   await new Promise(r=>setTimeout(r,1000));
   for(let run=0;run<2;run++)samples.push(await new Promise((resolve,reject)=>{
    let start=0,last=0,gaps=[];
    function tick(t){
     if(!root.isConnected||root.clientHeight===0||document.visibilityState!=='visible')return reject(Error('View changed; discard these measurements'));
     if(!start)start=t;if(last)gaps.push(t-last);last=t;
     if(t-start<4000)requestAnimationFrame(tick);
     else resolve({mode,run,ms:gaps.reduce((a,b)=>a+b)/gaps.length,frames:gaps.length,slow:gaps.filter(v=>v>25).length,max:Math.max(...gaps)});
    }
    requestAnimationFrame(tick);
   }));
  }
  console.log(JSON.stringify({width:innerWidth,height:innerHeight,dpr:devicePixelRatio,samples}));
 }finally{style.remove();}
})();
