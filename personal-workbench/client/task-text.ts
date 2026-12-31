import type {Task} from '../shared/model';
import {recheckTime} from '../shared/priority';
import {when} from '../shared/time';
/** 标题和摘要里不留 Markdown 记号：链接只写文字，去掉加粗和反引号；完整回复保持原文。 */
export const plain=(text:string)=>text.replace(/\[([^\]\n]{1,160})\]\((https?:\/\/[^\s)]+)\)/g,'$1').replace(/\*\*([^*\n]+)\*\*/g,'$1').replace(/`([^`\n]+)`/g,'$1');
export const baseName=(path:string)=>path.split('/').filter(Boolean).at(-1)||path;
export const projectName=(t:Pick<Task,'project'|'workspace'>)=>baseName(t.project||t.workspace)||'未归属项目';
/** 列表标题：有明确结论就写结论，否则写本轮任务或会话名。 */
export const headline=(t:Task)=>t.summary&&t.summary!==t.reason?t.summary:(t.taskTitle||t.title);
/** One line under the headline: what exactly the user has to do. */
export function ask(t:Task){
 const c=t.handoffFresh?t.handoff?.card:undefined;
 if(!c)return ['decision','action','blocked'].includes(t.bucket)?t.card?.find(line=>/推荐/.test(line))??'':'';
 if(c.decisions.length&&t.handoff&&recheckTime(c,t.handoff.at,Date.now()))return c.decisions[0].question+' · 时间需重新核对';
 if(c.decisions.length){const d=c.decisions[0],rec=d.options.find(o=>o.label===d.recommend);return `${c.decisions.length>1?`${c.decisions.length} 个决定 · `:''}${d.question}${rec?` → 推荐 ${rec.label}：${rec.action}`:''}`;}
 if(c.actions.length)return `要你做：${c.actions[0].step}`;
 if(c.status==='progress')return c.nextUpdateBy&&Date.parse(c.nextUpdateBy)<Date.now()?`说好 ${when(c.nextUpdateBy)} 前汇报，已超时`:'';
 if(c.notDone.length)return `没做：${c.notDone[0].text}`;
 if(c.parked.length)return `挂起 ${c.parked.length} 项：${c.parked[0].item}`;
 return '';
}
