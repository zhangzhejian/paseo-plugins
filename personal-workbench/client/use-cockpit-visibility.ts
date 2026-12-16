import {useEffect,type RefObject} from 'react';

const sections='[data-testid="ck-hero"],[data-testid="ck-panel"],[data-testid="ck-cell"],.ck-ticker';
const offscreen='data-ck-offscreen';

/** 只冻结屏外区域的装饰动画。保留节点、布局和数据更新，滚回时沿用原来的动画进度。 */
export function useCockpitVisibility(ref:RefObject<HTMLDivElement|null>){
 useEffect(()=>{
  const deck=ref.current?.parentElement;
  if(!deck||typeof IntersectionObserver==='undefined')return;

  // RN Web 的 ScrollView 自己裁切内容。把预热边距加在这一层才会在滚入前恢复。
  let root=deck.parentElement;
  while(root&&!['auto','scroll'].includes(getComputedStyle(root).overflowY))root=root.parentElement;
  const observed=new Set<Element>();
  const observer=new IntersectionObserver(entries=>{
   for(const {target,isIntersecting} of entries){
    if(!observed.has(target))continue;
    if(isIntersecting)target.removeAttribute(offscreen);
    else target.setAttribute(offscreen,'true');
   }
  },{root,rootMargin:'64px 0px'});

  const sync=()=>{
   for(const node of observed){
    if(deck.contains(node))continue;
    observer.unobserve(node);
    observed.delete(node);
    node.removeAttribute(offscreen);
   }
   deck.querySelectorAll(sections).forEach(node=>{
    if(observed.has(node))return;
    observed.add(node);
    observer.observe(node);
   });
  };
  sync();
  // 只跟踪滚动队列和项目卡增删，忽略面板内部的文字刷新。
  const changes=typeof MutationObserver==='undefined'?null:new MutationObserver(sync);
  changes?.observe(deck,{childList:true});
  const projects=deck.querySelector('[data-testid="ck-projects"]');
  if(projects)changes?.observe(projects,{childList:true});
  return()=>{
   changes?.disconnect();
   observer.disconnect();
   for(const node of observed)node.removeAttribute(offscreen);
   observed.clear();
  };
 },[ref]);
}
